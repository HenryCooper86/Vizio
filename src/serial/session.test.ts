// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { LINE_ENDINGS, openSession, type PortLike } from "./session";

/** A made-up port: what the test pushes is what the board says; what the session writes is collected. */
function fakePort() {
  let push!: (bytes: Uint8Array) => void;
  let fail!: (error: Error) => void;
  const written: string[] = [];
  const calls: string[] = [];
  const decoder = new TextDecoder();
  const port: PortLike & { readable: ReadableStream<Uint8Array> | null; writable: WritableStream<Uint8Array> | null } = {
    readable: null,
    writable: null,
    async open(options) {
      calls.push(`open ${options.baudRate}`);
      port.readable = new ReadableStream<Uint8Array>({
        start(controller) {
          push = (bytes) => controller.enqueue(bytes);
          fail = (error) => controller.error(error);
        },
      });
      port.writable = new WritableStream<Uint8Array>({ write: (chunk) => void written.push(decoder.decode(chunk)) });
    },
    async close() {
      calls.push("close");
    },
  };
  return { port, written, calls, say: (text: string) => push(new TextEncoder().encode(text)), sayBytes: (b: number[]) => push(new Uint8Array(b)), pull: () => fail(new Error("device lost")) };
}

const tick = () => new Promise((done) => setTimeout(done, 0));

describe("a serial session", () => {
  it("opens the port at the chosen speed and hands on what the board says", async () => {
    const f = fakePort();
    const onText = vi.fn();
    const session = await openSession(f.port, 9600, { onText, onLost: vi.fn() });
    expect(f.calls).toEqual(["open 9600"]);
    f.say("distance: 42 cm\n");
    await tick();
    expect(onText).toHaveBeenCalledWith("distance: 42 cm\n");
    await session.close();
  });

  it("joins a character whose bytes arrive in two reads", async () => {
    const f = fakePort();
    const heard: string[] = [];
    const session = await openSession(f.port, 115200, { onText: (t) => heard.push(t), onLost: vi.fn() });
    const bytes = [...new TextEncoder().encode("温度")];
    f.sayBytes(bytes.slice(0, 4));
    f.sayBytes(bytes.slice(4));
    await tick();
    expect(heard.join("")).toBe("温度");
    await session.close();
  });

  it("writes what the maker sends, with the line ending they chose", async () => {
    const f = fakePort();
    const session = await openSession(f.port, 115200, { onText: vi.fn(), onLost: vi.fn() });
    await session.write(`servo 1 2048${LINE_ENDINGS.lf}`);
    await session.write(`AT${LINE_ENDINGS.crlf}`);
    expect(f.written).toEqual(["servo 1 2048\n", "AT\r\n"]);
    await session.close();
  });

  it("closes the port once, says nothing more, and does not report its own close as a lost board", async () => {
    const f = fakePort();
    const onText = vi.fn();
    const onLost = vi.fn();
    const session = await openSession(f.port, 115200, { onText, onLost });
    await session.close();
    await session.close();
    expect(f.calls).toEqual(["open 115200", "close"]);
    expect(onLost).not.toHaveBeenCalled();
    await expect(session.write("x")).rejects.toThrow();
  });

  it("reports a pulled cable once and closes the port", async () => {
    const f = fakePort();
    const onLost = vi.fn();
    await openSession(f.port, 115200, { onText: vi.fn(), onLost });
    f.pull();
    await tick();
    await tick();
    expect(onLost).toHaveBeenCalledTimes(1);
    expect(f.calls).toEqual(["open 115200", "close"]);
  });

  it("hands raw bytes to a tap while it is set, then goes back to text", async () => {
    const f = fakePort();
    const heard: string[] = [];
    const tapped: number[][] = [];
    const ended = vi.fn();
    const session = await openSession(f.port, 115200, { onText: (t) => heard.push(t), onLost: vi.fn() });
    f.say("before\n");
    await tick();
    const stop = session.divert({ bytes: (b) => tapped.push([...b]), end: ended });
    f.sayBytes([0x04, 0x3e, 0x01]);
    await tick();
    await session.writeBytes(new Uint8Array([0x0d, 0x01]));
    stop();
    f.say("after\n");
    await tick();
    expect(heard).toEqual(["before\n", "after\n"]);
    expect(tapped).toEqual([[0x04, 0x3e, 0x01]]);
    expect(f.written.at(-1)).toBe("\r\x01");
    await session.close();
    // The tap was taken off before the close: it hears nothing of it.
    expect(ended).not.toHaveBeenCalled();
  });

  it("tells a tap once that the cable was pulled, or that the session was closed", async () => {
    const f = fakePort();
    const onLost = vi.fn();
    const session = await openSession(f.port, 115200, { onText: vi.fn(), onLost });
    const end = vi.fn();
    session.divert({ bytes: vi.fn(), end });
    f.pull();
    await tick();
    await tick();
    expect(end).toHaveBeenCalledTimes(1);
    expect(onLost).toHaveBeenCalledTimes(1);
    const late = vi.fn();
    session.divert({ bytes: vi.fn(), end: late });
    expect(late).toHaveBeenCalledTimes(1);
    await expect(session.writeBytes(new Uint8Array([3]))).rejects.toThrow();

    const g = fakePort();
    const other = await openSession(g.port, 115200, { onText: vi.fn(), onLost: vi.fn() });
    const closedEnd = vi.fn();
    other.divert({ bytes: vi.fn(), end: closedEnd });
    await other.close();
    expect(closedEnd).toHaveBeenCalledTimes(1);
  });

  it("rejects when the port cannot be opened, as when another program has it", async () => {
    const f = fakePort();
    f.port.open = async () => {
      throw new Error("Failed to open serial port.");
    };
    await expect(openSession(f.port, 115200, { onText: vi.fn(), onLost: vi.fn() })).rejects.toThrow("Failed to open");
  });
});
