// One lab session: one WebSocket's board, shell and device nodes. The browser
// sends a design; the session checks it, builds the SimBoard, makes the
// board's user, home file, device nodes and bridge socket, starts bash in a
// PTY and answers `ready`. A later design rebuilds the board and the nodes but
// keeps the shell (killing a maker's editor over a wire drag would be rude);
// `restart` is a reboot. Everything that touches the system goes through
// `System`, and time through `Clock`, so tests drive the whole logic with
// fakes, as src/sim/mpy/worker.ts's `createHandler` is driven.
//
// The companion is one image of one board family (VIZIO_LAB_FAMILY), and the
// family decides what a session holds:
// - linux (Pi 5, RDK): the board's user, the header UART as a pty (an LD19's
//   packets, or a serial device's bytes both ways), /dev/i2c-N, /dev/videoN
//   for a cabled camera, the battery's power-supply files; the setup file in
//   the home.
// - pico: `maker@pico2` in ~/pico, main.py from the pin setup code; the bridge
//   also on 127.0.0.1 TCP (VIZIO_BOARD_TCP) for MicroPython's unix port.
// - avr (Uno, Nano): `maker@uno` in ~/sketch, sketch.ino from the pin setup
//   code and ~/console/console.ino from the console's sketch; the AVR worker
//   (./avr/worker.ts) runs the program the maker builds against its own
//   SimBoard, and the visuals come from it. The bridge carries `avr.*`.
// - esp32: `maker@esp32` in ~/sketch, sketch.ino from the pin setup code and
//   ~/console/console.ino from the console's sketch; arduino-cli builds them
//   with the native core (lab/esp32) into Linux programs that run on the PTY
//   and reach the board over the bridge on the Unix socket. The
//   vizio-lab-esp32-qemu image (VIZIO_LAB_FIRMWARE, `firmware` below) also
//   has Espressif's core and QEMU: `vizio firmware run` boots real firmware,
//   serial only, and the MOTD says what that does and doesn't reach.

import { runChecks } from "../../src/checks";
import { CodedError } from "../../src/design/errors";
import { parseDesign } from "../../src/design/schema";
import type { Design, PlacedPart } from "../../src/design/types";
import { boardLanguage } from "../../src/export/pinSetupModel";
import { pinSetup } from "../../src/export/pinSetup";
import type { Lang } from "../../src/i18n/lang";
import { consoleSketch } from "../../src/sim/arduinoSketch";
import { exampleProgram } from "../../src/sim/mpy/example";
import {
  LAB_DESIGN_CAP, LAB_IMAGE_BY_FAMILY, labFamilyOf, type LabErrorCode, type LabFamily, type LabIn, type LabOut,
} from "../../src/sim/lab/protocol";
import { simModel } from "../../src/sim/model";
import type { SimBoard, SimVisual } from "../../src/sim/types";
import type { AvrWorker } from "./avr/host";
import type { AvrOut } from "./avr/protocol";
import { labBoard, type LabBoard } from "./boards";
import { BridgeError, createBridge, type Bridge, type BridgeClient, type BridgeOp, type BridgeServer } from "./bridge";
import type { BatteryFiles, DevLayer, UartPort } from "./devNodes";
import { ld19Stream } from "./ld19Frames";

export interface Pty {
  write(data: string): void;
  resize(cols: number, rows: number): void;
  /** Stop reading the shell's output (the program writing it then blocks), and start again. */
  pause(): void;
  resume(): void;
  /** End the shell and everything it started. */
  kill(): void;
  onData(cb: (data: string) => void): void;
  onExit(cb: (code: number) => void): void;
}

export type UserHome = { user: string; home: string; uid: number; gid: number };

/** Everything a session does to the system. */
export interface System {
  log(msg: string): void;
  /** Make sure the board's user exists; where its home is. */
  prepareUser(user: string): Promise<UserHome>;
  /**
   * Write a file into the home (`name` may sit in a folder of it, `pico/main.py`,
   * made when missing); returns the name written (maybe with `.new`), or null.
   */
  writeHomeFile(home: UserHome, name: string, content: string): Promise<string | null>;
  /**
   * Read a file the user's code names, inside the home only: no symlink on
   * the way, a plain file with no other hard links, at most `cap` bytes.
   */
  readHomeFile?(home: UserHome, path: string, cap: number): Promise<Buffer>;
  dev: DevLayer;
  /**
   * The bridge for session `n`, served on its Unix socket and, with `tcp`,
   * on 127.0.0.1 too (`tcp` in the answer is its "host:port"); null when it
   * can't be served here.
   */
  serveBridge(n: number, bridge: Bridge, opts?: { tcp?: boolean }): Promise<{ path: string; server: BridgeServer; tcp?: string } | null>;
  spawnShell(opts: { home: UserHome; env: Record<string, string>; cols: number; rows: number; cwd?: string }): Pty;
  /** Start an AVR worker (the avr family). */
  spawnAvr?(onMessage: (msg: AvrOut) => void): AvrWorker;
}

export interface Clock {
  now(): number;
  every(ms: number, fn: () => void): () => void;
  after(ms: number, fn: () => void): () => void;
}

export const realClock: Clock = {
  now: () => performance.now(),
  every(ms, fn) {
    const h = setInterval(fn, ms);
    return () => clearInterval(h);
  },
  after(ms, fn) {
    const h = setTimeout(fn, ms);
    return () => clearTimeout(h);
  },
};

/** The board's clock ticks on wall time this often. */
export const TICK_MS = 20;
/** Visuals go out at most this often, and only when changed. */
export const VISUALS_MS = 100;
/** A session ends this long after its socket closes. */
export const LINGER_MS = 5000;
/**
 * A session that found a UART name held tries once more this long after: a
 * reloaded page's old session still holds the name through its linger, and
 * would otherwise leave the new one without its serial port for good.
 */
export const BUSY_RETRY_MS = LINGER_MS + 500;
/**
 * Flow control: past this many bytes waiting on the socket the shell's output
 * is paused (a `yes` would otherwise fill the companion's memory), and it
 * resumes once the socket has drained below the low mark.
 */
export const BACKLOG_HIGH = 1_000_000;
export const BACKLOG_LOW = 256_000;
const DRAIN_POLL_MS = 50;

const clampSize = (n: unknown, fallback: number) =>
  typeof n === "number" && Number.isInteger(n) && n >= 2 && n <= 1000 ? n : fallback;

type DesignMsg = Extract<LabIn, { type: "design" }>;

/** A design message checked and built into a board. */
type Built = { design: Design; board: PlacedPart; sim: SimBoard; lab: LabBoard; lang: Lang };

/** The largest program `avr.load` reads: a 32 KB flash is under 100 KB of Intel HEX. */
export const HEX_FILE_CAP = 512 * 1024;
/** How long the AVR worker has to load a program. */
export const AVR_LOAD_MS = 10_000;
/** The most bytes one `avr.serial` carries. */
const SERIAL_CHUNK = 4096;
/** A text knob's longest value (the HC-05's line from "the phone"). */
const TEXT_KNOB_CAP = 1024;

class LabError extends Error {
  constructor(
    readonly code: LabErrorCode,
    message: string,
  ) {
    super(message);
  }
}

/** Check a design message and build its board; throws a LabError the panel can show. */
export function buildBoard(msg: DesignMsg, family: LabFamily = "linux"): Built {
  let design: Design;
  try {
    design = parseDesign(msg.design);
  } catch (e) {
    throw new LabError("bad-design", e instanceof CodedError || e instanceof Error ? e.message : "The design could not be read");
  }
  const board = design.parts.find((p) => p.id === msg.boardId);
  if (!board || !boardLanguage(board.type)) throw new LabError("not-a-board", `${String(msg.boardId)} is not a board of this design`);
  const boardFamily = labFamilyOf(board.type);
  if (!boardFamily) throw new LabError("unsupported-board", `Vizio Lab doesn't run the ${board.type} yet`);
  // Another image runs this board: the message is that image, for the panel to name.
  if (boardFamily !== family) throw new LabError("wrong-family", LAB_IMAGE_BY_FAMILY[boardFamily]);
  const lang: Lang = msg.lang === "zh" ? "zh" : "en";
  // The warnings are worked out here from the design rather than taken from
  // the message: they decide which parts are simulated.
  const warnings = runChecks(design, lang);
  const sim = simModel(design, warnings, board.id);
  const lab = labBoard(design, board);
  if (!lab) throw new LabError("unsupported-board", `Vizio Lab doesn't run the ${board.type} yet`);
  return { design, board, sim, lab, lang };
}

const PATH = "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin";

/**
 * Names from a design as plain text: a shared design is someone else's text,
 * and a control character in it would be a terminal escape in the MOTD.
 */
export const plain = (text: string) => text.replace(/[\u0000-\u001f\u007f-\u009f]/g, "");

export function motd(
  b: Built,
  setupFile: string | null,
  busy: string[] = [],
  extra: { powerSupply?: string | null; consoleFile?: string | null; firmware?: boolean } = {},
): string {
  const name = (dev: unknown) => {
    const n = dev ? b.sim.devices.find((d) => d.device === dev)?.part.name : null;
    return n ? plain(n) : null;
  };
  const end = ["Nothing here reaches your computer. Restart in the panel reboots the board.", ""];
  const simulated = "The parts wired in the diagram answer from Vizio's device models; their readings are simulated.";
  const design = `"${plain(b.design.name)}"`;
  const lines: string[] = [];
  switch (b.lab.family) {
    case "pico":
      lines.push(
        `Vizio Lab: a ${b.lab.name} for the design ${design}, running real MicroPython (its unix port) with the Pico's machine module over Vizio's board bridge.`,
        simulated,
        `Workspace: ~/pico${setupFile ? ` (${plain(setupFile.replace(/^pico\//, ""))}: the pin setup code)` : ""}${
          extra.consoleFile ? `; ~/${plain(extra.consoleFile)} is the console's program (vizio run console)` : ""
        }.`,
        "vizio run: boot.py, main.py, then the REPL (Ctrl-D reboots, twice leaves). vizio repl: the bare REPL. vizio build: check with mpy-cross.",
        b.lab.type === "pi-pico-w"
          ? 'Not an RP2040: _thread differs, there is no machine.WDT or PIO, floats are doubles, and there is no USB. No Wi-Fi or Bluetooth either: there is no network or bluetooth module to import. Pin("LED") is the on-board LED.'
          : "Not an RP2350: _thread differs, there is no machine.WDT or PIO, floats are doubles, and there is no USB.",
      );
      return [...lines, ...end].map((l) => `${l}\r\n`).join("");
    case "avr":
      lines.push(
        `Vizio Lab: an ${b.lab.name} for the design ${design}. Your sketch, compiled by arduino-cli, runs on avr8js, an ${b.lab.type === "arduino-mega-2560-r3" ? "ATmega2560" : "ATmega328P"} emulator, against the diagram's parts.`,
        simulated,
        `Workspace: ~/sketch${setupFile ? ` (${plain(setupFile.replace(/^sketch\//, ""))}: the pin setup code)` : ""}${
          extra.consoleFile ? `; ~/${plain(extra.consoleFile)} is the console's sketch (vizio run console)` : ""
        }.`,
        "vizio build compiles; vizio run builds and runs it with Serial on this terminal (Ctrl-C stops it); vizio monitor attaches to a running sketch; vizio stop stops it.",
        "Not emulated: the bootloader and avrdude, sleep, fuses, input capture, voltages and currents.",
      );
      return [...lines, ...end].map((l) => `${l}\r\n`).join("");
    case "esp32":
      lines.push(
        `Vizio Lab: an ${b.lab.name} for the design ${design}. Your sketch, compiled by arduino-cli with Vizio's native core, runs as a Linux program on this terminal against the diagram's parts.`,
        simulated,
        `Workspace: ~/sketch${setupFile ? ` (${plain(setupFile.replace(/^sketch\//, ""))}: the pin setup code)` : ""}${
          extra.consoleFile ? `; ~/${plain(extra.consoleFile)} is the console's sketch (vizio run console)` : ""
        }.`,
        "vizio build compiles; vizio run builds and runs it with Serial on this terminal (Ctrl-C stops it).",
        `${extra.firmware ? "vizio run is" : "This is"} not real ESP32 firmware: the code runs on the computer's CPU, not an ESP32, so timing, memory and speed are the computer's. There is no Wi-Fi or Bluetooth (WiFi.status() is WL_NO_SHIELD), and a driver header such as driver/rmt.h stops the build and says it is not emulated.`,
      );
      if (extra.firmware)
        lines.push(
          "Real firmware: vizio firmware build compiles the sketch with Espressif's arduino-esp32 core, and vizio firmware run boots it in Espressif's QEMU with Serial on this terminal (Ctrl-C quits QEMU).",
          `That is serial only: the diagram's parts are not driven and show nothing, and there is no Wi-Fi or Bluetooth (starting the radio aborts the firmware, which reboots).${
            b.lab.type === "esp32-s3-devkitc-1" ? " The ESP32-S3 under QEMU is experimental." : ""
          }`,
        );
      return [...lines, ...end].map((l) => `${l}\r\n`).join("");
    default:
      break;
  }
  lines.push(`Vizio Lab: a simulated ${b.lab.name} for the design ${design}.`, simulated);
  const uartLine = b.lab.uarts
    .map((u) => {
      if (busy.includes(u.device)) return `${u.device} is in use by another session`;
      const rx = name((u.rx && (b.sim.uartInto(u.rx) ?? b.sim.serialInto(u.rx))) || null);
      if (rx) return `${u.device} (${rx} on RX)`;
      const tx = name((u.tx && b.sim.serialFrom(u.tx)) || null);
      return tx ? `${u.device} (${tx} on TX)` : u.device;
    })
    .join(", ");
  if (uartLine) lines.push(`Serial: ${uartLine}`);
  if (b.lab.i2c.length) lines.push(`I2C: ${b.lab.i2c.map((x) => `/dev/i2c-${x.bus}`).join(", ")}`);
  const cameras = b.sim.devices.filter((d) => d.device?.frame).length;
  if (cameras) lines.push(`Camera: ${Array.from({ length: Math.min(cameras, 16) }, (_, i) => `/dev/video${i}`).join(", ")} (frames drawn from the scene knobs)`);
  if (extra.powerSupply && batteryOf(b.sim, b.lab)) lines.push(`Battery: ${extra.powerSupply}/vizio-battery`);
  if (setupFile) lines.push(`Pin setup code: ~/${plain(setupFile)}`);
  return [...lines, ...end].map((l) => `${l}\r\n`).join("");
}

/** The battery a Linux board runs from (on its supply pins, or behind a regulator that is), as its power-supply files show it, or null. */
export function batteryOf(sim: SimBoard, lab: LabBoard): BatteryFiles | null {
  for (const sd of sim.devices) {
    if (!lab.powerChain.includes(sd.part.id)) continue;
    const v = sd.device?.visual(sim.now());
    if (v?.kind === "power" && v.charge !== null) return { volts: v.volts, charge: v.charge, discharging: v.amps > 0 };
  }
  return null;
}

export type SessionOptions = {
  n: number;
  /** The board family this companion runs (its image); "linux" when left out. */
  family?: LabFamily;
  /** The esp32 image has real firmware under QEMU (VIZIO_LAB_FIRMWARE): the MOTD names `vizio firmware`. */
  firmware?: boolean;
  send: (m: LabOut) => void;
  system: System;
  clock?: Clock;
  /** Called once the session has ended and let go of everything. */
  onEnd?: () => void;
  /** Bytes waiting to go out on the socket (`ws.bufferedAmount`), for flow control. */
  backlog?: () => number;
};

export function createSession(opts: SessionOptions) {
  const { n, send, system } = opts;
  const clock = opts.clock ?? realClock;
  const family: LabFamily = opts.family ?? "linux";

  let built: Built | null = null;
  let last: DesignMsg | null = null;
  let size = { cols: 80, rows: 24 };
  let home: UserHome | null = null;
  let pty: Pty | null = null;
  let bridge: Bridge | null = null;
  let bridgeServer: { path: string; server: BridgeServer; tcp?: string } | null = null;
  let releaseI2c: (() => void) | null = null;
  const ports = new Map<string, UartPort>();
  /** UART names another session holds: this one has no port there. */
  let busy: string[] = [];
  let streams: { port: UartPort; stream: ReturnType<typeof ld19Stream> }[] = [];
  let releaseVideo: (() => void) | null = null;
  /** The power-supply class directory the shell is told about (VIZIO_POWER_SUPPLY). */
  let powerSupply: string | null = null;
  let stopTick: (() => void) | null = null;
  let stopLinger: (() => void) | null = null;
  let stopBusyRetry: (() => void) | null = null;
  let lastSetupFile: string | null = null;
  let ended = false;

  let lastTick = 0;
  let lastVisuals = -Infinity;
  let visualsKey = "";
  const sendVisuals = (entries: [string, SimVisual][]) => {
    const key = JSON.stringify(entries);
    if (key === visualsKey) return;
    visualsKey = key;
    send({ type: "visuals", entries });
  };
  const postVisuals = (force: boolean) => {
    // The AVR's visuals come from its worker, which owns the board the program drives.
    if (!built || family === "avr") return;
    const now = clock.now();
    if (!force && now - lastVisuals < VISUALS_MS) return;
    lastVisuals = now;
    sendVisuals([...built.sim.visuals().entries()]);
  };
  const tick = () => {
    if (!built) return;
    try {
      const now = clock.now();
      const dt = Math.max(0, now - lastTick);
      lastTick = now;
      built.sim.tick(dt);
      const t = built.sim.now();
      for (const s of streams) {
        const bytes = s.stream.due(t);
        if (bytes.length) s.port.write(bytes);
      }
      pumpSerial(built, t);
      postVisuals(false);
    } catch (e) {
      // A device model that throws shouldn't take the companion down with it.
      system.log(`session ${n}: tick: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  const startClock = () => {
    if (stopTick) return;
    lastTick = clock.now();
    stopTick = clock.every(TICK_MS, tick);
  };

  /**
   * A serial device on the board's UART (the bus servo adapter, an HC-05):
   * what it says goes into the pty, unless an LD19 already owns that
   * direction (one writer per pty). What the maker's code writes to the pty
   * reaches the device on TX (`onData`, set in `syncNodes`).
   */
  const pumpSerial = (b: Built, t: number) => {
    for (const u of b.lab.uarts) {
      const port = ports.get(u.device);
      if (!port || !u.rx || streams.some((s) => s.port === port)) continue;
      const dev = b.sim.serialInto(u.rx);
      const bytes = dev?.serial?.transmit(4096, t) ?? [];
      if (bytes.length) port.write(Uint8Array.from(bytes));
    }
  };
  const fromPort = (device: string) => (bytes: Uint8Array) => {
    const b = built;
    const u = b?.lab.uarts.find((x) => x.device === device);
    if (!b || !u?.tx) return;
    b.sim.serialFrom(u.tx)?.serial?.receive([...bytes], b.sim.now());
  };

  /** The battery's files, after a design or a knob changed it. */
  const syncBattery = (b: Built) => {
    if (family !== "linux" || !system.dev.battery) return;
    powerSupply = system.dev.battery(n, batteryOf(b.sim, b.lab)) ?? powerSupply;
  };

  /** Make, keep or drop the UART ports so they match the board; restart the LD19 streams. */
  const syncNodes = async (b: Built) => {
    releaseVideo?.();
    releaseVideo = null;
    const cameras = b.sim.devices.filter((d) => d.device?.frame).length;
    if (cameras && system.dev.video) releaseVideo = system.dev.video(cameras);
    syncBattery(b);
    releaseI2c?.();
    releaseI2c = system.dev.i2c(b.lab.i2c.map((x) => x.bus));
    const want = new Set(b.lab.uarts.map((u) => u.device));
    for (const [device, port] of ports)
      if (!want.has(device)) {
        port.close();
        ports.delete(device);
      }
    // A port the new board still has is kept: a maker's open serial.Serial survives a rebuild.
    busy = [];
    for (const device of want)
      if (!ports.has(device)) {
        const port = await system.dev.uart(device);
        if (ended) {
          if (port && port !== "busy") port.close();
          return;
        }
        if (port === "busy") busy.push(device);
        else if (port) {
          ports.set(device, port);
          port.onData?.(fromPort(device));
        }
      }
    streams = [];
    for (const u of b.lab.uarts) {
      const port = ports.get(u.device);
      const dev = u.rx ? b.sim.uartInto(u.rx) : null;
      if (port && dev?.uart) {
        const uart = dev.uart;
        streams.push({ port, stream: ld19Stream((count, t) => uart.records(count, t)) });
      }
    }
  };

  const writeFile = async (name: string, content: string): Promise<string | null> => {
    if (!home) return null;
    try {
      return await system.writeHomeFile(home, name, content);
    } catch (e) {
      system.log(`session ${n}: could not write ${name}: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    }
  };
  /** The workspace's files: the pin setup code (and the AVR's console sketch); the setup file's name. */
  let consoleFile: string | null = null;
  const writeSetup = async (b: Built): Promise<string | null> => {
    const setup = pinSetup(b.design, b.board.id, b.lang);
    if (!setup) return null;
    // A microcontroller's workspace has fixed names: arduino-cli wants the
    // sketch named after its folder, and a Pico runs main.py.
    const name =
      b.lab.family === "pico" ? `${b.lab.workspace}/main.py` : b.lab.workspace ? `${b.lab.workspace}/${b.lab.workspace}.ino` : setup.filename;
    const written = await writeFile(name, setup.code);
    if (b.lab.family === "pico") {
      // The real-MicroPython program the page's Program editor starts with: the pin setup code plus an example loop.
      consoleFile = await writeFile(`${b.lab.workspace}/console.py`, exampleProgram(b.sim, setup.code, b.lang));
    }
    if (b.lab.family === "avr" || b.lab.family === "esp32") {
      // In a folder of its own: arduino-cli builds every .ino of a sketch folder as one program.
      const sketch = consoleSketch(b.design, b.board.id, b.lang);
      consoleFile = sketch ? await writeFile("console/console.ino", sketch.code) : null;
    }
    return written;
  };

  const uartNames = () => [...ports.keys()];

  /** After a start or update: one more try at the UART names another session held. */
  const retryBusyLater = () => {
    stopBusyRetry?.();
    stopBusyRetry = null;
    if (!busy.length) return;
    stopBusyRetry = clock.after(BUSY_RETRY_MS, () => {
      stopBusyRetry = null;
      chain = chain
        .then(async () => {
          const b = built;
          if (ended || !b || !busy.length) return;
          const before = busy.length;
          await syncNodes(b);
          if (ended || built !== b || busy.length >= before) return;
          send({ type: "updated", uarts: uartNames(), setupFile: lastSetupFile });
        })
        .catch(fail);
    });
  };

  // Flow control: pause the shell while the socket is backed up.
  let paused: Pty | null = null;
  let stopDrain: (() => void) | null = null;
  const unpause = () => {
    stopDrain?.();
    stopDrain = null;
    const p = paused;
    paused = null;
    if (p && p === pty) p.resume();
  };
  const checkBacklog = (p: Pty) => {
    if (!opts.backlog || paused || opts.backlog() <= BACKLOG_HIGH) return;
    paused = p;
    p.pause();
    stopDrain = clock.every(DRAIN_POLL_MS, () => {
      if (pty !== p || (opts.backlog?.() ?? 0) < BACKLOG_LOW) unpause();
    });
  };

  const startShell = (b: Built, setupFile: string | null) => {
    if (!home) return;
    send({ type: "term.out", data: motd(b, setupFile, busy, { powerSupply, consoleFile, firmware: family === "esp32" && !!opts.firmware }) });
    const env: Record<string, string> = {
      HOME: home.home,
      USER: home.user,
      LOGNAME: home.user,
      SHELL: "/bin/bash",
      PATH,
      TERM: "xterm-256color",
      LANG: "C.UTF-8",
      // A container can't take a hostname per session; the prompt and the
      // image's `hostname` read this instead.
      VIZIO_HOST: b.lab.host,
      VIZIO_BOARD: b.lab.type,
      VIZIO_LAB_FAMILY: family,
    };
    if (family === "linux") env.GPIOZERO_PIN_FACTORY = "vizio";
    if (bridgeServer) env.VIZIO_BOARD_SOCK = bridgeServer.path;
    if (bridgeServer?.tcp) env.VIZIO_BOARD_TCP = bridgeServer.tcp;
    if (powerSupply) env.VIZIO_POWER_SUPPLY = powerSupply;
    if (family === "pico") {
      env.VIZIO_PICO_HOME = `${home.home}/pico`;
      // The pins one run left driven, for the next to float: in the session's own home.
      env.VIZIO_PICO_PINS = `${home.home}/.vizio/pins`;
    }
    const cwd = b.lab.workspace ? `${home.home}/${b.lab.workspace}` : undefined;
    const p = system.spawnShell({ home, env, cols: size.cols, rows: size.rows, ...(cwd ? { cwd } : {}) });
    pty = p;
    p.onData((data) => {
      if (pty !== p) return;
      send({ type: "term.out", data });
      checkBacklog(p);
    });
    p.onExit((code) => {
      if (pty !== p) return; // a shell this session already replaced
      pty = null;
      if (!ended) send({ type: "term.exit", code });
    });
  };

  const start = async (msg: DesignMsg) => {
    const b = buildBoard(msg, family);
    try {
      await bringUp(b);
    } catch (e) {
      // Half a start is no start: a later design starts afresh, and restart has nothing to restart.
      await stopQuietly();
      throw e;
    }
    last = msg;
  };

  const bringUp = async (b: Built) => {
    built = b;
    home = await system.prepareUser(b.lab.user);
    if (ended) return;
    if (family === "avr") startAvr(b);
    bridge = createBridge(b.sim, b.lab, family === "avr" ? avrOps : {});
    try {
      bridgeServer = await system.serveBridge(n, bridge, family === "pico" ? { tcp: true } : undefined);
    } catch (e) {
      system.log(`session ${n}: no bridge socket: ${e instanceof Error ? e.message : String(e)}`);
      bridgeServer = null;
    }
    if (ended) return;
    await syncNodes(b);
    if (ended) return;
    const setupFile = await writeSetup(b);
    if (ended) return;
    lastSetupFile = setupFile;
    startShell(b, setupFile);
    if (family !== "avr") startClock();
    send({ type: "ready", user: b.lab.user, host: b.lab.host, uarts: uartNames(), setupFile });
    retryBusyLater();
    visualsKey = "";
    postVisuals(true);
  };

  const update = async (msg: DesignMsg) => {
    const b = buildBoard(msg, family);
    // A design whose board needs another user (the board select moved to
    // another board) is a reboot, not an update; so is another microcontroller
    // (its host, its compiler target and its workspace are the board's).
    if (!built || b.lab.user !== built.lab.user || (family !== "linux" && b.lab.type !== built.lab.type)) {
      await stopQuietly();
      await start(msg);
      return;
    }
    built = b;
    bridge?.setBoard(b.sim, b.lab);
    avr?.worker.send({ type: "design", design: b.design, boardId: b.board.id });
    await syncNodes(b);
    if (ended) return;
    const setupFile = await writeSetup(b);
    lastSetupFile = setupFile;
    send({ type: "updated", uarts: uartNames(), setupFile });
    retryBusyLater();
    visualsKey = "";
    postVisuals(true);
  };

  // Each part is let go of on its own: one that fails doesn't keep the
  // others (a UART name, an I²C placeholder) held.
  /** Let go of everything, logging (not throwing) what wouldn't let go: a reboot goes on regardless. */
  const stopQuietly = () =>
    stopAll().catch((e: unknown) => void system.log(`session ${n}: stopping: ${e instanceof Error ? e.message : String(e)}`));

  const stopAll = async () => {
    const problems: unknown[] = [];
    const safely = (fn: () => void) => {
      try {
        fn();
      } catch (e) {
        problems.push(e);
      }
    };
    stopTick?.();
    stopTick = null;
    stopBusyRetry?.();
    stopBusyRetry = null;
    unpause();
    const p = pty;
    pty = null;
    if (p) safely(() => p.kill());
    const i2c = releaseI2c;
    releaseI2c = null;
    if (i2c) safely(i2c);
    for (const port of ports.values()) safely(() => port.close());
    ports.clear();
    busy = [];
    streams = [];
    const video = releaseVideo;
    releaseVideo = null;
    if (video) safely(video);
    if (powerSupply && system.dev.battery) safely(() => void system.dev.battery!(n, null));
    powerSupply = null;
    consoleFile = null;
    const a = avr;
    avr = null;
    if (a) {
      a.detach();
      for (const w of a.waiting.splice(0)) w.reject(new BridgeError("RuntimeError", "The board restarted"));
      await a.worker.terminate().catch((e: unknown) => problems.push(e));
    }
    const s = bridgeServer;
    bridgeServer = null;
    bridge = null;
    built = null;
    visualsKey = "";
    if (s) await s.server.close().catch((e: unknown) => problems.push(e));
    if (problems.length) throw problems[0];
  };

  // ---- the AVR: a worker per session, and the bridge's avr.* ops

  type Waiting = { resolve(bytes: number): void; reject(e: Error): void };
  let avr: {
    worker: AvrWorker;
    running: boolean;
    speed: number | null;
    capacity: number | null;
    loaded: number | null;
    /** The one client `avr.attach` streams Serial to. */
    subscriber: BridgeClient | null;
    /** Notes from the runner (a baud SoftwareSerial can't do) with no terminal attached yet: shown to the next one. */
    notes: string[];
    waiting: Waiting[];
    detach(): void;
  } | null = null;

  const onAvr = (msg: AvrOut) => {
    const a = avr;
    if (!a || ended) return;
    switch (msg.type) {
      case "serial":
        a.subscriber?.push({ event: "serial", bytes: [...msg.bytes] });
        return;
      case "speed":
        a.speed = msg.x;
        a.capacity = msg.capacity;
        return;
      case "note":
        system.log(`session ${n}: avr note: ${msg.message}`);
        if (a.subscriber) a.subscriber.push({ event: "note", text: msg.message });
        else a.notes.push(msg.message);
        return;
      case "visuals":
        sendVisuals(msg.visuals);
        return;
      case "loaded":
        a.loaded = msg.bytes;
        a.waiting.shift()?.resolve(msg.bytes);
        return;
      case "error":
        system.log(`session ${n}: avr ${msg.during}: ${msg.message}`);
        if (msg.during === "load") a.waiting.shift()?.reject(new BridgeError("ValueError", msg.message));
        else if (msg.during === "worker") {
          a.running = false;
          for (const w of a.waiting.splice(0)) w.reject(new BridgeError("RuntimeError", msg.message));
        }
        return;
      default:
        return; // board, pins: nothing to pass on
    }
  };

  const startAvr = (b: Built) => {
    if (!system.spawnAvr) throw new Error("This companion can't start the AVR emulator");
    // A late message from a worker a restart already replaced is dropped.
    let mine: AvrWorker | null = null;
    const worker = system.spawnAvr((m) => {
      if (avr && avr.worker === mine) onAvr(m);
    });
    mine = worker;
    const a: NonNullable<typeof avr> = {
      worker,
      running: false,
      speed: null,
      capacity: null,
      loaded: null,
      subscriber: null,
      notes: [],
      waiting: [],
      detach() {
        const s = a.subscriber;
        a.subscriber = null;
        s?.push({ event: "detached" });
      },
    };
    avr = a;
    worker.send({ type: "design", design: b.design, boardId: b.board.id });
  };

  const needAvr = () => {
    if (!avr) throw new BridgeError("RuntimeError", "The board isn't running");
    return avr;
  };

  const avrOps: Record<string, BridgeOp> = {
    "avr.load": async (req) => {
      const a = needAvr();
      if (typeof req.path !== "string" || !req.path) throw new BridgeError("ValueError", "path is the .hex file to load");
      if (!home || !system.readHomeFile) throw new BridgeError("RuntimeError", "This companion can't read programs");
      let hex: string;
      try {
        hex = (await system.readHomeFile(home, req.path, HEX_FILE_CAP)).toString("latin1");
      } catch (e) {
        throw new BridgeError("OSError", `Can't load ${req.path}: ${e instanceof Error ? e.message : String(e)}`);
      }
      if (avr !== a) throw new BridgeError("RuntimeError", "The board restarted");
      const bytes = await new Promise<number>((resolve, reject) => {
        const w: Waiting = { resolve, reject };
        a.waiting.push(w);
        const stop = clock.after(AVR_LOAD_MS, () => {
          const i = a.waiting.indexOf(w);
          if (i >= 0) a.waiting.splice(i, 1);
          reject(new BridgeError("RuntimeError", "The emulator didn't load the program in time"));
        });
        const settle = <T,>(f: (v: T) => void) => (v: T) => {
          stop();
          f(v);
        };
        w.resolve = settle(resolve);
        w.reject = settle(reject);
        a.worker.send({ type: "load", hex });
      });
      a.worker.send({ type: "start" });
      a.running = true;
      return { bytes };
    },
    "avr.stop": () => {
      const a = needAvr();
      a.worker.send({ type: "stop" });
      a.running = false;
      return {};
    },
    "avr.reset": () => {
      needAvr().worker.send({ type: "reset" });
      return {};
    },
    "avr.status": () => {
      const a = needAvr();
      return { running: a.running, loaded: a.loaded, speed: a.speed, capacity: a.capacity, board: built?.lab.type ?? null };
    },
    "avr.attach": (_req, client) => {
      const a = needAvr();
      if (!client) throw new BridgeError("RuntimeError", "avr.attach streams over the bridge socket");
      // One terminal at a time hears the sketch, as one Serial Monitor holds the port.
      if (a.subscriber && a.subscriber !== client) a.detach();
      a.subscriber = client;
      client.onClose(() => {
        if (a.subscriber === client) a.subscriber = null;
      });
      for (const text of a.notes.splice(0)) client.push({ event: "note", text });
      return { attached: true, running: a.running };
    },
    "avr.detach": (_req, client) => {
      const a = needAvr();
      if (a.subscriber === client) a.subscriber = null;
      return {};
    },
    "avr.serial": (req) => {
      const a = needAvr();
      const v = req.bytes;
      if (!Array.isArray(v) || v.some((x) => typeof x !== "number" || !Number.isInteger(x)))
        throw new BridgeError("ValueError", "bytes must be a list of whole numbers");
      if (v.length > SERIAL_CHUNK) throw new BridgeError("ValueError", `bytes is longer than ${SERIAL_CHUNK}`);
      if (v.length) a.worker.send({ type: "serial", bytes: Uint8Array.from(v as number[], (x) => x & 0xff) });
      return {};
    },
  };

  const fail = (e: unknown) => {
    if (e instanceof LabError) send({ type: "error", code: e.code, message: e.message });
    else {
      system.log(`session ${n}: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
      send({ type: "error", code: "internal", message: e instanceof Error ? e.message : String(e) });
    }
  };

  const handleOne = async (msg: LabIn) => {
    if (ended) return;
    switch (msg.type) {
      case "design":
        size = { cols: clampSize(msg.cols, size.cols), rows: clampSize(msg.rows, size.rows) };
        if (built) {
          await update(msg);
          last = msg;
        } else await start(msg);
        return;
      case "term.in":
        if (typeof msg.data === "string") pty?.write(msg.data);
        return;
      case "term.resize":
        size = { cols: clampSize(msg.cols, size.cols), rows: clampSize(msg.rows, size.rows) };
        pty?.resize(size.cols, size.rows);
        return;
      case "scene": {
        if (typeof msg.partId !== "string" || typeof msg.id !== "string") return;
        const value = msg.value;
        if (typeof value !== "number" && typeof value !== "boolean" && typeof value !== "string") return;
        if (typeof value === "string" && value.length > TEXT_KNOB_CAP) return;
        const dev = built?.sim.devices.find((d) => d.part.id === msg.partId)?.device;
        dev?.setScene(msg.id, value);
        avr?.worker.send({ type: "scene", partId: msg.partId, id: msg.id, value });
        if (built) syncBattery(built);
        postVisuals(true);
        return;
      }
      case "restart":
        // A reboot: everything afresh, the devices at their defaults.
        await stopQuietly();
        if (last) await start(last);
        return;
      default:
        throw new LabError("protocol", `Vizio Lab doesn't know the message ${JSON.stringify((msg as { type?: unknown }).type)}`);
    }
  };

  let chain: Promise<void> = Promise.resolve();
  const end = (): Promise<void> => {
    if (ended) return chain;
    ended = true;
    stopLinger?.();
    stopLinger = null;
    chain = chain
      .then(stopAll)
      .catch((e) => void system.log(`session ${n}: ending: ${e instanceof Error ? e.message : String(e)}`))
      .finally(() => {
        try {
          opts.onEnd?.();
        } catch (e) {
          system.log(`session ${n}: ending: ${e instanceof Error ? e.message : String(e)}`);
        }
      });
    return chain;
  };

  return {
    /** One raw text frame from the socket, after `hello`. */
    receive(text: string): Promise<void> {
      let msg: LabIn;
      try {
        if (Buffer.byteLength(text, "utf8") > LAB_DESIGN_CAP) {
          send({ type: "error", code: "too-large", message: `The design is over ${LAB_DESIGN_CAP} bytes` });
          return chain;
        }
        msg = JSON.parse(text) as LabIn;
        if (!msg || typeof msg !== "object" || typeof msg.type !== "string") throw new Error("not a message");
      } catch {
        send({ type: "error", code: "protocol", message: "A message is a JSON object with a type" });
        return chain;
      }
      chain = chain.then(() => handleOne(msg)).catch(fail);
      return chain;
    },
    /** The socket closed: the session ends a little later. */
    socketClosed() {
      if (ended || stopLinger) return;
      stopLinger = clock.after(LINGER_MS, () => void end());
    },
    end,
    get ended() {
      return ended;
    },
  };
}

export type Session = ReturnType<typeof createSession>;
