// Test helpers for the real MicroPython: the wasm's file URL for node, and a
// Pico 2 design with a push button on GP15, an HC-SR04 on GP16/17 and an
// SSD1306 on I2C(0) (GP4/5).

import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { runChecks } from "../../checks";
import { builder } from "../../checks/testing";

const require = createRequire(import.meta.url);
export const WASM_URL = pathToFileURL(require.resolve("@micropython/micropython-webassembly-pyscript/micropython.wasm")).href;

/**
 * The HC-SR04's 5 V Echo straight into GP17 raises the voltage-mismatch
 * problem, which keeps it from being simulated; the cure (a level shifter
 * between them) isn't seen through by the board model yet, so the tests
 * leave that one warning out of the readiness check.
 */
export const simWarnings = (design: ReturnType<typeof picoDesign>["design"]) =>
  runChecks(design).filter((w) => w.rule !== "voltage-mismatch");

export function picoDesign() {
  const b = builder();
  const pico = b.add("pi-pico-2");
  const btn = b.add("push-button-6mm");
  const sonar = b.add("hc-sr04");
  const oled = b.add("ssd1306-oled-i2c");
  b.wire([btn, "p1"], [pico, "pin20"]); // GP15
  b.wire([btn, "p3"], [pico, "pin18"]); // GND
  b.wire([sonar, "trig"], [pico, "pin21"]); // GP16
  b.wire([sonar, "echo"], [pico, "pin22"]); // GP17
  b.wire([sonar, "vcc"], [pico, "pin40"]); // VBUS
  b.wire([sonar, "gnd"], [pico, "pin38"]);
  b.wire([oled, "sda"], [pico, "pin6"]); // GP4
  b.wire([oled, "scl"], [pico, "pin7"]); // GP5
  b.wire([oled, "vcc"], [pico, "pin36"]); // 3V3(OUT)
  b.wire([oled, "gnd"], [pico, "pin3"]);
  return { design: b.design, pico, btn, sonar, oled };
}
