// @vitest-environment node
import { describe, expect, it } from "vitest";
import { pi5Humanoid } from "../../src/examples/pi5Humanoid";
import { pi5Lidar } from "../../src/examples/pi5Lidar";
import { rdkX5Vision } from "../../src/examples/rdkX5Vision";
import type { LabFamily, LabIn, LabOut } from "../../src/sim/lab/protocol";
import type { AvrWorker } from "./avr/host";
import type { AvrIn, AvrOut } from "./avr/protocol";
import type { Bridge, BridgeClient, BridgeReply } from "./bridge";
import { oneOwnerPerUart, type BatteryFiles, type DevLayer, type UartPort } from "./devNodes";
import { esp32Imu, esp32S3Bare, picoBench, piBattery, piSonar, unoRelay } from "./fixtures";
import { BACKLOG_HIGH, BACKLOG_LOW, BUSY_RETRY_MS, LINGER_MS, createSession, type Clock, type Pty, type System } from "./session";

function fakeClock() {
  let now = 0;
  let timers: { at: number; every: number | null; fn: () => void; id: number }[] = [];
  let ids = 0;
  const clock: Clock & { advance(ms: number): void } = {
    now: () => now,
    every(ms, fn) {
      const id = ++ids;
      timers.push({ at: now + ms, every: ms, fn, id });
      return () => void (timers = timers.filter((t) => t.id !== id));
    },
    after(ms, fn) {
      const id = ++ids;
      timers.push({ at: now + ms, every: null, fn, id });
      return () => void (timers = timers.filter((t) => t.id !== id));
    },
    advance(ms) {
      const until = now + ms;
      for (;;) {
        const next = timers.filter((t) => t.at <= until).sort((a, b) => a.at - b.at)[0];
        if (!next) break;
        now = next.at;
        if (next.every === null) timers = timers.filter((t) => t !== next);
        else next.at += next.every;
        next.fn();
      }
      now = until;
    },
  };
  return clock;
}

class FakePty implements Pty {
  written: string[] = [];
  killed = false;
  paused = false;
  size: [number, number];
  private data: ((d: string) => void)[] = [];
  private exit: ((c: number) => void)[] = [];
  constructor(
    readonly env: Record<string, string>,
    cols: number,
    rows: number,
  ) {
    this.size = [cols, rows];
  }
  write(d: string) {
    this.written.push(d);
    for (const cb of this.data) cb(d); // a terminal echoes what is typed
  }
  resize(c: number, r: number) {
    this.size = [c, r];
  }
  kill() {
    this.killed = true;
  }
  pause() {
    this.paused = true;
  }
  resume() {
    this.paused = false;
  }
  /** The shell prints something. */
  print(d: string) {
    for (const cb of this.data) cb(d);
  }
  onData(cb: (d: string) => void) {
    this.data.push(cb);
  }
  onExit(cb: (c: number) => void) {
    this.exit.push(cb);
  }
  exitWith(code: number) {
    for (const cb of this.exit) cb(code);
  }
}

type FakePort = UartPort & { bytes: number; closed: boolean; out: number[]; listener: ((b: Uint8Array) => void) | null };

class FakeWorker implements AvrWorker {
  sent: AvrIn[] = [];
  terminated = false;
  constructor(readonly post: (m: AvrOut) => void) {}
  send(m: AvrIn) {
    this.sent.push(m);
    // A program loads at once, as the real worker answers.
    if (m.type === "load") this.post({ type: "loaded", bytes: m.hex.length });
  }
  async terminate() {
    this.terminated = true;
  }
}

function fakeSystem(wrap: (d: DevLayer) => DevLayer = (d) => d) {
  const ptys: FakePty[] = [];
  const files = new Map<string, string>();
  const ports: FakePort[] = [];
  const i2c: number[][] = [];
  const video: number[] = [];
  const batteries: (BatteryFiles | null)[] = [];
  const workers: FakeWorker[] = [];
  const reads: string[] = [];
  const bridges: { n: number; bridge: Bridge; closed: boolean; tcp: boolean }[] = [];
  const dev: DevLayer = {
    i2c(buses) {
      i2c.push(buses);
      return () => void i2c.splice(i2c.indexOf(buses), 1);
    },
    video(count) {
      video.push(count);
      return () => void video.splice(video.indexOf(count), 1);
    },
    battery(n, b) {
      batteries.push(b);
      return `/run/vizio/session-${n}/power_supply`;
    },
    async uart(device) {
      const port: FakePort = {
        device,
        bytes: 0,
        closed: false,
        out: [],
        listener: null,
        write(b: Uint8Array) {
          port.bytes += b.length;
          port.out.push(...b);
        },
        onData(cb) {
          port.listener = cb;
        },
        close() {
          port.closed = true;
        },
      };
      ports.push(port);
      return port;
    },
  };
  const logs: string[] = [];
  const system: System = {
    log: (m) => logs.push(m),
    prepareUser: async (user) => ({ user, home: `/home/${user}`, uid: 1000, gid: 1000 }),
    writeHomeFile: async (_home, name, content) => {
      files.set(name, content);
      return name;
    },
    readHomeFile: async (home, path, cap) => {
      reads.push(path);
      const name = path.startsWith(`${home.home}/`) ? path.slice(home.home.length + 1) : path;
      const content = files.get(name);
      if (content === undefined || content.length > cap) throw new Error(`no ${path}`);
      return Buffer.from(content, "latin1");
    },
    spawnAvr: (post) => {
      const w = new FakeWorker(post);
      workers.push(w);
      return w;
    },
    dev: wrap(dev),
    serveBridge: async (n, bridge, opts) => {
      const entry = { n, bridge, closed: false, tcp: Boolean(opts?.tcp) };
      bridges.push(entry);
      return {
        path: `/run/vizio/board-${n}.sock`,
        server: { close: async () => void (entry.closed = true) },
        ...(opts?.tcp ? { tcp: "127.0.0.1:40123" } : {}),
      };
    },
    spawnShell: ({ env, cols, rows }) => {
      const p = new FakePty(env, cols, rows);
      ptys.push(p);
      return p;
    },
  };
  return { system, ptys, files, ports, i2c, video, batteries, workers, reads, bridges, logs };
}

function harness(
  opts: {
    sys?: ReturnType<typeof fakeSystem>;
    clock?: ReturnType<typeof fakeClock>;
    n?: number;
    backlog?: () => number;
    family?: LabFamily;
    firmware?: boolean;
  } = {},
) {
  const out: LabOut[] = [];
  const clock = opts.clock ?? fakeClock();
  const sys = opts.sys ?? fakeSystem();
  let ended = false;
  const s = createSession({
    n: opts.n ?? 1,
    family: opts.family,
    firmware: opts.firmware,
    send: (m) => out.push(m),
    system: sys.system,
    clock,
    backlog: opts.backlog,
    onEnd: () => (ended = true),
  });
  const send = (m: LabIn | Record<string, unknown>) => s.receive(JSON.stringify(m));
  const of = <T extends LabOut["type"]>(type: T) => out.filter((m): m is Extract<LabOut, { type: T }> => m.type === type);
  return { s, out, of, clock, sys, send, ended: () => ended };
}

const design = (d = pi5Lidar(), boardType = "raspberry-pi-5") => ({
  type: "design" as const,
  design: d,
  warnings: [],
  boardId: d.parts.find((p) => p.type === boardType)!.id,
  lang: "en" as const,
  cols: 100,
  rows: 30,
});

describe("session", () => {
  it("design → ready: the user, host, UART, setup file, the MOTD first, then the shell", async () => {
    const h = harness();
    await h.send(design());
    expect(h.of("ready")).toEqual([
      { type: "ready", user: "pi", host: "lidar-scanner", uarts: ["/dev/ttyAMA0"], setupFile: "lidar-scanner-raspberry-pi-5.py" },
    ]);
    const motd = h.of("term.out")[0].data;
    expect(motd).toContain('Raspberry Pi 5 for the design "LiDAR scanner"');
    expect(motd).toContain("/dev/ttyAMA0 (");
    expect(motd).toContain("/dev/i2c-1");
    expect(h.out.findIndex((m) => m.type === "term.out")).toBeLessThan(h.out.findIndex((m) => m.type === "ready"));
    expect(h.sys.files.get("lidar-scanner-raspberry-pi-5.py")).toMatch(/^LD19_LIDAR_TX = 15 /m);
    expect(h.sys.i2c).toEqual([[1]]);
    const pty = h.sys.ptys[0];
    expect(pty.size).toEqual([100, 30]);
    expect(pty.env).toMatchObject({
      USER: "pi",
      HOME: "/home/pi",
      TERM: "xterm-256color",
      GPIOZERO_PIN_FACTORY: "vizio",
      VIZIO_BOARD_SOCK: "/run/vizio/board-1.sock",
      VIZIO_HOST: "lidar-scanner",
    });
    expect(h.of("visuals").at(-1)!.entries[0][1]).toMatchObject({ kind: "lidar" });
  });

  it("typing reaches the shell and its output comes back; resize reaches the PTY", async () => {
    const h = harness();
    await h.send(design());
    await h.send({ type: "term.in", data: "ls\r" });
    expect(h.sys.ptys[0].written).toEqual(["ls\r"]);
    expect(h.of("term.out").at(-1)).toEqual({ type: "term.out", data: "ls\r" });
    await h.send({ type: "term.resize", cols: 120, rows: 40 });
    expect(h.sys.ptys[0].size).toEqual([120, 40]);
  });

  it("the clock ticks the board and streams LD19 packets at 300 a second", async () => {
    const h = harness();
    await h.send(design());
    h.clock.advance(1000);
    // The first tick only starts the stream: 980 ms of packets, 294.
    expect(h.sys.ports[0].bytes).toBe(294 * 47);
  });

  it("visuals go out when they change, at most every 100 ms", async () => {
    const h = harness();
    await h.send(design(piSonar()));
    const call = (op: string, f: Record<string, unknown>) => h.sys.bridges[0].bridge.handle({ id: 1, op, ...f });
    const sonarVisual = () =>
      h.of("visuals").map((m) => m.entries.find(([, v]) => v.kind === "sonar")![1] as { pinging: boolean });
    const before = h.of("visuals").length;
    h.clock.advance(1000);
    expect(h.of("visuals").length).toBe(before); // nothing changed
    // Ping every 20 ms for a second: the sonar shows "pinging" throughout,
    // so only the first change goes out.
    for (let i = 0; i < 50; i++) {
      call("gpio.write", { pin: 23, numbering: "bcm", level: 1 });
      call("gpio.write", { pin: 23, numbering: "bcm", level: 0 });
      h.clock.advance(20);
    }
    h.clock.advance(200); // the ping fades after 60 ms
    expect(sonarVisual().slice(before).map((v) => v.pinging)).toEqual([true, false]);
  });

  it("a later design rebuilds the board and keeps the shell; restart starts everything afresh", async () => {
    const h = harness();
    await h.send(design());
    const port = h.sys.ports[0];
    await h.send(design({ ...pi5Lidar(), name: "LiDAR scanner" }));
    expect(h.of("updated")).toEqual([{ type: "updated", uarts: ["/dev/ttyAMA0"], setupFile: "lidar-scanner-raspberry-pi-5.py" }]);
    expect(h.sys.ptys).toHaveLength(1);
    expect(h.sys.ptys[0].killed).toBe(false);
    expect(port.closed).toBe(false); // an open serial port survives
    expect(h.sys.bridges).toHaveLength(1);

    await h.send({ type: "restart" });
    expect(h.sys.ptys[0].killed).toBe(true);
    expect(h.sys.ptys).toHaveLength(2);
    expect(port.closed).toBe(true);
    expect(h.sys.bridges[0].closed).toBe(true);
    expect(h.of("ready")).toHaveLength(2);
    // The old shell's exit, after it was replaced, says nothing.
    h.sys.ptys[0].exitWith(129);
    expect(h.of("term.exit")).toEqual([]);
    h.sys.ptys[1].exitWith(0);
    expect(h.of("term.exit")).toEqual([{ type: "term.exit", code: 0 }]);
  });

  it("scene knobs reach the device; a rebuild leaves the devices at their defaults", async () => {
    const h = harness();
    const d = piSonar();
    await h.send(design(d));
    const sonar = d.parts.find((p) => p.type === "hc-sr04")!.id;
    await h.send({ type: "scene", partId: sonar, id: "distance", value: 100 });
    const call = (op: string, f: Record<string, unknown>) => h.sys.bridges[0].bridge.handle({ id: 1, op, ...f });
    const ping = () => {
      call("gpio.write", { pin: 23, numbering: "bcm", level: 1 });
      return (call("gpio.write", { pin: 23, numbering: "bcm", level: 0 }) as unknown as { echo: { us: number } }).echo.us;
    };
    expect(ping()).toBe(5800);
    await h.send(design(d));
    expect(ping()).toBe(2436);
  });

  it("a board for another user is a reboot, not an update", async () => {
    const h = harness();
    await h.send(design());
    await h.send(design(rdkX5Vision(), "rdk-x5"));
    expect(h.sys.ptys[0].killed).toBe(true);
    expect(h.of("ready").map((r) => [r.user, r.host, r.uarts])).toEqual([
      ["pi", "lidar-scanner", ["/dev/ttyAMA0"]],
      ["sunrise", "ubuntu", ["/dev/ttyS1"]],
    ]);
    expect(h.of("updated")).toEqual([]);
  });

  it("ends 5 s after its socket closes, letting go of everything", async () => {
    const h = harness();
    await h.send(design());
    h.s.socketClosed();
    h.clock.advance(LINGER_MS - 1);
    expect(h.ended()).toBe(false);
    h.clock.advance(1);
    await h.s.end();
    expect(h.ended()).toBe(true);
    expect(h.sys.ptys[0].killed).toBe(true);
    expect(h.sys.ports[0].closed).toBe(true);
    expect(h.sys.i2c).toEqual([]);
    expect(h.sys.bridges[0].closed).toBe(true);
  });

  it("bad designs answer error codes and start nothing", async () => {
    const h = harness();
    const good = design();
    await h.send({ ...good, design: { schema: 2, parts: "no" } });
    await h.send({ ...good, boardId: "nope" });
    await h.send({ ...good, boardId: good.design.parts.find((p) => p.type === "ld19-lidar")!.id });
    const pico = pi5Lidar();
    const { builder } = await import("../../src/checks/testing");
    const b = builder();
    const picoId = b.add("pi-pico-2");
    await h.send({ ...good, design: b.design, boardId: picoId });
    await h.s.receive(JSON.stringify({ ...good, design: { ...pico, name: "x".repeat(1_000_001) } }));
    await h.send({ type: "dance" });
    await h.s.receive("{not json");
    expect(h.of("error").map((e) => e.code)).toEqual([
      "bad-design",
      "not-a-board",
      "not-a-board",
      "wrong-family",
      "too-large",
      "protocol",
      "protocol",
    ]);
    expect(h.of("error").find((e) => e.code === "wrong-family")!.message).toBe("ghcr.io/henrycooper86/vizio-lab-pico");
    expect(h.sys.ptys).toEqual([]);
    expect(h.of("ready")).toEqual([]);
  });
  it("pauses the shell while the socket is backed up, and resumes once it drains", async () => {
    let backlog = 0;
    const h = harness({ backlog: () => backlog });
    await h.send(design());
    const pty = h.sys.ptys[0];
    pty.print("y\n");
    expect(pty.paused).toBe(false);
    backlog = BACKLOG_HIGH + 1;
    pty.print("y\n".repeat(1000));
    expect(pty.paused).toBe(true);
    h.clock.advance(200);
    expect(pty.paused).toBe(true);
    backlog = BACKLOG_LOW - 1;
    h.clock.advance(60);
    expect(pty.paused).toBe(false);
  });

  it("a second session on the same board gets no UART, says why, and the first keeps its port", async () => {
    const shared = fakeSystem(oneOwnerPerUart);
    const clock = fakeClock();
    const a = harness({ sys: shared, clock, n: 1 });
    const b = harness({ sys: shared, clock, n: 2 });
    await a.send(design());
    await b.send(design());
    expect(a.of("ready")[0].uarts).toEqual(["/dev/ttyAMA0"]);
    expect(b.of("ready")[0].uarts).toEqual([]);
    expect(b.of("term.out")[0].data).toContain("/dev/ttyAMA0 is in use by another session");
    expect(shared.ports).toHaveLength(1);
    // The second ending touches nothing of the first's.
    await b.s.end();
    expect(shared.ports[0].closed).toBe(false);
    // The first ending frees the name; nothing re-points on its own.
    await a.s.end();
    expect(shared.ports).toHaveLength(1);
    const c = harness({ sys: shared, clock, n: 3 });
    await c.send(design());
    expect(c.of("ready")[0].uarts).toEqual(["/dev/ttyAMA0"]);
  });

  it("a reloaded page's new session takes the UART once the old one's linger is over", async () => {
    const shared = fakeSystem(oneOwnerPerUart);
    const clock = fakeClock();
    const old = harness({ sys: shared, clock, n: 1 });
    await old.send(design());
    old.s.socketClosed(); // the page reloads
    const next = harness({ sys: shared, clock, n: 2 });
    await next.send(design());
    expect(next.of("ready")[0].uarts).toEqual([]);
    clock.advance(LINGER_MS);
    await old.s.end();
    expect(next.of("updated")).toEqual([]);
    clock.advance(BUSY_RETRY_MS - LINGER_MS);
    await next.s.receive(JSON.stringify({ type: "term.resize", cols: 100, rows: 30 })); // lets the retry settle
    expect(next.of("updated").map((u) => u.uarts)).toEqual([["/dev/ttyAMA0"]]);
    expect(shared.ports.filter((p) => !p.closed)).toHaveLength(1);
    await next.s.end();
  });

  it("a start that fails part way leaves nothing half up: the next design starts afresh", async () => {
    const h = harness();
    const prepare = h.sys.system.prepareUser;
    h.sys.system.prepareUser = async () => {
      throw new Error("no useradd here");
    };
    await h.send(design());
    expect(h.of("error")).toMatchObject([{ code: "internal", message: "no useradd here" }]);
    await h.send({ type: "restart" });
    expect(h.of("ready")).toEqual([]);
    h.sys.system.prepareUser = prepare;
    await h.send(design());
    expect(h.of("ready")).toHaveLength(1);
    expect(h.of("updated")).toEqual([]);
    expect(h.sys.ptys).toHaveLength(1);
  });

  it("the MOTD carries no control characters from a design's names", async () => {
    const h = harness();
    await h.send(design({ ...pi5Lidar(), name: "Evil\u001b]0;pwned\u0007\u009b2J name" }));
    const motd = h.of("term.out")[0].data;
    expect(motd).toContain('"Evil]0;pwned2J name"');
    expect(motd.replace(/\r\n/g, "")).not.toMatch(/[\u0000-\u001f\u007f-\u009f]/);
  });

  it("a device that throws on tick is logged, and the session goes on", async () => {
    const h = harness();
    await h.send(design(piSonar()));
    // Break the clock's next read: the tick's body throws.
    const clockNow = h.clock.now;
    let calls = 0;
    h.clock.now = () => {
      if (++calls === 1) throw new Error("boom");
      return clockNow();
    };
    expect(() => h.clock.advance(20)).not.toThrow();
    h.clock.now = clockNow;
    expect(h.sys.logs.some((l) => l.includes("tick: boom"))).toBe(true);
    await h.send({ type: "term.in", data: "x" });
    expect(h.sys.ptys[0].written).toEqual(["x"]);
  });

  it("end() never rejects, even when letting go fails", async () => {
    const h = harness();
    await h.send(design());
    h.sys.ptys[0].kill = () => {
      throw new Error("stuck");
    };
    await expect(h.s.end()).resolves.toBeUndefined();
    expect(h.ended()).toBe(true);
    // The rest was still let go of.
    expect(h.sys.ports[0].closed).toBe(true);
    expect(h.sys.bridges[0].closed).toBe(true);
    expect(h.sys.logs.some((l) => l.includes("ending: stuck"))).toBe(true);
  });
});

const call = (bridge: Bridge, op: string, f: Record<string, unknown> = {}, client: BridgeClient | null = null) =>
  bridge.serve({ id: 1, op, ...f }, client) as BridgeReply | Promise<BridgeReply>;
const okOf = async (r: BridgeReply | Promise<BridgeReply>) => {
  const v = await r;
  if (!v.ok) throw new Error(`not ok: ${JSON.stringify(v.error)}`);
  return v as Record<string, unknown>;
};

describe("session families", () => {
  it("a board another image runs is wrong-family, naming that image; the session stays for a later design", async () => {
    const h = harness();
    await h.send(design());
    await h.send(design(picoBench(), "pi-pico-2"));
    expect(h.of("error")).toEqual([{ type: "error", code: "wrong-family", message: "ghcr.io/henrycooper86/vizio-lab-pico" }]);
    expect(h.sys.ptys[0].killed).toBe(false);
    await h.send(design());
    expect(h.of("updated")).toHaveLength(1);
    // And a Pico companion says the same of a Pi.
    const p = harness({ family: "pico" });
    await p.send(design());
    expect(p.of("error")).toEqual([{ type: "error", code: "wrong-family", message: "ghcr.io/henrycooper86/vizio-lab" }]);
    await p.send(design(picoBench(), "pi-pico-2"));
    expect(p.of("ready")).toHaveLength(1);
  });

  it("Pico 2: maker@pico2 in ~/pico with main.py, the bridge on TCP too, the MOTD says what it is", async () => {
    const h = harness({ family: "pico" });
    await h.send(design(picoBench(), "pi-pico-2"));
    expect(h.of("ready")).toEqual([{ type: "ready", user: "maker", host: "pico2", uarts: [], setupFile: "pico/main.py" }]);
    expect(h.sys.files.get("pico/main.py")).toMatch(/from machine import/);
    expect(h.sys.files.get("pico/console.py")).toMatch(/from machine import[\s\S]*while True:|for i in range/);
    expect(h.sys.bridges[0].tcp).toBe(true);
    const pty = h.sys.ptys[0];
    expect(pty.env).toMatchObject({
      VIZIO_BOARD_TCP: "127.0.0.1:40123",
      VIZIO_BOARD_SOCK: "/run/vizio/board-1.sock",
      VIZIO_LAB_FAMILY: "pico",
      VIZIO_BOARD: "pi-pico-2",
      VIZIO_HOST: "pico2",
      VIZIO_PICO_HOME: "/home/maker/pico",
      VIZIO_PICO_PINS: "/home/maker/.vizio/pins",
    });
    expect(pty.env.GPIOZERO_PIN_FACTORY).toBeUndefined();
    const motd = h.of("term.out")[0].data;
    expect(motd).toContain("real MicroPython");
    expect(motd).toContain("Workspace: ~/pico (main.py: the pin setup code); ~/pico/console.py is the console's program (vizio run console)");
    expect(motd).toMatch(/no machine\.WDT/);
    // GP15 low switches the relay on, and the panel sees it.
    await okOf(call(h.sys.bridges[0].bridge, "gpio.write", { pin: 15, numbering: "gp", level: 0 }));
    h.clock.advance(200);
    const relay = h.of("visuals").at(-1)!.entries.find(([, v]) => v.kind === "relay")![1];
    expect(relay).toEqual({ kind: "relay", on: true });
    // A design edit keeps the shell and the bridge.
    await h.send(design({ ...picoBench(), name: "Pico bench 2" }, "pi-pico-2"));
    expect(h.of("updated")).toHaveLength(1);
    expect(h.sys.ptys).toHaveLength(1);
    expect(h.sys.bridges).toHaveLength(1);
  });

  it("ESP32: maker@esp32 in ~/sketch, sketch.ino and console/console.ino, VIZIO_BOARD for the build, the bridge on the Unix socket", async () => {
    const h = harness({ family: "esp32" });
    await h.send(design(esp32Imu(), "esp32-devkitc"));
    expect(h.of("ready")).toEqual([{ type: "ready", user: "maker", host: "esp32", uarts: [], setupFile: "sketch/sketch.ino" }]);
    expect(h.sys.files.get("sketch/sketch.ino")).toMatch(/void setup\(\)/);
    expect(h.sys.files.get("console/console.ino")).toMatch(/void loop\(\)/);
    expect(h.sys.ptys[0].env).toMatchObject({ VIZIO_LAB_FAMILY: "esp32", VIZIO_BOARD: "esp32-devkitc", VIZIO_HOST: "esp32" });
    expect(h.sys.ptys[0].env.VIZIO_BOARD_SOCK).toBeTruthy();
    expect(h.sys.ptys[0].env.VIZIO_BOARD_TCP).toBeUndefined();
    const motd = h.of("term.out")[0].data;
    expect(motd).toContain("not real ESP32 firmware");
    expect(motd).toContain("console/console.ino");
  });

  it("ESP32 with real firmware (the esp32-qemu image): the MOTD names vizio firmware and its limits", async () => {
    const plainMotd = async (firmware: boolean) => {
      const h = harness({ family: "esp32", firmware });
      await h.send(design(esp32Imu(), "esp32-devkitc"));
      return h.of("term.out")[0].data.replace(/\r\n/g, "\n");
    };
    const without = await plainMotd(false);
    expect(without).not.toContain("vizio firmware");
    expect(without).toContain("This is not real ESP32 firmware");
    const motd = await plainMotd(true);
    expect(motd).toContain("vizio run is not real ESP32 firmware");
    expect(motd).toMatch(/vizio firmware build compiles the sketch with Espressif's arduino-esp32 core, and vizio firmware run boots it in Espressif's QEMU/);
    expect(motd).toContain("Ctrl-C quits QEMU");
    expect(motd).toContain("serial only: the diagram's parts are not driven and show nothing");
    expect(motd).toContain("no Wi-Fi or Bluetooth");
    expect(motd).not.toContain("experimental"); // the DevKitC; only the S3 is
    const s3 = harness({ family: "esp32", firmware: true });
    await s3.send(design(esp32S3Bare(), "esp32-s3-devkitc-1"));
    expect(s3.of("term.out")[0].data).toContain("The ESP32-S3 under QEMU is experimental.");
    // Another family ignores it.
    const pico = harness({ family: "pico", firmware: true });
    await pico.send(design(picoBench(), "pi-pico-2"));
    expect(pico.of("term.out")[0].data).not.toContain("vizio firmware");
  });

  it("AVR: maker@uno in ~/sketch, sketch.ino and console/console.ino, the worker gets the design and the knobs", async () => {
    const h = harness({ family: "avr" });
    const d = unoRelay();
    await h.send(design(d, "arduino-uno-r3"));
    expect(h.of("ready")).toEqual([{ type: "ready", user: "maker", host: "uno", uarts: [], setupFile: "sketch/sketch.ino" }]);
    expect(h.sys.files.get("sketch/sketch.ino")).toMatch(/void setup\(\)/);
    expect(h.sys.files.get("console/console.ino")).toMatch(/void loop\(\)/);
    const w = h.sys.workers[0];
    expect(w.sent[0]).toMatchObject({ type: "design", boardId: d.parts.find((p) => p.type === "arduino-uno-r3")!.id });
    expect(h.sys.ptys[0].env).toMatchObject({ VIZIO_LAB_FAMILY: "avr", VIZIO_BOARD: "arduino-uno-r3", VIZIO_HOST: "uno" });
    expect(h.sys.ptys[0].env.VIZIO_BOARD_TCP).toBeUndefined();
    expect(h.of("term.out")[0].data).toContain("avr8js");
    // Visuals come from the worker, never a tick of the session's own board.
    const before = h.of("visuals").length;
    h.clock.advance(1000);
    expect(h.of("visuals").length).toBe(before);
    w.post({ type: "visuals", visuals: [["r", { kind: "relay", on: true }]] });
    expect(h.of("visuals").at(-1)).toEqual({ type: "visuals", entries: [["r", { kind: "relay", on: true }]] });
    w.post({ type: "visuals", visuals: [["r", { kind: "relay", on: true }]] });
    expect(h.of("visuals").length).toBe(before + 1); // unchanged: not sent again
    const relayId = d.parts.find((p) => p.type === "relay-module-5v-1ch")!.id;
    await h.send({ type: "scene", partId: relayId, id: "pressed", value: true });
    expect(w.sent.at(-1)).toEqual({ type: "scene", partId: relayId, id: "pressed", value: true });
    // A design edit goes to the worker; the shell stays.
    await h.send(design({ ...d, name: "Uno relay 2" }, "arduino-uno-r3"));
    expect(w.sent.filter((m) => m.type === "design")).toHaveLength(2);
    expect(h.sys.workers).toHaveLength(1);
    // Restart ends the worker and starts another.
    await h.send({ type: "restart" });
    expect(w.terminated).toBe(true);
    expect(h.sys.workers).toHaveLength(2);
  });

  it("AVR bridge: avr.load reads the HEX in the home and starts it; status, stop; Serial streams to the one attached client", async () => {
    const h = harness({ family: "avr" });
    await h.send(design(unoRelay(), "arduino-uno-r3"));
    const br = h.sys.bridges[0].bridge;
    const w = h.sys.workers[0];
    h.sys.files.set("sketch/out/sketch.ino.hex", ":00000001FF\n");
    expect(await okOf(call(br, "avr.load", { path: "/home/maker/sketch/out/sketch.ino.hex" }))).toMatchObject({ bytes: 12 });
    expect(h.sys.reads).toEqual(["/home/maker/sketch/out/sketch.ino.hex"]);
    expect(w.sent.slice(-2).map((m) => m.type)).toEqual(["load", "start"]);
    w.post({ type: "speed", x: 1, capacity: 15.9 });
    expect(await okOf(call(br, "avr.status"))).toMatchObject({ running: true, speed: 1, capacity: 15.9, loaded: 12 });
    // A file that isn't there is an OSError; nothing reaches the worker.
    const n = w.sent.length;
    const missing = await call(br, "avr.load", { path: "/etc/shadow" });
    expect(missing.ok).toBe(false);
    expect(w.sent.length).toBe(n);
    // Serial: to the attached client only, and the latest attach wins.
    const pushed: [string, Record<string, unknown>][] = [];
    const client = (name: string): BridgeClient & { close(): void } => {
      const closers: (() => void)[] = [];
      return { push: (l) => void pushed.push([name, l]), onClose: (cb) => void closers.push(cb), close: () => closers.forEach((c) => c()) };
    };
    const a = client("a");
    const b = client("b");
    await okOf(call(br, "avr.attach", {}, a));
    w.post({ type: "serial", bytes: new Uint8Array([72, 105]) });
    await okOf(call(br, "avr.attach", {}, b));
    w.post({ type: "serial", bytes: new Uint8Array([33]) });
    b.close();
    w.post({ type: "serial", bytes: new Uint8Array([63]) });
    // A runner note with nobody attached waits for the next attach; one with a terminal attached reaches it at once.
    w.post({ type: "note", message: "SoftwareSerial can't run at 1000000 baud on an Uno" });
    expect(pushed).toEqual([
      ["a", { event: "serial", bytes: [72, 105] }],
      ["a", { event: "detached" }],
      ["b", { event: "serial", bytes: [33] }],
    ]);
    const c = client("c");
    await okOf(call(br, "avr.attach", {}, c));
    expect(pushed.at(-1)).toEqual(["c", { event: "note", text: "SoftwareSerial can't run at 1000000 baud on an Uno" }]);
    w.post({ type: "note", message: "later note" });
    expect(pushed.at(-1)).toEqual(["c", { event: "note", text: "later note" }]);
    c.close();
    await okOf(call(br, "avr.serial", { bytes: [104, 10] }));
    expect(w.sent.at(-1)).toEqual({ type: "serial", bytes: new Uint8Array([104, 10]) });
    await okOf(call(br, "avr.stop"));
    expect(w.sent.at(-1)).toEqual({ type: "stop" });
    expect(await okOf(call(br, "avr.status"))).toMatchObject({ running: false });
    // The GPIO ops are the sketch's, not the bridge's.
    expect((await call(br, "gpio.write", { pin: 7, numbering: "board", level: 1 })).ok).toBe(false);
  });

  it("AVR: a load the worker refuses is a ValueError with its message", async () => {
    const h = harness({ family: "avr" });
    await h.send(design(unoRelay(), "arduino-uno-r3"));
    const w = h.sys.workers[0];
    w.send = (m) => {
      w.sent.push(m);
      if (m.type === "load") w.post({ type: "error", during: "load", message: "line 1: not Intel HEX" });
    };
    h.sys.files.set("bad.hex", "nope");
    const r = await call(h.sys.bridges[0].bridge, "avr.load", { path: "bad.hex" });
    expect(r).toMatchObject({ ok: false, error: { type: "ValueError", message: "line 1: not Intel HEX" } });
    expect(w.sent.some((m) => m.type === "start")).toBe(false);
  });

  it("Linux: a serial device on the UART is pumped both ways through the pty", async () => {
    const h = harness();
    const d = piBattery();
    await h.send(design(d, "raspberry-pi-5"));
    const port = h.sys.ports[0];
    expect(port.device).toBe("/dev/ttyAMA0");
    expect(h.of("term.out")[0].data).toContain("/dev/ttyAMA0 (");
    const hcId = d.parts.find((p) => p.type === "hc05-bluetooth")!.id;
    await h.send({ type: "scene", partId: hcId, id: "paired", value: true });
    // The maker's code writes to /dev/ttyAMA0: the HC-05 passes it to the phone.
    port.listener!(new Uint8Array([..."ping\r\n"].map((c) => c.charCodeAt(0))));
    h.clock.advance(200);
    const bt = () => h.of("visuals").at(-1)!.entries.find(([id]) => id === hcId)![1];
    expect(bt()).toMatchObject({ kind: "bluetooth", toPhone: "ping" });
    // The phone's line comes back into the pty.
    await h.send({ type: "scene", partId: hcId, id: "message", value: "pong" });
    h.clock.advance(40);
    expect(String.fromCharCode(...port.out)).toBe("pong\r\n");
    // An over-long text knob is refused.
    await h.send({ type: "scene", partId: hcId, id: "message", value: "x".repeat(2000) });
    h.clock.advance(40);
    expect(port.out).toHaveLength(6);
  });

  it("Linux: a Pi 5 with four adapters has four ports, and a packet on one port reaches that port's servos only (R163)", async () => {
    const h = harness();
    const d = pi5Humanoid();
    await h.send(design(d, "raspberry-pi-5"));
    expect(h.sys.ports.map((p) => p.device)).toEqual(["/dev/ttyAMA0", "/dev/ttyAMA2", "/dev/ttyAMA3", "/dev/ttyAMA4"]);
    const port = h.sys.ports[2];
    // PING: FF FF id 02 01 checksum. ID 13 is on the third adapter; ID 1 is on the first.
    const ping = (id: number) => new Uint8Array([255, 255, id, 2, 1, ~(id + 3) & 0xff]);
    port.listener!(ping(13));
    h.clock.advance(40);
    expect(port.out.slice(0, 3)).toEqual([255, 255, 13]);
    const answered = port.out.length;
    port.listener!(ping(1));
    h.clock.advance(40);
    expect(port.out).toHaveLength(answered);
    expect(h.sys.ports[0].out).toHaveLength(0);
  });

  it("Linux: the battery behind the regulator gets its power-supply files, refreshed by the charge knob", async () => {
    const h = harness();
    const d = piBattery();
    await h.send(design(d, "raspberry-pi-5"));
    expect(h.sys.batteries.at(-1)).toEqual({ volts: 8.4, charge: 100, discharging: true });
    expect(h.sys.ptys[0].env.VIZIO_POWER_SUPPLY).toBe("/run/vizio/session-1/power_supply");
    expect(h.of("term.out")[0].data).toContain("Battery: /run/vizio/session-1/power_supply/vizio-battery");
    await h.send({ type: "scene", partId: d.parts.find((p) => p.type === "lipo-2s")!.id, id: "charge", value: 0 });
    expect(h.sys.batteries.at(-1)).toMatchObject({ volts: 6.6, charge: 0 });
    await h.s.end();
    expect(h.sys.batteries.at(-1)).toBeNull();
    // No battery on the X5 example's own supply: the files are removed (null).
    const x = harness();
    await x.send(design(rdkX5Vision(), "rdk-x5"));
    expect(x.sys.batteries).toEqual([null]);
    expect(x.of("term.out")[0].data).not.toContain("Battery:");
  });

  it("Linux: a cabled camera makes /dev/video0 and is named in the MOTD", async () => {
    const h = harness();
    await h.send(design(rdkX5Vision(), "rdk-x5"));
    expect(h.sys.video).toEqual([1]);
    expect(h.of("term.out")[0].data).toContain("Camera: /dev/video0");
    await h.send({ type: "restart" });
    expect(h.sys.video).toEqual([1]); // released and made again
  });
});
