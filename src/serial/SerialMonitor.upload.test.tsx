// Putting the starter program on a Pico from the serial monitor, against a
// made-up board that answers as MicroPython's raw REPL does.

import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WarningsHiddenContext } from "../challenges/hiding";
import type { Design } from "../design/types";
import { EXAMPLES } from "../examples";
import { SERIAL } from "../i18n/serial";
import { UI } from "../i18n/ui";
import { strayEnglish } from "../i18n/testing";
import { starterProgram } from "../program/starterProgram";
import { fakeBoard, type FakeBoardOptions } from "./fakeMicroPython";
import type { ReplOptions } from "./rawRepl";
import SerialMonitor from "./SerialMonitor";
import type { SerialLike } from "./session";

const m = SERIAL.en;
const u = m.upload;
const fast: ReplOptions = { sleep: async () => {}, promptMs: 200, replyMs: 1000, friendlyMs: 200 };

const example = (id: string): Design => EXAMPLES.find((e) => e.id === id)!.build("en");
const boardOf = (d: Design, type: string) => d.parts.find((p) => p.type === type)!.id;
const pico2 = example("pico-weather-station");
const pico2Board = boardOf(pico2, "pi-pico-2");
const picoW = example("picow-matrix-sign");
const picoWBoard = boardOf(picoW, "pi-pico-w");

function setup(options: FakeBoardOptions = {}, design = pico2, boardId = pico2Board, lang: "en" | "zh" = "en") {
  const board = fakeBoard(options);
  const port = board.serialPort();
  const serial: SerialLike = { requestPort: vi.fn(async () => port) };
  const view = render(<SerialMonitor lang={lang} onClose={vi.fn()} serial={serial} design={design} boardId={boardId} replOptions={fast} />);
  return { board, view };
}

const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 0)));
const uploadStatus = () => document.querySelector("[data-upload-status]") as HTMLElement;
const logText = () => screen.getByRole("log", { name: m.output }).textContent ?? "";
const status = () => document.querySelector("[data-serial-status]") as HTMLElement;

async function connectAndPut(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: m.connect }));
  await settle();
  await user.click(screen.getByRole("button", { name: u.put }));
}

beforeEach(() => localStorage.clear());

describe("the starter program button", () => {
  it("is there for a Pico 2 or Pico W design with a starter program, waiting for a connection", () => {
    expect(starterProgram(pico2, pico2Board, "en")).not.toBeNull();
    setup();
    expect(screen.getByRole("button", { name: u.put })).toBeDisabled();
    expect(uploadStatus()).toHaveTextContent(u.hint);
    setup({}, picoW, picoWBoard);
    expect(screen.getAllByRole("button", { name: u.put })).toHaveLength(2);
  });

  it("is absent for other boards, with no design, with nothing a program could use, and while a challenge hides the warnings", () => {
    const uno = EXAMPLES.find((e) => e.board === "arduino-uno-r3")!.build("en");
    setup({}, uno, boardOf(uno, "arduino-uno-r3"));
    render(<SerialMonitor lang="en" onClose={vi.fn()} serial={{ requestPort: vi.fn() }} />);
    const bare: Design = { ...pico2, parts: pico2.parts.filter((p) => p.id === pico2Board), wires: [], cables: [] };
    expect(starterProgram(bare, pico2Board, "en")).toBeNull();
    setup({}, bare, pico2Board);
    render(
      <WarningsHiddenContext.Provider value={true}>
        <SerialMonitor lang="en" onClose={vi.fn()} serial={{ requestPort: vi.fn() }} design={pico2} boardId={pico2Board} />
      </WarningsHiddenContext.Provider>,
    );
    expect(screen.queryByRole("button", { name: u.put })).toBeNull();
  });
});

describe("putting the starter program on the board", () => {
  it("writes it as main.py, keeps the old one, restarts the board and shows the program's output", async () => {
    const user = userEvent.setup();
    const { board } = setup({ files: { "main.py": "print('mine')\n" } });
    await connectAndPut(user);
    await waitFor(() => expect(uploadStatus()).toHaveTextContent(u.done("main-before-vizio.py")));
    expect(board.file("main.py")).toBe(starterProgram(pico2, pico2Board, "en")!.code);
    expect(board.file("main-before-vizio.py")).toBe("print('mine')\n");
    expect(board.events.slice(-2)).toEqual(["soft reboot", "main.py runs"]);
    await waitFor(() => expect(logText()).toContain("hello from main.py"));
    // The raw REPL's own talk is not in the log.
    expect(logText()).not.toContain("raw REPL");
    expect(logText()).not.toContain("kept:");
    // The input is back, and Ctrl-C reaches the board.
    expect(screen.getByLabelText(m.input)).toBeEnabled();
    const before = board.writes.length;
    await user.click(screen.getByRole("button", { name: u.stop }));
    expect(board.writes.slice(before)).toEqual([{ size: 1, mode: "friendly" }]);
  });

  it("says when there was no main.py before", async () => {
    const user = userEvent.setup();
    setup();
    await connectAndPut(user);
    await waitFor(() => expect(uploadStatus()).toHaveTextContent(u.done(null)));
  });

  it("asks first when the board says it is another board, and writes only on yes", async () => {
    const user = userEvent.setup();
    const { board } = setup({ machine: "Raspberry Pi Pico W with RP2040" });
    await connectAndPut(user);
    await waitFor(() => expect(uploadStatus()).toHaveTextContent(u.otherBoard("Raspberry Pi Pico W with RP2040", "Raspberry Pi Pico 2")));
    expect(board.files.size).toBe(0);
    expect(screen.getByLabelText(m.input)).toBeDisabled();
    await user.click(screen.getByRole("button", { name: u.writeAnyway }));
    await waitFor(() => expect(uploadStatus()).toHaveTextContent(u.done(null)));
    expect(board.file("main.py")).toBeDefined();
  });

  it("writes nothing when the maker cancels", async () => {
    const user = userEvent.setup();
    const { board } = setup({ machine: "Raspberry Pi Pico with RP2040" });
    await connectAndPut(user);
    await waitFor(() => expect(screen.getByRole("button", { name: u.cancel })).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: u.cancel }));
    await waitFor(() => expect(uploadStatus()).toHaveTextContent(u.cancelled));
    expect(board.files.size).toBe(0);
    expect(screen.getByRole("button", { name: u.put })).toBeEnabled();
  });

  it("says plainly when no MicroPython answers, with how to install it and MicroPython's page for the board", async () => {
    const user = userEvent.setup();
    setup({ kind: "silent" });
    await connectAndPut(user);
    await waitFor(() => expect(uploadStatus()).toHaveTextContent(u.noAnswer));
    for (const step of u.install("Raspberry Pi Pico 2")) expect(uploadStatus()).toHaveTextContent(step);
    const link = screen.getByRole("link", { name: u.download("Raspberry Pi Pico 2") });
    expect(link).toHaveAttribute("href", "https://micropython.org/download/RPI_PICO2/");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("links the Pico W's own download page", async () => {
    const user = userEvent.setup();
    setup({ kind: "echo" }, picoW, picoWBoard);
    await connectAndPut(user);
    await waitFor(() => expect(screen.getByRole("link", { name: u.download("Raspberry Pi Pico W") })).toHaveAttribute("href", "https://micropython.org/download/RPI_PICO_W/"));
  });

  it("shows the board's traceback as text", async () => {
    const user = userEvent.setup();
    const { board } = setup({ files: { "main.py": "mine" }, failOn: /^f = open/ });
    await connectAndPut(user);
    await waitFor(() => expect(uploadStatus()).toHaveTextContent(u.boardError));
    expect(uploadStatus().querySelector("pre")).toHaveTextContent("OSError: [Errno 28] ENOSPC");
    expect(uploadStatus()).toHaveTextContent(u.untouched);
    expect(board.file("main.py")).toBe("mine");
  });

  it("reports a cable pulled mid-write once, with what state the board is in", async () => {
    const user = userEvent.setup();
    const { board } = setup({ files: { "main.py": "mine" }, pullOnCommand: 3 });
    await connectAndPut(user);
    await waitFor(() => expect(uploadStatus()).toHaveTextContent(`${u.lost} ${u.state.write}`));
    await settle();
    expect(status()).not.toHaveTextContent(m.lost);
    expect(board.file("main.py")).toBe("mine");
    expect(screen.getByRole("button", { name: m.connect })).toBeEnabled();
  });

  it("speaks Chinese throughout, with no English left in it", async () => {
    const user = userEvent.setup();
    const allowed = ["USB", "Serial", "begin", "Arduino", "IDE", "Chrome", "Edge", "MicroPython", "Pico", "main.py", "BOOTSEL", "uf2", "Ctrl-C", "vizio-new-main.py", "main-before-vizio.py", "Python"];
    setup({ kind: "silent" }, pico2, pico2Board, "zh");
    const z = SERIAL.zh.upload;
    await user.click(screen.getByRole("button", { name: SERIAL.zh.connect }));
    await settle();
    expect(strayEnglish(document.body.textContent ?? "", allowed)).toEqual([]);
    await user.click(screen.getByRole("button", { name: z.put }));
    await waitFor(() => expect(uploadStatus()).toHaveTextContent(z.noAnswer));
    expect(strayEnglish(uploadStatus().textContent ?? "", allowed)).toEqual([]);
    // Every message, whatever the board says.
    const all = [
      z.put, z.hint, z.stop, z.checking, z.writing(40), z.saving, z.restarting, z.done(null), z.done("main-before-vizio.py"), z.otherBoard("", "Raspberry Pi Pico 2"), z.noName,
      z.writeAnyway, z.cancel, z.cancelled, z.noAnswer, ...z.install("Raspberry Pi Pico 2"), z.download("Raspberry Pi Pico 2"), z.notMicroPython(""), z.boardError, z.lost, z.stuck,
      z.untouched, ...Object.values(z.state), z.saved(null), z.saved("main-before-vizio.py"),
    ];
    expect(strayEnglish(all.join("\n"), allowed)).toEqual([]);
    // The pin setup dialog's way here.
    expect(strayEnglish(`${UI.zh.pinSetupDialog.toBoard} ${UI.zh.pinSetupDialog.toBoardHint}`, allowed)).toEqual([]);
  });
});
