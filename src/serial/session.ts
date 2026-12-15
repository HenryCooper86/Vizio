// One connection to a real board over the browser's Web Serial API: open the
// port, read what the board says as text, write what the maker types, close.
// For a while the bytes can go elsewhere instead (`divert`), unchanged, so the
// raw REPL that writes a program onto a Pico sees its control characters,
// which the log would drop.
// The port is taken as an interface, so the reading and closing are tested
// with a made-up port. Nothing here touches the design or the simulator, and
// nothing leaves the browser: the bytes go between this page and the USB port
// the maker chose in the browser's own dialog.

/** The part of a Web Serial port this uses (the API is not in TypeScript's DOM types). */
export interface PortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readonly readable: ReadableStream<Uint8Array> | null;
  readonly writable: WritableStream<Uint8Array> | null;
}

/** The part of `navigator.serial` this uses. */
export interface SerialLike {
  requestPort(): Promise<PortLike>;
}

/** The browser's Web Serial entry point, or null where there is none (Firefox, Safari, most phones). */
export function browserSerial(): SerialLike | null {
  const nav = typeof navigator === "undefined" ? undefined : (navigator as Navigator & { serial?: SerialLike });
  return nav?.serial ?? null;
}

export const BAUD_RATES = [9600, 19200, 38400, 57600, 74880, 115200, 230400, 250000, 500000, 1000000] as const;
/** What the editor's own sketches open Serial at (src/sim/arduinoSketch.ts). */
export const DEFAULT_BAUD = 115200;

export const LINE_ENDINGS = { none: "", lf: "\n", cr: "\r", crlf: "\r\n" } as const;
export type LineEnding = keyof typeof LINE_ENDINGS;

/**
 * Where the board's bytes go while something other than the log talks to it
 * (the raw REPL that puts a program on a Pico, src/serial/rawRepl.ts).
 */
export type ByteTap = {
  /** Bytes from the board, unchanged. */
  bytes(bytes: Uint8Array): void;
  /** The connection ended (a pulled cable, or `close()`); nothing more will come. */
  end(): void;
};

export type Session = {
  /** Sends text to the board. */
  write(text: string): Promise<void>;
  /** Sends bytes to the board as they are (control characters included). */
  writeBytes(bytes: Uint8Array): Promise<void>;
  /**
   * Hands the board's bytes to `tap` instead of `onText` until the returned
   * function is called. If the session has already ended, `tap.end()` is
   * called at once.
   */
  divert(tap: ByteTap): () => void;
  /** Stops reading and closes the port. Safe to call twice. */
  close(): Promise<void>;
};

type Handlers = {
  /** Text from the board, as it arrives. */
  onText(text: string): void;
  /** The connection ended on its own: the cable was pulled, or the port failed. Not called after `close()`. */
  onLost(): void;
};

/** Opens `port` at `baud` and starts reading. Rejects if the port cannot be opened (often: another program has it). */
export async function openSession(port: PortLike, baud: number, handlers: Handlers): Promise<Session> {
  await port.open({ baudRate: baud });
  const readable = port.readable;
  const writable = port.writable;
  if (!readable || !writable) {
    await port.close().catch(() => {});
    throw new Error("the port has no streams");
  }
  const reader = readable.getReader();
  const writer = writable.getWriter();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let closed = false;
  let tap = null as ByteTap | null;
  // The tap hears that the connection ended before anyone else does, once.
  const endTap = () => {
    const t = tap;
    tap = null;
    t?.end();
  };

  const reading = (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value?.length && tap) {
          if (!closed) tap.bytes(value);
        } else if (value?.length) {
          const text = decoder.decode(value, { stream: true });
          if (text && !closed) handlers.onText(text);
        }
      }
    } catch {
      /* the port failed or the cable was pulled: handled below */
    }
    if (!closed) {
      closed = true;
      endTap();
      await release();
      handlers.onLost();
    }
  })();

  async function release(): Promise<void> {
    try {
      reader.releaseLock();
    } catch {
      /* already released */
    }
    try {
      writer.releaseLock();
    } catch {
      /* already released */
    }
    await port.close().catch(() => {});
  }

  return {
    async write(text) {
      if (closed) throw new Error("the port is closed");
      await writer.write(encoder.encode(text));
    },
    async writeBytes(bytes) {
      if (closed) throw new Error("the port is closed");
      await writer.write(bytes);
    },
    divert(next) {
      if (closed) {
        next.end();
        return () => {};
      }
      // A character half-read before the tap took over is shown, not lost.
      const rest = decoder.decode();
      if (rest) handlers.onText(rest);
      tap = next;
      return () => {
        if (tap === next) tap = null;
      };
    },
    async close() {
      if (closed) return;
      closed = true;
      endTap();
      await reader.cancel().catch(() => {});
      await reading;
      await release();
    },
  };
}
