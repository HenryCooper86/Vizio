// @vitest-environment node
import { describe, expect, it } from "vitest";
import { fakeBoard, type FakeBoardOptions } from "./fakeMicroPython";
import { FILE_CHUNK, MICROPYTHON_DOWNLOAD, RAW_CHUNK, UploadError, boardFromMachine, bytesLiteral, isPicoBoard, openRawRepl, type Progress, type ReplOptions } from "./rawRepl";

const fast: ReplOptions = { sleep: async () => {}, promptMs: 200, replyMs: 500, friendlyMs: 200 };

/** A program long enough to take several commands, with Chinese text and every awkward character. */
const PROGRAM = `# 起动程序 \\ ' "\nfrom machine import Pin\n` + Array.from({ length: 40 }, (_, i) => `print("line ${i}")  # \t${"x".repeat(i)}`).join("\n") + "\n";

async function put(options: FakeBoardOptions = {}, code = PROGRAM) {
  const board = fakeBoard(options);
  const port = board.replPort();
  const progress: Progress[] = [];
  const repl = await openRawRepl(port, fast);
  const who = await repl.identify();
  const result = await repl.putMain(code, (p) => progress.push(p));
  await repl.runMain();
  await new Promise((done) => setTimeout(done, 0));
  return { board, port, who, result, progress };
}

async function failure(p: Promise<unknown>): Promise<UploadError> {
  try {
    await p;
  } catch (e) {
    if (e instanceof UploadError) return e;
    throw e;
  }
  throw new Error("it did not fail");
}

describe("which board a MicroPython build says it is", () => {
  it("reads rp2's machine names, with or without the space", () => {
    expect(boardFromMachine("Raspberry Pi Pico2 with RP2350")).toBe("pi-pico-2");
    expect(boardFromMachine("Raspberry Pi Pico 2 with RP2350")).toBe("pi-pico-2");
    expect(boardFromMachine("Raspberry Pi Pico W with RP2040")).toBe("pi-pico-w");
    expect(boardFromMachine("Raspberry Pi Pico 2 W with RP2350")).toBe("pico-2-w");
    expect(boardFromMachine("Raspberry Pi Pico with RP2040")).toBe("pico");
    expect(boardFromMachine("ESP32C3 module with ESP32C3")).toBeNull();
    expect(boardFromMachine("")).toBeNull();
  });

  it("offers only the two Picos, each with MicroPython's own download page", () => {
    expect(isPicoBoard("pi-pico-2") && isPicoBoard("pi-pico-w")).toBe(true);
    expect(isPicoBoard("arduino-uno-r3")).toBe(false);
    expect(MICROPYTHON_DOWNLOAD).toEqual({ "pi-pico-2": "https://micropython.org/download/RPI_PICO2/", "pi-pico-w": "https://micropython.org/download/RPI_PICO_W/" });
  });

  it("writes bytes as a plain-ASCII Python literal", () => {
    expect(bytesLiteral(new TextEncoder().encode("a'\\\n温"))).toBe("b'a\\x27\\x5c\\x0a\\xe6\\xb8\\xa9'");
  });
});

describe("putting a program on a Pico", () => {
  it("writes main.py on a board that has none, then soft-reboots in the friendly REPL so it runs", async () => {
    const { board, who, result, progress } = await put();
    expect(who).toEqual({ implementation: "micropython", machine: "Raspberry Pi Pico2 with RP2350", kind: "pi-pico-2" });
    expect(board.file("main.py")).toBe(PROGRAM);
    expect(result.backup).toBeNull();
    expect(board.file("vizio-new-main.py")).toBeUndefined();
    expect(board.events.slice(-3)).toEqual(["kept nothing", "soft reboot", "main.py runs"]);
    // The progress goes up to 100 and then says the old file is being kept.
    const percents = progress.flatMap((p) => (p.step === "writing" ? [p.percent] : []));
    expect(percents[0]).toBe(0);
    expect(percents.at(-1)).toBe(100);
    expect([...percents].sort((a, b) => a - b)).toEqual(percents);
    expect(progress.at(-1)).toEqual({ step: "saving" });
  });

  it("keeps the maker's main.py as main-before-vizio.py, or the next free name", async () => {
    const first = await put({ files: { "main.py": "mine" } });
    expect(first.result.backup).toBe("main-before-vizio.py");
    expect(first.board.file("main-before-vizio.py")).toBe("mine");
    expect(first.board.file("main.py")).toBe(PROGRAM);

    const taken = await put({ files: { "main.py": "mine", "main-before-vizio.py": "older", "main-before-vizio-2.py": "oldest" } });
    expect(taken.result.backup).toBe("main-before-vizio-3.py");
    expect(taken.board.file("main-before-vizio-3.py")).toBe("mine");
    expect(taken.board.file("main-before-vizio.py")).toBe("older");
    expect(taken.board.file("main-before-vizio-2.py")).toBe("oldest");
  });

  it("writes one 256-byte piece of the file per command, never past the raw-paste window", async () => {
    const { board } = await put({ window: 32 });
    const bytes = new TextEncoder().encode(PROGRAM).length;
    // identify, open, the pieces, close, swap
    expect(board.events.filter((e) => e.startsWith("command")).length).toBe(1 + 1 + Math.ceil(bytes / FILE_CHUNK) + 1 + 1);
    expect(board.overflows).toEqual([]);
    const pasted = board.writes.filter((w) => w.mode === "paste");
    expect(pasted.length).toBeGreaterThan(10);
    expect(pasted.every((w) => w.size <= 32)).toBe(true);
  });

  it("falls back to the plain raw REPL, 256 bytes at a time, on a board without raw-paste", async () => {
    for (const rawPaste of ["no", "old"] as const) {
      const { board } = await put({ rawPaste });
      expect(board.file("main.py")).toBe(PROGRAM);
      expect(board.writes.some((w) => w.mode === "paste")).toBe(false);
      expect(board.writes.filter((w) => w.mode === "raw").every((w) => w.size <= RAW_CHUNK)).toBe(true);
      // Raw-paste is asked for once, not before every command.
      expect(board.writes.filter((w) => w.mode === "raw" && w.size === 3).length).toBe(1);
    }
  });

  it("hands the board's bytes back to the log once done", async () => {
    const { port } = await put();
    expect(port.tapped()).toBe(false);
  });

  it("tries a second time when the first Ctrl-A goes unanswered", async () => {
    const { board } = await put({ slowStart: 1 });
    expect(board.file("main.py")).toBe(PROGRAM);
  });
});

describe("when it can't", () => {
  it("says no MicroPython answered when the board is silent, or only echoes", async () => {
    for (const kind of ["silent", "echo"] as const) {
      const port = fakeBoard({ kind }).replPort();
      const e = await failure(openRawRepl(port, fast));
      expect([e.code, e.stage]).toEqual(["no-answer", "check"]);
      expect(port.tapped()).toBe(false);
    }
  });

  it("says when the raw REPL is another Python's, and writes nothing", async () => {
    const board = fakeBoard({ implementation: "circuitpython", machine: "Raspberry Pi Pico 2 with rp2350a" });
    const port = board.replPort();
    const repl = await openRawRepl(port, fast);
    const e = await failure(repl.identify());
    expect([e.code, e.detail]).toEqual(["not-micropython", "circuitpython"]);
    expect(board.files.size).toBe(0);
    expect(port.tapped()).toBe(false);
  });

  it("names a board that isn't the design's, so the maker can be asked", async () => {
    const repl = await openRawRepl(fakeBoard({ machine: "Raspberry Pi Pico W with RP2040" }).replPort(), fast);
    expect((await repl.identify()).kind).toBe("pi-pico-w");
    await repl.leave();
  });

  it("passes on the board's traceback, takes the part-written file away and leaves main.py alone", async () => {
    const board = fakeBoard({ files: { "main.py": "mine" }, failOn: /^w\(b'/ });
    const port = board.replPort();
    const repl = await openRawRepl(port, fast);
    await repl.identify();
    const e = await failure(repl.putMain(PROGRAM, () => {}));
    expect([e.code, e.stage]).toEqual(["board-error", "write"]);
    expect(e.detail).toContain("OSError: [Errno 28] ENOSPC");
    expect(board.file("main.py")).toBe("mine");
    expect(board.file("vizio-new-main.py")).toBeUndefined();
    expect(port.tapped()).toBe(false);
  });

  it("reports a cable pulled mid-write once, with main.py as it was", async () => {
    const board = fakeBoard({ files: { "main.py": "mine" }, pullOnCommand: 4 });
    const port = board.replPort();
    const repl = await openRawRepl(port, fast);
    await repl.identify();
    const e = await failure(repl.putMain(PROGRAM, () => {}));
    expect([e.code, e.stage]).toEqual(["lost", "write"]);
    expect(board.file("main.py")).toBe("mine");
    expect(board.file("main-before-vizio.py")).toBeUndefined();
  });

  it("says the cable went during the swap when that is when it went", async () => {
    const commands = 1 + 1 + Math.ceil(new TextEncoder().encode(PROGRAM).length / FILE_CHUNK) + 1 + 1;
    const board = fakeBoard({ files: { "main.py": "mine" }, pullOnCommand: commands });
    const repl = await openRawRepl(board.replPort(), fast);
    await repl.identify();
    const e = await failure(repl.putMain(PROGRAM, () => {}));
    expect([e.code, e.stage]).toEqual(["lost", "swap"]);
  });

  it("says the program is saved when the cable goes at the restart", async () => {
    const board = fakeBoard({ files: { "main.py": "mine" } });
    const repl = await openRawRepl(board.replPort(), fast);
    await repl.identify();
    await repl.putMain(PROGRAM, () => {});
    board.pullNow();
    const e = await failure(repl.runMain());
    expect([e.code, e.stage, e.backup]).toEqual(["lost", "restart", "main-before-vizio.py"]);
    expect(board.file("main.py")).toBe(PROGRAM);
  });

  it("says the connection ended when it ends before the prompt", async () => {
    const board = fakeBoard({ kind: "silent" });
    const port = board.replPort();
    const opening = openRawRepl(port, { ...fast, promptMs: 5000 });
    await new Promise((done) => setTimeout(done, 5));
    board.pullNow();
    const e = await failure(opening);
    expect([e.code, e.stage]).toEqual(["lost", "check"]);
  });
});
