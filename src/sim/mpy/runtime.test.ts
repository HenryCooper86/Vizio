// @vitest-environment node
// The real MicroPython over the real board model: a Pico 2 with a push
// button on GP15, an HC-SR04 on GP16/17 and an SSD1306 on I2C(0) (GP4/5).

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pinSetup } from "../../export/pinSetup";
import { simModel } from "../model";
import { lcd1602 } from "../devices/lcd1602";
import { max7219 } from "../devices/max7219";
import type { DeviceContext, SimBoard } from "../types";
import { createRuntime, type Runtime } from "./runtime";
import { picoDesign, simWarnings, WASM_URL } from "./testing";

describe("real MicroPython over the simulated Pico 2", () => {
  const { design, pico, btn, oled } = picoDesign();
  let board: SimBoard;
  let rt: Runtime;
  const out: string[] = [];
  const err: string[] = [];
  /** Feeds a line; returns what it printed. */
  const say = async (line: string) => {
    out.length = 0;
    await rt.feedLine(line);
    return [...out];
  };

  beforeAll(async () => {
    board = simModel(design, simWarnings(design), pico);
    rt = await createRuntime(board, { wasmUrl: WASM_URL, onStdout: (l) => out.push(l), onStderr: (l) => err.push(l) });
    rt.preRun(pinSetup(design, pico, "en")!.code);
  }, 30_000);
  afterAll(() => rt?.dispose());

  it("every wired part is simulated", () => {
    expect(board.devices.map((d) => [d.part.type, d.why])).toEqual([
      ["push-button-6mm", null],
      ["hc-sr04", null],
      ["ssd1306-oled-i2c", null],
    ]);
  });

  it("the banner is the port's own and names MicroPython", () => {
    expect(rt.banner[0]).toMatch(/^MicroPython v1\.\d+/);
    expect(rt.banner.join("\n")).toContain('Type "help()" for more information.');
  });

  it("the pre-run setup code defines the names; the button reads 1, then 0 while pressed", async () => {
    expect(await say("PUSH_BUTTON_6MM_1")).toEqual(["15"]);
    expect(await say("push_button_6mm_1.value()")).toEqual(["1"]);
    board.devices.find((d) => d.part.id === btn)!.device!.setScene("pressed", true);
    expect(await say("push_button_6mm_1.value()")).toEqual(["0"]);
    expect(await say("Pin(15, Pin.IN, Pin.PULL_UP)()")).toEqual(["0"]);
    board.devices.find((d) => d.part.id === btn)!.device!.setScene("pressed", false);
    expect(await say("push_button_6mm_1.value()")).toEqual(["1"]);
  });

  it("strips the echo and the prompts; blocks continue with '... '", async () => {
    expect(await say("print(1+1)")).toEqual(["2"]);
    expect(rt.prompt).toBe(">>> ");
    expect(await say("for i in range(3):")).toEqual([]);
    expect(rt.prompt).toBe("... ");
    expect(await say("    print(i * 2)")).toEqual([]);
    expect(await say("")).toEqual(["0", "2", "4"]);
    expect(rt.prompt).toBe(">>> ");
    expect(await say("print('a', end='')")).toEqual(["a"]);
    expect(await say("print('héllo ✓')")).toEqual(["héllo ✓"]);
  });

  it("a traceback in the REPL is printed, and the REPL goes on", async () => {
    const lines = await say("1/0");
    expect(lines.at(-1)).toBe("ZeroDivisionError: divide by zero");
    expect(lines[0]).toBe("Traceback (most recent call last):");
    expect(await say("6*7")).toEqual(["42"]);
  });

  it("distance_cm from vizio reads the HC-SR04 at its default 42 cm", async () => {
    expect(await say("from vizio import distance_cm")).toEqual([]);
    expect(await say("distance_cm(Pin(16), Pin(17))")).toEqual(["42.0"]);
    expect(await say("distance_cm(16, 17)")).toEqual(["42.0"]);
  });

  it("I2C(0) is the wired bus and finds the display at 0x3C; I2C(1) finds nothing and NACKs", async () => {
    expect(await say("I2C(0).scan()")).toEqual(["[60]"]);
    expect(await say("i2c.scan()")).toEqual(["[60]"]);
    expect(await say("I2C(1).scan()")).toEqual(["[]"]);
    expect((await say("I2C(1).writeto(0x3C, b'\\x00')")).at(-1)).toMatch(/^OSError: (5|\[Errno 5\] EIO)$/);
    expect((await say("I2C(0).readfrom_mem(0x68, 0x75, 1)")).at(-1)).toMatch(/^OSError/);
    expect(await say("from vizio import oled_text")).toEqual([]);
    expect(await say("oled_text(i2c, 'Hello', 'Pico')")).toEqual([]);
    expect(board.visuals().get(oled)).toEqual({ kind: "oled", lines: ["Hello", "Pico"] });
  });

  it("lcd_text and matrix_rows are real code: the bytes and pin changes they send drive the display models", async () => {
    out.length = 0;
    await rt.runProgram(
      [
        "from vizio import lcd_text, matrix_rows",
        "class Bus:",
        "    def writeto(self, addr, data):",
        "        print('i2c', addr, ' '.join(str(b) for b in data))",
        "class Wire:",
        "    OUT = 1",
        "    def __init__(self, name):",
        "        self.name = name",
        "    def init(self, mode):",
        "        pass",
        "    def value(self, v):",
        "        print('pin', self.name, v)",
        "lcd_text(Bus(), 'Hello', 'Pico')",
        "matrix_rows(Wire('din'), Wire('cs'), Wire('clk'), [0x81, 0x42])",
        "",
      ].join("\n"),
    );
    const ctx = { partId: "x", fixedLevel: () => null } as unknown as DeviceContext;
    const lcd = lcd1602(ctx);
    const matrix = max7219(ctx);
    for (const line of out) {
      const [kind, a, ...rest] = line.split(" ");
      if (kind === "i2c") {
        expect(a).toBe("39"); // 0x27
        lcd.i2c!.write(rest.map(Number), 0);
      } else if (kind === "pin") matrix.write(a, { kind: "level", level: Number(rest[0]) as 0 | 1 }, 0);
    }
    expect(lcd.visual(0)).toEqual({ kind: "oled", lines: ["Hello", "Pico"] });
    expect(matrix.visual(0)).toEqual({ kind: "matrix", rows: [0x81, 0x42, 0, 0, 0, 0, 0, 0] });
  });

  it("a program prints as it runs, and time.sleep advances the board's clock", async () => {
    out.length = 0;
    const t0 = board.now();
    await rt.runProgram("import time\nfor i in range(3):\n    print(i)\n    time.sleep(0.05)\n");
    expect(out).toEqual(["0", "1", "2"]);
    expect(board.now() - t0).toBeGreaterThanOrEqual(150);
  });

  it("a program's error goes to stderr as a traceback", async () => {
    err.length = 0;
    await rt.runProgram("x = 1\nraise ValueError('bad wiring')\n");
    expect(err[0]).toBe("Traceback (most recent call last):");
    expect(err.at(-1)).toBe("ValueError: bad wiring");
  });

  it("PWM and pin writes reach the board", async () => {
    expect(await say("from machine import PWM")).toEqual([]);
    expect(await say("p = PWM(Pin(16), freq=50, duty_u16=32768)")).toEqual([]);
    expect(await say("p.freq(), p.duty_u16()")).toEqual(["(50, 32768)"]);
    expect(await say("p.duty_ns()")).toEqual(["10000153"]);
    expect(await say("p.deinit()")).toEqual([]);
    expect(await say("Pin(16, Pin.OUT, value=1)")).toEqual(["Pin(GPIO16, mode=OUT)"]);
    expect(await say("Pin(2).value()")).toEqual(["0"]);
    expect(await say("machine_err = Pin(40)")).toEqual(expect.arrayContaining(["ValueError: invalid pin"]));
  });
});

describe("dispose", () => {
  it("cuts a `while True` program at its next call into the board", async () => {
    const { design, pico } = picoDesign();
    const board = simModel(design, simWarnings(design), pico);
    let rt: Runtime | null = null;
    const out: string[] = [];
    rt = await createRuntime(board, {
      wasmUrl: WASM_URL,
      onStdout: (l) => {
        out.push(l);
        // The program blocks this thread, so the test stops it from inside a print.
        if (out.length === 3) rt!.dispose();
      },
      onStderr: (l) => out.push(`err: ${l}`),
      wait: () => {},
    });
    await rt.runProgram("import time\nn = 0\nwhile True:\n    n += 1\n    print(n)\n    time.sleep(0.01)\n");
    expect(out).toEqual(["1", "2", "3"]);
  }, 30_000);
});
