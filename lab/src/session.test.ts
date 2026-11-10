// @vitest-environment node
import { describe, expect, it } from "vitest";
import { pi5Lidar } from "../../src/examples/pi5Lidar";
import { rdkX5Vision } from "../../src/examples/rdkX5Vision";
import type { LabIn, LabOut } from "../../src/sim/lab/protocol";
import type { Bridge } from "./bridge";
import { oneOwnerPerUart, type DevLayer, type UartPort } from "./devNodes";
import { piSonar } from "./fixtures";
import { BACKLOG_HIGH, BACKLOG_LOW, LINGER_MS, createSession, type Clock, type Pty, type System } from "./session";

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

function fakeSystem(wrap: (d: DevLayer) => DevLayer = (d) => d) {
  const ptys: FakePty[] = [];
  const files = new Map<string, string>();
  const ports: (UartPort & { bytes: number; closed: boolean })[] = [];
  const i2c: number[][] = [];
  const bridges: { n: number; bridge: Bridge; closed: boolean }[] = [];
  const dev: DevLayer = {
    i2c(buses) {
      i2c.push(buses);
      return () => void i2c.splice(i2c.indexOf(buses), 1);
    },
    async uart(device) {
      const port = {
        device,
        bytes: 0,
        closed: false,
        write(b: Uint8Array) {
          port.bytes += b.length;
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
    dev: wrap(dev),
    serveBridge: async (n, bridge) => {
      const entry = { n, bridge, closed: false };
      bridges.push(entry);
      return { path: `/run/vizio/board-${n}.sock`, server: { close: async () => void (entry.closed = true) } };
    },
    spawnShell: ({ env, cols, rows }) => {
      const p = new FakePty(env, cols, rows);
      ptys.push(p);
      return p;
    },
  };
  return { system, ptys, files, ports, i2c, bridges, logs };
}

function harness(opts: { sys?: ReturnType<typeof fakeSystem>; clock?: ReturnType<typeof fakeClock>; n?: number; backlog?: () => number } = {}) {
  const out: LabOut[] = [];
  const clock = opts.clock ?? fakeClock();
  const sys = opts.sys ?? fakeSystem();
  let ended = false;
  const s = createSession({
    n: opts.n ?? 1,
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
      "unsupported-board",
      "too-large",
      "protocol",
      "protocol",
    ]);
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
