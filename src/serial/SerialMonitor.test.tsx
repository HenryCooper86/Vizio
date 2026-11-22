// The real board's serial monitor, driven with a made-up port.

import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SERIAL } from "../i18n/serial";
import { strayEnglish } from "../i18n/testing";
import SerialMonitor, { SERIAL_KEY } from "./SerialMonitor";
import type { PortLike, SerialLike } from "./session";

function fakeSerial() {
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
  const serial: SerialLike = { requestPort: vi.fn(async () => port) };
  const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 0)));
  return {
    serial,
    port,
    written,
    calls,
    settle,
    say: async (text: string) => {
      push(new TextEncoder().encode(text));
      await settle();
    },
    pull: async () => {
      fail(new Error("device lost"));
      await settle();
      await settle();
    },
  };
}

const m = SERIAL.en;
const status = () => document.querySelector("[data-serial-status]") as HTMLElement;

beforeEach(() => localStorage.clear());

describe("the real board's serial monitor", () => {
  it("says what it is before anything is connected, and that the diagram stays on the simulation", () => {
    render(<SerialMonitor lang="en" onClose={vi.fn()} serial={fakeSerial().serial} />);
    expect(screen.getByRole("group", { name: m.title })).toBeInTheDocument();
    expect(status()).toHaveTextContent(m.intro);
    expect(screen.getByRole("button", { name: m.send })).toBeDisabled();
  });

  it("connects at the chosen speed, shows what the board says, and sends a line with its ending", async () => {
    const user = userEvent.setup();
    const f = fakeSerial();
    render(<SerialMonitor lang="en" onClose={vi.fn()} serial={f.serial} />);
    await user.selectOptions(screen.getByLabelText(m.baud), "9600");
    await user.click(screen.getByRole("button", { name: m.connect }));
    await f.settle();
    expect(f.calls).toEqual(["open 9600"]);
    expect(status()).toHaveTextContent(m.connected(9600));
    const log = screen.getByRole("log", { name: m.output });
    expect(log).toHaveTextContent(m.waiting);

    await f.say("distance: 42 cm\r\ndist");
    expect([...log.querySelectorAll(".console-line")].map((el) => el.textContent)).toEqual(["distance: 42 cm", "dist"]);

    await user.type(screen.getByLabelText(m.input), "led on{Enter}");
    expect(f.written).toEqual(["led on\n"]);
    expect(screen.getByLabelText(m.input)).toHaveValue("");

    await user.selectOptions(screen.getByLabelText(m.ending), "crlf");
    await user.type(screen.getByLabelText(m.input), "AT{Enter}");
    expect(f.written[1]).toBe("AT\r\n");
  });

  it("shows what the board sends as text, never as markup", async () => {
    const user = userEvent.setup();
    const f = fakeSerial();
    render(<SerialMonitor lang="en" onClose={vi.fn()} serial={f.serial} />);
    await user.click(screen.getByRole("button", { name: m.connect }));
    await f.settle();
    await f.say('<img src=x onerror="alert(1)">\n');
    const log = screen.getByRole("log", { name: m.output });
    expect(log.querySelector("img")).toBeNull();
    expect(log).toHaveTextContent('<img src=x onerror="alert(1)">');
  });

  it("lets go of the port on Disconnect, and when the monitor is left", async () => {
    const user = userEvent.setup();
    const f = fakeSerial();
    const view = render(<SerialMonitor lang="en" onClose={vi.fn()} serial={f.serial} />);
    await user.click(screen.getByRole("button", { name: m.connect }));
    await f.settle();
    await user.click(screen.getByRole("button", { name: m.disconnect }));
    await f.settle();
    expect(f.calls).toEqual(["open 115200", "close"]);
    expect(screen.getByRole("button", { name: m.connect })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: m.connect }));
    await f.settle();
    view.unmount();
    await new Promise((done) => setTimeout(done, 0));
    expect(f.calls).toEqual(["open 115200", "close", "open 115200", "close"]);
  });

  it("says so when no board was chosen, when the port won't open, and when the board goes away", async () => {
    const user = userEvent.setup();
    const f = fakeSerial();
    render(<SerialMonitor lang="en" onClose={vi.fn()} serial={f.serial} />);

    vi.mocked(f.serial.requestPort).mockRejectedValueOnce(new Error("No port selected by the user."));
    await user.click(screen.getByRole("button", { name: m.connect }));
    await f.settle();
    expect(status()).toHaveTextContent(m.cancelled);

    const open = f.port.open;
    f.port.open = async () => {
      throw new Error("Failed to open serial port.");
    };
    await user.click(screen.getByRole("button", { name: m.connect }));
    await f.settle();
    expect(status()).toHaveTextContent(m.failed);
    expect(status()).not.toHaveTextContent("Failed to open serial port");

    f.port.open = open;
    await user.click(screen.getByRole("button", { name: m.connect }));
    await f.settle();
    await f.pull();
    expect(status()).toHaveTextContent(m.lost);
    expect(screen.getByRole("button", { name: m.connect })).toBeEnabled();
  });

  it("remembers the speed and line ending on this device, and ignores a damaged record", async () => {
    const user = userEvent.setup();
    const first = render(<SerialMonitor lang="en" onClose={vi.fn()} serial={fakeSerial().serial} />);
    await user.selectOptions(screen.getByLabelText(m.baud), "57600");
    await user.selectOptions(screen.getByLabelText(m.ending), "none");
    first.unmount();
    const second = render(<SerialMonitor lang="en" onClose={vi.fn()} serial={fakeSerial().serial} />);
    expect(screen.getByLabelText(m.baud)).toHaveValue("57600");
    expect(screen.getByLabelText(m.ending)).toHaveValue("none");
    second.unmount();
    localStorage.setItem(SERIAL_KEY, '{"baud":123,"ending":"__proto__"');
    render(<SerialMonitor lang="en" onClose={vi.fn()} serial={fakeSerial().serial} />);
    expect(screen.getByLabelText(m.baud)).toHaveValue("115200");
    expect(screen.getByLabelText(m.ending)).toHaveValue("lf");
  });

  it("explains itself in a browser without Web Serial, and goes back", async () => {
    const onClose = vi.fn();
    render(<SerialMonitor lang="en" onClose={onClose} serial={null} />);
    expect(screen.getByRole("status")).toHaveTextContent(m.unsupported);
    expect(screen.queryByRole("button", { name: m.connect })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: m.back }));
    expect(onClose).toHaveBeenCalled();
  });

  it("speaks Chinese, with no English left in it", () => {
    const view = render(<SerialMonitor lang="zh" onClose={vi.fn()} serial={fakeSerial().serial} />);
    expect(screen.getByRole("group", { name: SERIAL.zh.title })).toBeInTheDocument();
    expect(strayEnglish(view.container.textContent ?? "", ["USB", "Serial", "begin", "Arduino", "IDE", "Chrome", "Edge"])).toEqual([]);
  });
});
