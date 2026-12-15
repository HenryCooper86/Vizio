// @vitest-environment node
// The HUD-size OLEDs' Pico starter programs on real MicroPython (R197): each
// runs against the console's own ssd1306.py or sh1106.py, and the text lands
// on the screen as that screen holds it.

import { afterEach, describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { builder } from "../checks/testing";
import { simModel } from "../sim/model";
import { createRuntime, type Runtime } from "../sim/mpy/runtime";
import { WASM_URL } from "../sim/mpy/testing";
import { OLED_SCREENS } from "../sim/oledScreens";
import { starterProgram } from "./starterProgram";

let rt: Runtime | null = null;
afterEach(() => {
  rt?.dispose();
  rt = null;
});

describe.each(["ssd1306-oled-128x32-i2c", "sh1106-oled-i2c", "waveshare-oled-049-i2c"])("%s on a Pico", (type) => {
  it("runs the starter program with no traceback and shows its text", async () => {
    const b = builder();
    const pico = b.add("pi-pico-2");
    const oled = b.add(type);
    b.wire([oled, "vcc"], [pico, "pin36"]);
    b.wire([oled, "gnd"], [pico, "pin3"]);
    b.wire([oled, "sda"], [pico, "pin6"]);
    b.wire([oled, "scl"], [pico, "pin7"]);
    const warnings = runChecks(b.design);
    expect(warnings.filter((w) => w.severity !== "todo")).toEqual([]);
    const p = starterProgram(b.design, pico, "en")!;
    const sim = simModel(b.design, warnings, pico);
    const out: string[] = [];
    const err: string[] = [];
    rt = await createRuntime(sim, { wasmUrl: WASM_URL, onStdout: (l) => out.push(l), onStderr: (l) => err.push(l), wait: () => {} });
    await rt.runProgram(p.code.replace(/^while True:$/m, "for _ in range(2):"));
    expect(err.join("\n")).toBe("");
    expect(out.join("\n")).not.toMatch(/Traceback|no answer/);
    const v = sim.visuals().get(oled);
    expect(v?.kind === "oled" && v.lines).toEqual(["Hello!", "2"].map((l) => l.slice(0, OLED_SCREENS[type].columns)));
  }, 60_000);
});
