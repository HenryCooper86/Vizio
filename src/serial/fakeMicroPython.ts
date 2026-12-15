// A made-up Pico running MicroPython, for tests: the friendly REPL, the raw
// REPL and raw-paste mode as MicroPython's pyexec.c answers them, a small
// filesystem, and just enough of a Python to run the commands rawRepl.ts
// sends (each is matched by its text; anything else is a NameError).
// Test-only: nothing in the app imports it.

import type { PortLike } from "./session";
import type { ReplPort } from "./rawRepl";

export type FakeBoardOptions = {
  /** "micropython" answers; "silent" never says anything; "echo" sends back what it gets (an Arduino sketch that echoes, say). */
  kind?: "micropython" | "silent" | "echo";
  implementation?: string;
  machine?: string;
  /** Files on the board at the start. */
  files?: Record<string, string>;
  /** "yes": raw-paste; "no": answers R\x00; "old": a build that doesn't know Ctrl-E (it re-enters the raw REPL). */
  rawPaste?: "yes" | "no" | "old";
  /** The raw-paste window, in bytes. */
  window?: number;
  /** A command matching this raises an OSError instead of running. */
  failOn?: RegExp;
  /** The connection ends when the board receives the nth command (1 is the first), before it answers. */
  pullOnCommand?: number;
  /** Bytes the board needs to answer the raw REPL: it only answers once a Ctrl-A has come this many times. */
  slowStart?: number;
};

const latin1 = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const BANNER = (machine: string) => `MicroPython v1.24.1 on 2024-11-29; ${machine}\r\nType "help()" for more information.\r\n>>> `;

export function fakeBoard(options: FakeBoardOptions = {}) {
  const o = { kind: "micropython", implementation: "micropython", machine: "Raspberry Pi Pico2 with RP2350", rawPaste: "yes", window: 32, ...options } as Required<Omit<FakeBoardOptions, "failOn" | "pullOnCommand" | "slowStart" | "files">> & FakeBoardOptions;
  const files = new Map<string, Uint8Array>(Object.entries(options.files ?? {}).map(([k, v]) => [k, new TextEncoder().encode(v)]));
  let mode: "friendly" | "raw" | "pasteHead" | "paste" = "friendly";
  let head = "";
  let buf: number[] = [];
  let pasteCount = 0;
  let room = 0;
  let commands = 0;
  let ctrlA = 0;
  let open: { name: string; data: number[] } | null = null;
  let pulled = false;
  const events: string[] = [];
  /** Each write the host made, with the mode the board was in when it came. */
  const writes: { size: number; mode: string }[] = [];
  /** Set when the host sent more than the raw-paste window allowed. */
  const overflows: number[] = [];
  let out: (bytes: Uint8Array) => void = () => {};
  let pull: () => void = () => {};
  const say = (s: string) => out(latin1(s));

  const python = (code: string) => {
    commands++;
    events.push(`command ${commands}`);
    if (options.pullOnCommand === commands) {
      pulled = true;
      pull();
      return;
    }
    const reply = (stdout: string, stderr = "") => say(`${stdout}\x04${stderr}\x04>`);
    if (options.failOn?.test(code)) return reply("", "Traceback (most recent call last):\r\n  File \"<stdin>\", line 1, in <module>\r\nOSError: [Errno 28] ENOSPC\r\n");
    if (code.includes("print(sys.implementation.name)")) return reply(`${o.implementation}\r\n${o.machine}\r\n`);
    const opened = /^f = open\('\/([^']+)', 'wb'\)/.exec(code);
    if (opened) {
      open = { name: opened[1], data: [] };
      return reply("");
    }
    const chunk = /^w\(b'(.*)'\)$/s.exec(code);
    if (chunk && open) {
      const text = chunk[1];
      for (let i = 0; i < text.length; i++) {
        if (text[i] === "\\" && text[i + 1] === "x") {
          open.data.push(parseInt(text.slice(i + 2, i + 4), 16));
          i += 3;
        } else open.data.push(text.charCodeAt(i));
      }
      return reply("");
    }
    if (code.startsWith("f.close()") && open) {
      files.set(open.name, Uint8Array.from(open.data));
      const size = open.data.length;
      open = null;
      return reply(`${size}\r\n`);
    }
    if (code.startsWith("try:\n    f.close()")) {
      if (open) files.set(open.name, Uint8Array.from(open.data));
      open = null;
      files.delete("vizio-new-main.py");
      return reply("");
    }
    if (code.startsWith("def _vizio():")) {
      let kept = "";
      if (files.has("main.py")) {
        kept = "main-before-vizio.py";
        for (let n = 2; files.has(kept); n++) kept = `main-before-vizio-${n}.py`;
        files.set(kept, files.get("main.py")!);
      }
      files.set("main.py", files.get("vizio-new-main.py")!);
      files.delete("vizio-new-main.py");
      events.push(`kept ${kept || "nothing"}`);
      return reply(`kept:${kept}\r\n`);
    }
    reply("", "Traceback (most recent call last):\r\nNameError: name isn't defined\r\n");
  };

  const receive = (bytes: Uint8Array) => {
    writes.push({ size: bytes.length, mode });
    if (pulled) return;
    if (o.kind === "silent") return;
    if (o.kind === "echo") return out(bytes.slice());
    for (const b of bytes) {
      if (pulled) return;
      const c = String.fromCharCode(b);
      switch (mode) {
        case "friendly":
          if (c === "\x01") {
            if (++ctrlA <= (options.slowStart ?? 0)) break;
            mode = "raw";
            buf = [];
            say("\r\nraw REPL; CTRL-B to exit\r\n>");
          } else if (c === "\x03") say("\r\n>>> ");
          else if (c === "\x04") {
            events.push("soft reboot");
            say("MPY: soft reboot\r\n");
            const main = files.get("main.py");
            if (main) {
              events.push("main.py runs");
              say("hello from main.py\r\n");
            } else say(BANNER(o.machine));
          }
          break;
        case "raw":
          if (c === "\x02") {
            mode = "friendly";
            say(`\r\n${BANNER(o.machine)}`);
          } else if (c === "\x01") {
            buf = [];
            say("raw REPL; CTRL-B to exit\r\n>");
          } else if (c === "\x03") buf = [];
          else if (c === "\x04") {
            if (!buf.length) break;
            say("OK");
            const code = new TextDecoder().decode(Uint8Array.from(buf));
            buf = [];
            python(code);
          } else if (c === "\x05" && o.rawPaste !== "old") {
            mode = "pasteHead";
            head = "";
          } else buf.push(b);
          break;
        case "pasteHead":
          head += c;
          if (head.length < 2) break;
          if (head !== "A\x01") throw new Error("bad raw-paste request");
          if (o.rawPaste === "no") {
            mode = "raw";
            say("R\x00");
          } else {
            mode = "paste";
            buf = [];
            pasteCount = 0;
            room = o.window;
            say(`R\x01${String.fromCharCode(o.window & 0xff, o.window >> 8)}`);
          }
          break;
        case "paste":
          if (c === "\x04") {
            mode = "raw";
            say("\x04");
            const code = new TextDecoder().decode(Uint8Array.from(buf));
            buf = [];
            python(code);
            break;
          }
          if (room <= 0) overflows.push(pasteCount);
          room--;
          buf.push(b);
          pasteCount++;
          // The board has taken a whole window in: room for another.
          if (pasteCount % o.window === 0) {
            room += o.window;
            say("\x01");
          }
          break;
      }
    }
  };

  /** The board as rawRepl.ts's port, with no session around it. */
  const replPort = (): ReplPort & { tapped: () => boolean } => {
    let tap: { bytes(b: Uint8Array): void; end(): void } | null = null;
    let ended = false;
    const heard: Uint8Array[] = [];
    out = (bytes) => {
      // Delivered later, as a real port's reads are.
      queueMicrotask(() => (tap ? tap.bytes(bytes) : heard.push(bytes)));
    };
    pull = () => {
      ended = true;
      queueMicrotask(() => tap?.end());
    };
    return {
      async writeBytes(bytes) {
        if (ended) throw new Error("the port is closed");
        receive(bytes);
      },
      divert(next) {
        if (ended) {
          next.end();
          return () => {};
        }
        tap = next;
        return () => {
          if (tap === next) tap = null;
        };
      },
      tapped: () => tap !== null,
    };
  };

  /** The board as a Web Serial port, for the monitor. */
  const serialPort = (): PortLike & { readable: ReadableStream<Uint8Array> | null; writable: WritableStream<Uint8Array> | null } => {
    const port = {
      readable: null as ReadableStream<Uint8Array> | null,
      writable: null as WritableStream<Uint8Array> | null,
      async open() {
        pulled = false;
        port.readable = new ReadableStream<Uint8Array>({
          start(controller) {
            out = (bytes) => controller.enqueue(bytes);
            pull = () => controller.error(new Error("device lost"));
          },
        });
        port.writable = new WritableStream<Uint8Array>({
          write: (chunk) => {
            if (pulled) throw new Error("device lost");
            receive(chunk);
          },
        });
      },
      async close() {},
    };
    return port;
  };

  return {
    files,
    events,
    writes,
    overflows,
    replPort,
    serialPort,
    /** What main.py on the board says now, as text. */
    file: (name: string) => (files.has(name) ? new TextDecoder().decode(files.get(name)) : undefined),
    /** Pulls the cable now. */
    pullNow: () => {
      pulled = true;
      pull();
    },
  };
}
