// The HUD-size OLEDs (R197): the SH1106 1.3 inch, the SSD1306 0.91 inch 128x32
// and Waveshare's 0.49 inch (SSD1315, 64x32), from the catalog through the
// checks to the console, the Serial Monitor's sketch, the Python shells and
// the starter programs.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { readyParts } from "../checks/ready";
import { builder } from "../checks/testing";
import { starterProgram } from "../program/starterProgram";
import { serialMonitor } from "./arduinoShell";
import { consoleSketch } from "./arduinoSketch";
import { simModel } from "./model";
import { OLED_SCREENS, OLED_TYPES, oledScreen } from "./oledScreens";
import { pythonRepl } from "./pyRepl";
import type { SimBoard, SimVisual } from "./types";

const NEW = ["ssd1306-oled-128x32-i2c", "sh1106-oled-i2c", "waveshare-oled-049-i2c"] as const;
const boardOf = (d: Parameters<typeof runChecks>[0], id: string): SimBoard => simModel(d, runChecks(d), id);
const visual = (b: SimBoard, id: string): SimVisual | undefined => b.visuals().get(id);

/** One OLED on an Uno (5 V) or a Pico (3.3 V), every wire in. */
function rig(type: string, board: "arduino-uno-r3" | "pi-pico-2") {
  const b = builder();
  const mcu = b.add(board);
  const oled = b.add(type);
  const uno = board === "arduino-uno-r3";
  b.wire([oled, "vcc"], [mcu, uno ? "5v" : "pin36"]);
  b.wire([oled, "gnd"], [mcu, uno ? "gnd1" : "pin3"]);
  b.wire([oled, "sda"], [mcu, uno ? "a4" : "pin6"]);
  b.wire([oled, "scl"], [mcu, uno ? "a5" : "pin7"]);
  return { design: b.design, mcu, oled };
}

describe("the screens' sizes", () => {
  it("hold what their glass holds in 8 x 16 pixel cells; the 0.96 inch is as it was", () => {
    expect(OLED_TYPES.sort()).toEqual(["sh1106-oled-i2c", "ssd1306-oled-128x32-i2c", "ssd1306-oled-i2c", "waveshare-oled-049-i2c"]);
    expect(OLED_SCREENS["ssd1306-oled-i2c"]).toMatchObject({ width: 128, height: 64, columns: 16, rows: 4 });
    expect(OLED_SCREENS["ssd1306-oled-128x32-i2c"]).toMatchObject({ width: 128, height: 32, columns: 16, rows: 2 });
    expect(OLED_SCREENS["sh1106-oled-i2c"]).toMatchObject({ controller: "sh1106", width: 128, height: 64, columns: 16, rows: 4 });
    expect(OLED_SCREENS["waveshare-oled-049-i2c"]).toMatchObject({ controller: "ssd1315", width: 64, height: 32, columns: 8, rows: 2 });
    expect(oledScreen("no-such-part")).toBe(OLED_SCREENS["ssd1306-oled-i2c"]);
  });
});

describe.each(NEW)("%s", (type) => {
  const screen = OLED_SCREENS[type];

  it("is clean and ready on an Uno, and on a Pico at 3.3 V", () => {
    for (const board of ["arduino-uno-r3", "pi-pico-2"] as const) {
      const r = rig(type, board);
      const warnings = runChecks(r.design);
      expect(warnings.filter((w) => w.severity !== "todo"), board).toEqual([]);
      expect(readyParts(r.design, warnings).has(r.oled), board).toBe(true);
    }
  });

  it("shows its text on the part, clipped to its own glass, in the Serial Monitor", () => {
    const r = rig(type, "arduino-uno-r3");
    const board = boardOf(r.design, r.mcu);
    expect(board.devices.find((d) => d.part.id === r.oled)?.why).toBeNull();
    const shell = serialMonitor(board, r.design, "en")!;
    expect(shell.run("oled " + "abcdefghijklmnopqrstuvwxyz0123456789".repeat(4))).toEqual(["oled: shown"]);
    const v = visual(board, r.oled);
    expect(v?.kind).toBe("oled");
    if (v?.kind !== "oled") return;
    expect(v.lines).toHaveLength(screen.rows);
    for (const l of v.lines) expect(l.length).toBeLessThanOrEqual(screen.columns);
    expect(v.lines[0]).toBe("abcdefghijklmnopqrstuvwxyz0123456789".repeat(4).slice(0, screen.columns));
    // The 16 x 4 glass is the visual's default and says nothing; a smaller one says its own size.
    expect([v.columns ?? 16, v.rows ?? 4]).toEqual([screen.columns, screen.rows]);
  });

  it("the sketch names its own library and size", () => {
    const r = rig(type, "arduino-uno-r3");
    const { code } = consoleSketch(r.design, r.mcu, "en")!;
    if (screen.arduino.lib === "u8g2") {
      expect(code).toContain("#include <U8g2lib.h>");
      expect(code).toContain(`${screen.arduino.ctor} oledDisplay(U8G2_R0, U8X8_PIN_NONE);`);
      expect(code).not.toContain("Adafruit_SSD1306");
    } else {
      expect(code).toContain(`Adafruit_SSD1306 oledDisplay(${screen.width}, ${screen.height}, &Wire, -1);`);
    }
    expect(code).toContain(`row < ${screen.rows}`);
  });

  it("oled_text in the Pico's and the Pi's Python draws on it, and the printed helper names its driver", () => {
    const pico = rig(type, "pi-pico-2");
    const pb = boardOf(pico.design, pico.mcu);
    const shell = pythonRepl(pb, pico.design, "en")!;
    expect(shell.run('oled_text("one", "two", "three", "four")')).toEqual([]);
    const lines = (visual(pb, pico.oled) as { lines: string[] }).lines;
    expect(lines).toEqual(["one", "two", "three", "four"].slice(0, screen.rows).map((l) => l.slice(0, screen.columns)));
    expect(shell.code).toContain(`oled = ${screen.micropython.ctor}`);
    expect(shell.code).toContain(`import ${screen.micropython.module}`);
  });

  it("the starter programs drive it with its own driver, at its own size", () => {
    const r = rig(type, "arduino-uno-r3");
    const cpp = starterProgram(r.design, r.mcu, "en")!.code;
    if (screen.arduino.lib === "u8g2") {
      expect(cpp).toContain(screen.arduino.ctor);
      expect(cpp).toContain('#include <U8g2lib.h>');
      expect(cpp).toContain(".sendBuffer();");
    } else {
      expect(cpp).toContain(`Adafruit_SSD1306 display(${screen.width}, ${screen.height}, &Wire, -1);`);
    }
    const p = rig(type, "pi-pico-2");
    const py = starterProgram(p.design, p.mcu, "en")!.code;
    expect(py).toContain(`import ${screen.micropython.module}`);
    expect(py).toContain(screen.micropython.ctor);
    // On a Pi, at 3.3 V: the 0.49 inch module's lines follow its supply, so 5 V would be a problem for a 3.3 V board.
    const b = builder();
    const pi = b.add("raspberry-pi-5");
    const oled = b.add(type);
    b.wire([oled, "vcc"], [pi, "pin1"]);
    b.wire([oled, "gnd"], [pi, "pin9"]);
    b.wire([oled, "sda"], [pi, "pin3"]);
    b.wire([oled, "scl"], [pi, "pin5"]);
    expect(runChecks(b.design).filter((w) => w.severity !== "todo")).toEqual([]);
    const luma = starterProgram(b.design, pi, "en")!.code;
    expect(luma).toContain(`from luma.oled.device import ${screen.luma.cls}`);
    expect(luma).toContain(`${screen.luma.cls}(i2c(port=I2C_BUS, address=0x3C)${screen.luma.size})`);
  });
});

describe("the SH1106 in the starter program", () => {
  it("names the driver that MicroPython does not ship, and says how to install it", () => {
    const p = rig("sh1106-oled-i2c", "pi-pico-2");
    const code = starterProgram(p.design, p.mcu, "en")!.code;
    expect(code).toContain("github:robert-hh/SH1106");
    expect(code).not.toContain("import ssd1306");
  });
});
