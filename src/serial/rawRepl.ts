// Putting a program on a Raspberry Pi Pico running MicroPython, over the
// serial monitor's connection: MicroPython's raw REPL, as its own
// tools/pyboard.py and mpremote speak it. Pure over a small byte port, so it
// is tested against a made-up board (fakeMicroPython.ts) with no browser.
//
// The steps, each one the board's own answer before the next:
//  1. Ctrl-C twice (stops a running main.py), then Ctrl-A: the board answers
//     "raw REPL; CTRL-B to exit\r\n>". No answer in a few seconds: no MicroPython.
//  2. Ask it what it is (sys.implementation.name, os.uname().machine), so the
//     maker can be asked before writing to a board the design isn't for.
//  3. Write the program to a file of its own, vizio-new-main.py, 256 bytes a
//     command, and check its size. main.py is not touched until the whole new
//     file is on the board, so a cable pulled here leaves the board as it was.
//  4. One command keeps an old main.py as main-before-vizio.py (or -2, -3, …,
//     whichever is free) and renames the new file to main.py; if that second
//     rename fails it puts the old one back.
//  5. Ctrl-B back to the friendly REPL, then Ctrl-D there: a soft reboot, which
//     runs main.py (a soft reset inside the raw REPL skips main.py).
//
// Flow control: each command goes in raw-paste mode (Ctrl-E "A" Ctrl-A) when
// the board answers "R\x01". The board then says how many bytes it can take
// (its window) and sends \x01 each time it has room for another window, so
// nothing is ever sent that its USB buffer could drop; every MicroPython since
// 1.14 has it, which covers every Pico 2 and Pico W build. A board that
// answers otherwise gets the plain raw REPL, written as pyboard does it:
// 256 bytes at a time with 10 ms between them. Either way each command is
// small (one 256-byte piece of the file) and is answered before the next.

/** What the session in session.ts offers; a test passes its own. */
export interface ReplPort {
  writeBytes(bytes: Uint8Array): Promise<void>;
  divert(tap: { bytes(bytes: Uint8Array): void; end(): void }): () => void;
}

/** The two boards a starter program can be put on. */
export const PICO_BOARDS = ["pi-pico-2", "pi-pico-w"] as const;
export type PicoBoard = (typeof PICO_BOARDS)[number];
export const isPicoBoard = (type: string): type is PicoBoard => (PICO_BOARDS as readonly string[]).includes(type);

/** MicroPython's download page for each board's firmware (the .uf2 file). */
export const MICROPYTHON_DOWNLOAD: Record<PicoBoard, string> = {
  "pi-pico-2": "https://micropython.org/download/RPI_PICO2/",
  "pi-pico-w": "https://micropython.org/download/RPI_PICO_W/",
};

/** The file the program is written to before it becomes main.py. */
export const NEW_FILE = "vizio-new-main.py";
/** An old main.py is kept under this name, or with -2, -3, … before .py if it is taken. */
export const BACKUP_STEM = "main-before-vizio";

/** Bytes of the program written by one command (pyboard's own chunk size). */
export const FILE_CHUNK = 256;
/** In the plain raw REPL: bytes written at once, and the pause after each (pyboard's). */
export const RAW_CHUNK = 256;
export const RAW_PAUSE_MS = 10;

/**
 * Which board a MicroPython build says it is. rp2's `os.uname().machine` is
 * the board's MICROPY_HW_BOARD_NAME + " with " + the chip: "Raspberry Pi
 * Pico2 with RP2350" (RPI_PICO2), "Raspberry Pi Pico W with RP2040"
 * (RPI_PICO_W). Spaces are ignored, so "Pico 2" reads the same.
 * "pico" is the first Pico, "pico-2-w" the Pico 2 W; neither is a board
 * Vizio has, and null is anything else.
 */
export type MachineKind = PicoBoard | "pico" | "pico-2-w" | null;
export function boardFromMachine(machine: string): MachineKind {
  const m = /raspberrypipico(2?)(w?)with/.exec(machine.toLowerCase().replace(/\s+/g, ""));
  if (!m) return null;
  if (m[1] && m[2]) return "pico-2-w";
  if (m[1]) return "pi-pico-2";
  if (m[2]) return "pi-pico-w";
  return "pico";
}

export type BoardIdentity = { implementation: string; machine: string; kind: MachineKind };

/**
 * Where a failure happened, which says what state the board is in:
 * `check` and `write` leave main.py as it was; `swap` is the one command that
 * renames files; at `restart` the program is already main.py.
 */
export type Stage = "check" | "write" | "swap" | "restart";
/**
 * `no-answer`: no raw REPL prompt (no MicroPython, or a program that won't stop).
 * `not-micropython`: a raw REPL from another Python (CircuitPython has one).
 * `board-error`: the board ran a command and raised an error; `detail` is its traceback.
 * `lost`: the connection ended. `stuck`: the board stopped answering, or answered out of turn.
 */
export type FailCode = "no-answer" | "not-micropython" | "board-error" | "lost" | "stuck";

export class UploadError extends Error {
  constructor(
    readonly code: FailCode,
    readonly stage: Stage,
    /** The board's own text: its traceback, or the Python it says it is. */
    readonly detail = "",
    /** At `restart`: the name the old main.py was kept as ("" for none). */
    readonly backup: string | null = null,
  ) {
    super(`${code} at ${stage}${detail ? `: ${detail}` : ""}`);
    this.name = "UploadError";
  }
}

export type Progress = { step: "checking" } | { step: "writing"; percent: number } | { step: "saving" } | { step: "restarting" };

export type ReplOptions = {
  /** How long the board has to show the raw REPL prompt, in all (two tries). */
  promptMs?: number;
  /** How long one command may take to answer. */
  replyMs?: number;
  /** How long to wait for the friendly prompt before the soft reboot. */
  friendlyMs?: number;
  /** Waits between bytes; a test passes one that doesn't. */
  sleep?(ms: number): Promise<void>;
};

const DEFAULTS = { promptMs: 4000, replyMs: 10000, friendlyMs: 2000 };
const realSleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

const bytesOf = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const utf8 = new TextEncoder();
const RAW_PROMPT = bytesOf("raw REPL; CTRL-B to exit\r\n>");
// What the plain raw REPL says when it took Ctrl-E "A" Ctrl-A as code and Ctrl-A
// re-entered it: the prompt with its first two bytes already read.
const RAW_PROMPT_REST = bytesOf("w REPL; CTRL-B to exit\r\n>");

class Ended extends Error {}
class TimedOut extends Error {}

/** The board's bytes as they arrive, read by marker or count, with a time limit. */
class Inbox {
  private buf = new Uint8Array(0);
  private wake: (() => void) | null = null;
  ended = false;

  push = (bytes: Uint8Array) => {
    const next = new Uint8Array(this.buf.length + bytes.length);
    next.set(this.buf);
    next.set(bytes, this.buf.length);
    this.buf = next;
    this.wake?.();
  };
  end = () => {
    this.ended = true;
    this.wake?.();
  };
  clear() {
    this.buf = new Uint8Array(0);
  }
  get available() {
    return this.buf.length;
  }

  private async waitFor<T>(found: () => T | null, ms: number): Promise<T> {
    const until = Date.now() + ms;
    for (;;) {
      const hit = found();
      if (hit !== null) return hit;
      if (this.ended) throw new Ended();
      const left = until - Date.now();
      if (left <= 0) throw new TimedOut();
      await new Promise<void>((done) => {
        const t = setTimeout(done, left);
        this.wake = () => {
          clearTimeout(t);
          done();
        };
      });
      this.wake = null;
    }
  }

  private cut(n: number): Uint8Array {
    const head = this.buf.slice(0, n);
    this.buf = this.buf.slice(n);
    return head;
  }

  /** Everything up to and including `marker`. */
  until(marker: Uint8Array, ms: number): Promise<Uint8Array> {
    return this.waitFor(() => {
      const at = indexOf(this.buf, marker);
      return at < 0 ? null : this.cut(at + marker.length);
    }, ms);
  }

  take(n: number, ms: number): Promise<Uint8Array> {
    return this.waitFor(() => (this.buf.length >= n ? this.cut(n) : null), ms);
  }
}

function indexOf(hay: Uint8Array, needle: Uint8Array): number {
  outer: for (let i = 0; i + needle.length <= hay.length; i++) {
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}

const same = (a: Uint8Array, s: string) => a.length === s.length && [...a].every((b, i) => b === s.charCodeAt(i));

/**
 * A Python bytes literal for `data`: printable ASCII as it is, everything
 * else (and the quote and backslash) as \xNN, so the command is plain ASCII
 * whatever the program's language.
 */
export function bytesLiteral(data: Uint8Array): string {
  let s = "b'";
  for (const b of data) s += b >= 0x20 && b < 0x7f && b !== 0x27 && b !== 0x5c ? String.fromCharCode(b) : `\\x${b.toString(16).padStart(2, "0")}`;
  return s + "'";
}

/** Prints the Python and the board it runs on, one per line. */
export const IDENTIFY = "import sys, os\nprint(sys.implementation.name)\nprint(os.uname().machine)";
export const OPEN_NEW = `f = open('/${NEW_FILE}', 'wb')\nw = f.write`;
export const CLOSE_NEW = `f.close()\ndel f, w\nimport os\nprint(os.stat('/${NEW_FILE}')[6])`;
/** After a board error mid-write: close and remove the part-written file, quietly. */
export const CLEAN_UP = `try:\n    f.close()\nexcept Exception:\n    pass\nimport os\ntry:\n    os.remove('/${NEW_FILE}')\nexcept OSError:\n    pass`;
/** Keeps an old main.py under the first free name, puts the new file in its place, prints which name. */
export const SWAP = [
  "def _vizio():",
  "    import os",
  "    names = os.listdir('/')",
  "    kept = ''",
  "    if 'main.py' in names:",
  `        kept = '${BACKUP_STEM}.py'`,
  "        n = 2",
  "        while kept in names:",
  `            kept = '${BACKUP_STEM}-%d.py' % n`,
  "            n += 1",
  "        os.rename('/main.py', '/' + kept)",
  "    try:",
  `        os.rename('/${NEW_FILE}', '/main.py')`,
  "    except Exception:",
  "        if kept:",
  "            os.rename('/' + kept, '/main.py')",
  "        raise",
  "    print('kept:' + kept)",
  "_vizio()",
  "del _vizio",
].join("\n");

export interface RawRepl {
  /** What the board says it is. Throws `not-micropython` for another Python. */
  identify(): Promise<BoardIdentity>;
  /** Writes `code` as main.py, keeping an old main.py; resolves with the name it was kept as, or null when there was none. */
  putMain(code: string, onProgress: (p: Progress) => void): Promise<{ backup: string | null }>;
  /** Back to the friendly REPL and a soft reboot, so main.py runs; the bytes go back to the log. */
  runMain(): Promise<void>;
  /** Back to the friendly REPL with nothing written; the bytes go back to the log. */
  leave(): Promise<void>;
}

/**
 * Stops whatever runs on the board and enters its raw REPL. Rejects with
 * `no-answer` when no prompt comes, or `lost` when the connection ends.
 * From here until `runMain` or `leave` (or a failure) the board's bytes come
 * here and not to the log.
 */
export async function openRawRepl(port: ReplPort, options: ReplOptions = {}): Promise<RawRepl> {
  const o = { ...DEFAULTS, ...options };
  const sleep = options.sleep ?? realSleep;
  const inbox = new Inbox();
  let released = false;
  const stopTap = port.divert({ bytes: inbox.push, end: inbox.end });
  const release = () => {
    if (released) return;
    released = true;
    stopTap();
  };
  let stage: Stage = "check";
  let backup: string | null = null;
  // Raw-paste is tried on the first command; a board without it isn't asked again.
  let paste: boolean | null = null;

  const fail = (e: unknown): UploadError => {
    if (e instanceof UploadError) return e;
    const code: FailCode = e instanceof TimedOut ? "stuck" : "lost";
    return new UploadError(code, stage, "", stage === "restart" ? backup : null);
  };
  const write = async (bytes: Uint8Array) => {
    if (inbox.ended) throw new Ended();
    try {
      await port.writeBytes(bytes);
    } catch {
      throw new Ended();
    }
  };
  const decode = (b: Uint8Array) => new TextDecoder().decode(b);

  /** Raw-paste: never more bytes out than the board has said it has room for. */
  const pasteWrite = async (data: Uint8Array, window: number) => {
    let room = window;
    let i = 0;
    while (i < data.length) {
      while (room === 0 || inbox.available > 0) {
        const b = await inbox.take(1, o.replyMs);
        if (b[0] === 0x01) room += window;
        else if (b[0] === 0x04) {
          // The board ended the paste early: acknowledge, and read what it says as usual.
          await write(bytesOf("\x04"));
          return;
        } else throw new TimedOut();
      }
      const piece = data.subarray(i, Math.min(i + room, data.length));
      await write(piece);
      room -= piece.length;
      i += piece.length;
    }
    await write(bytesOf("\x04"));
    await inbox.until(bytesOf("\x04"), o.replyMs);
  };

  const plainWrite = async (data: Uint8Array) => {
    for (let i = 0; i < data.length; i += RAW_CHUNK) {
      await write(data.subarray(i, i + RAW_CHUNK));
      await sleep(RAW_PAUSE_MS);
    }
    await write(bytesOf("\x04"));
    if (!same(await inbox.take(2, o.replyMs), "OK")) throw new TimedOut();
  };

  /** Runs one command; resolves with what it printed, or throws `board-error` with its traceback. */
  const exec = async (code: string): Promise<string> => {
    const data = utf8.encode(code);
    let sent = false;
    if (paste !== false) {
      await write(bytesOf("\x05A\x01"));
      const head = await inbox.take(2, o.replyMs);
      if (same(head, "R\x01")) {
        const w = await inbox.take(2, o.replyMs);
        const window = w[0] | (w[1] << 8);
        if (!window) throw new TimedOut();
        paste = true;
        await pasteWrite(data, window);
        sent = true;
      } else if (same(head, "R\x00")) {
        paste = false;
      } else {
        await inbox.until(RAW_PROMPT_REST, o.replyMs);
        paste = false;
      }
    }
    if (!sent) await plainWrite(data);
    const out = await inbox.until(bytesOf("\x04"), o.replyMs);
    const err = await inbox.until(bytesOf("\x04"), o.replyMs);
    await inbox.until(bytesOf(">"), o.replyMs);
    const error = decode(err.subarray(0, -1)).trim();
    if (error) throw new UploadError("board-error", stage, error);
    return decode(out.subarray(0, -1));
  };

  const toFriendly = async () => {
    await write(bytesOf("\r\x02"));
    // The friendly prompt's banner isn't shown: the log picks up from the reboot.
    await inbox.until(bytesOf(">>> "), o.friendlyMs).catch((e) => {
      if (!(e instanceof TimedOut)) throw e;
    });
  };

  try {
    let ready = false;
    for (let attempt = 0; attempt < 2 && !ready; attempt++) {
      await write(bytesOf("\r\x03"));
      await sleep(100);
      await write(bytesOf("\x03"));
      await sleep(100);
      inbox.clear();
      await write(bytesOf("\r\x01"));
      try {
        await inbox.until(RAW_PROMPT, o.promptMs / 2);
        ready = true;
      } catch (e) {
        if (!(e instanceof TimedOut)) throw e;
      }
    }
    if (!ready) throw new UploadError("no-answer", "check");
  } catch (e) {
    release();
    throw fail(e);
  }

  // Any failure from here hands the bytes back to the log.
  const guarded =
    <A extends unknown[], R>(f: (...a: A) => Promise<R>) =>
    async (...a: A): Promise<R> => {
      try {
        return await f(...a);
      } catch (e) {
        release();
        throw fail(e);
      }
    };

  return {
    identify: guarded(async () => {
      stage = "check";
      const lines = (await exec(IDENTIFY)).split(/\r?\n/).map((l) => l.trim());
      const [implementation = "", machine = ""] = lines;
      if (implementation !== "micropython") {
        // Leave it at its own prompt.
        await toFriendly().catch(() => {});
        throw new UploadError("not-micropython", "check", implementation);
      }
      return { implementation, machine, kind: boardFromMachine(machine) };
    }),

    putMain: guarded(async (code: string, onProgress: (p: Progress) => void) => {
      stage = "write";
      const data = utf8.encode(code);
      onProgress({ step: "writing", percent: 0 });
      try {
        await exec(OPEN_NEW);
        for (let i = 0; i < data.length; i += FILE_CHUNK) {
          await exec(`w(${bytesLiteral(data.subarray(i, i + FILE_CHUNK))})`);
          onProgress({ step: "writing", percent: Math.round((Math.min(i + FILE_CHUNK, data.length) / data.length) * 100) });
        }
        const size = Number((await exec(CLOSE_NEW)).trim());
        if (size !== data.length) throw new UploadError("board-error", "write", `${NEW_FILE}: ${size} / ${data.length}`);
      } catch (e) {
        // The board said no (a full flash, say): take the part-written file away again.
        if (e instanceof UploadError && e.code === "board-error") await exec(CLEAN_UP).catch(() => {});
        throw e;
      }
      stage = "swap";
      onProgress({ step: "saving" });
      const said = await exec(SWAP);
      const kept = /kept:(.*)/.exec(said)?.[1]?.trim();
      if (kept === undefined) throw new UploadError("stuck", "swap");
      backup = kept || null;
      return { backup };
    }),

    runMain: guarded(async () => {
      stage = "restart";
      await toFriendly();
      release();
      // The reboot's own words and the program's output go to the log.
      await write(bytesOf("\x04"));
    }),

    leave: guarded(async () => {
      await toFriendly();
      release();
    }),
  };
}
