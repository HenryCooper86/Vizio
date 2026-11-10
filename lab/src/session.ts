// One lab session: one WebSocket's board, shell and device nodes. The browser
// sends a design; the session checks it, builds the SimBoard, makes the
// board's user, home file, device nodes and bridge socket, starts bash in a
// PTY and answers `ready`. A later design rebuilds the board and the nodes but
// keeps the shell (killing a maker's editor over a wire drag would be rude);
// `restart` is a reboot. Everything that touches the system goes through
// `System`, and time through `Clock`, so tests drive the whole logic with
// fakes, as src/sim/mpy/worker.ts's `createHandler` is driven.

import { runChecks } from "../../src/checks";
import { CodedError } from "../../src/design/errors";
import { parseDesign } from "../../src/design/schema";
import type { Design, PlacedPart } from "../../src/design/types";
import { boardLanguage } from "../../src/export/pinSetupModel";
import { pinSetup } from "../../src/export/pinSetup";
import type { Lang } from "../../src/i18n/lang";
import { LAB_DESIGN_CAP, labRuns, type LabErrorCode, type LabIn, type LabOut } from "../../src/sim/lab/protocol";
import { simModel } from "../../src/sim/model";
import type { SimBoard } from "../../src/sim/types";
import { labBoard, type LabBoard } from "./boards";
import { createBridge, type Bridge, type BridgeServer } from "./bridge";
import type { DevLayer, UartPort } from "./devNodes";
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
  /** Write the setup file into the home; returns the file name written (maybe with `.new`), or null. */
  writeHomeFile(home: UserHome, name: string, content: string): Promise<string | null>;
  dev: DevLayer;
  /** The bridge socket for session `n`, served; null when it can't be served here. */
  serveBridge(n: number, bridge: Bridge): Promise<{ path: string; server: BridgeServer } | null>;
  spawnShell(opts: { home: UserHome; env: Record<string, string>; cols: number; rows: number }): Pty;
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

class LabError extends Error {
  constructor(
    readonly code: LabErrorCode,
    message: string,
  ) {
    super(message);
  }
}

/** Check a design message and build its board; throws a LabError the panel can show. */
export function buildBoard(msg: DesignMsg): Built {
  let design: Design;
  try {
    design = parseDesign(msg.design);
  } catch (e) {
    throw new LabError("bad-design", e instanceof CodedError || e instanceof Error ? e.message : "The design could not be read");
  }
  const board = design.parts.find((p) => p.id === msg.boardId);
  if (!board || !boardLanguage(board.type)) throw new LabError("not-a-board", `${String(msg.boardId)} is not a board of this design`);
  if (!labRuns(board.type)) throw new LabError("unsupported-board", `Vizio Lab doesn't run the ${board.type} yet`);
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

export function motd(b: Built, setupFile: string | null, busy: string[] = []): string {
  const lines = [
    `Vizio Lab: a simulated ${b.lab.name} for the design "${plain(b.design.name)}".`,
    "The parts wired in the diagram answer from Vizio's device models; their readings are simulated.",
  ];
  const uartLine = b.lab.uarts
    .map((u) => {
      const dev = u.rx ? b.sim.uartInto(u.rx) : null;
      const what = dev ? b.sim.devices.find((d) => d.device === dev)?.part.name : null;
      if (busy.includes(u.device)) return `${u.device} is in use by another session`;
      return what ? `${u.device} (${plain(what)} on RX)` : u.device;
    })
    .join(", ");
  if (uartLine) lines.push(`Serial: ${uartLine}`);
  if (b.lab.i2c.length) lines.push(`I2C: ${b.lab.i2c.map((x) => `/dev/i2c-${x.bus}`).join(", ")}`);
  if (setupFile) lines.push(`Pin setup code: ~/${plain(setupFile)}`);
  lines.push("Nothing here reaches your computer. Restart in the panel reboots the board.", "");
  return lines.map((l) => `${l}\r\n`).join("");
}

export type SessionOptions = {
  n: number;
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

  let built: Built | null = null;
  let last: DesignMsg | null = null;
  let size = { cols: 80, rows: 24 };
  let home: UserHome | null = null;
  let pty: Pty | null = null;
  let bridge: Bridge | null = null;
  let bridgeServer: { path: string; server: BridgeServer } | null = null;
  let releaseI2c: (() => void) | null = null;
  const ports = new Map<string, UartPort>();
  /** UART names another session holds: this one has no port there. */
  let busy: string[] = [];
  let streams: { port: UartPort; stream: ReturnType<typeof ld19Stream> }[] = [];
  let stopTick: (() => void) | null = null;
  let stopLinger: (() => void) | null = null;
  let ended = false;

  let lastTick = 0;
  let lastVisuals = -Infinity;
  let visualsKey = "";
  const postVisuals = (force: boolean) => {
    if (!built) return;
    const now = clock.now();
    if (!force && now - lastVisuals < VISUALS_MS) return;
    lastVisuals = now;
    const entries = [...built.sim.visuals().entries()];
    const key = JSON.stringify(entries);
    if (key === visualsKey) return;
    visualsKey = key;
    send({ type: "visuals", entries });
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

  /** Make, keep or drop the UART ports so they match the board; restart the LD19 streams. */
  const syncNodes = async (b: Built) => {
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
        else if (port) ports.set(device, port);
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

  const writeSetup = async (b: Built): Promise<string | null> => {
    if (!home) return null;
    const setup = pinSetup(b.design, b.board.id, b.lang);
    if (!setup) return null;
    try {
      return await system.writeHomeFile(home, setup.filename, setup.code);
    } catch (e) {
      system.log(`session ${n}: could not write ${setup.filename}: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    }
  };

  const uartNames = () => [...ports.keys()];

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
    send({ type: "term.out", data: motd(b, setupFile, busy) });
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
      GPIOZERO_PIN_FACTORY: "vizio",
    };
    if (bridgeServer) env.VIZIO_BOARD_SOCK = bridgeServer.path;
    const p = system.spawnShell({ home, env, cols: size.cols, rows: size.rows });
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
    const b = buildBoard(msg);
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
    bridge = createBridge(b.sim, b.lab);
    try {
      bridgeServer = await system.serveBridge(n, bridge);
    } catch (e) {
      system.log(`session ${n}: no bridge socket: ${e instanceof Error ? e.message : String(e)}`);
      bridgeServer = null;
    }
    if (ended) return;
    await syncNodes(b);
    if (ended) return;
    const setupFile = await writeSetup(b);
    if (ended) return;
    startShell(b, setupFile);
    startClock();
    send({ type: "ready", user: b.lab.user, host: b.lab.host, uarts: uartNames(), setupFile });
    visualsKey = "";
    postVisuals(true);
  };

  const update = async (msg: DesignMsg) => {
    const b = buildBoard(msg);
    // A design whose board needs another user (the board select moved to
    // another family) is a reboot, not an update.
    if (!built || b.lab.user !== built.lab.user) {
      await stopQuietly();
      await start(msg);
      return;
    }
    built = b;
    bridge?.setBoard(b.sim, b.lab);
    await syncNodes(b);
    if (ended) return;
    const setupFile = await writeSetup(b);
    send({ type: "updated", uarts: uartNames(), setupFile });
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
    const s = bridgeServer;
    bridgeServer = null;
    bridge = null;
    built = null;
    visualsKey = "";
    if (s) await s.server.close().catch((e: unknown) => problems.push(e));
    if (problems.length) throw problems[0];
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
        if (typeof msg.value !== "number" && typeof msg.value !== "boolean") return;
        const dev = built?.sim.devices.find((d) => d.part.id === msg.partId)?.device;
        dev?.setScene(msg.id, msg.value);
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
