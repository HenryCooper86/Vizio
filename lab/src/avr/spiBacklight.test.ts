// @vitest-environment node
// A colour screen's backlight is still a PWM pin (R209): the SPI port's pins are edges, the backlight is not.
import { describe, expect, it } from "vitest";
import { runChecks } from "../../../src/checks";
import { builder } from "../../../src/checks/testing";
import type { Drive } from "../../../src/sim/types";
import { simModel } from "../../../src/sim/model";
import { Asm } from "./asm";
import { CPU_HZ, createAvrRunner, type PinChange } from "./runner";

const DDRD = 0x0a;
const TCCR0A = 0x24;
const TCCR0B = 0x25;
const OCR0A = 0x27;

describe("a screen's backlight on an SPI screen's design", () => {
  it("analogWrite on the backlight pin (D6, Timer0) is measured as a pwm drive", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const scr = b.add("ili9341-tft-touch");
    b.wire([scr, "sck"], [uno, "d13"]);
    b.wire([scr, "mosi"], [uno, "d11"]);
    b.wire([scr, "cs"], [uno, "d7"]);
    b.wire([scr, "dc"], [uno, "d2"]);
    b.wire([scr, "lite"], [uno, "d6"]);
    b.wire([scr, "vin"], [uno, "5v"]);
    b.wire([scr, "gnd"], [uno, "gnd1"]);
    for (const im of ["im1", "im2", "im3"]) b.wire([scr, im], [scr, "3v3"]);
    const d = b.design;
    const sim = simModel(d, runChecks(d), d.parts.find((p) => p.type === "arduino-uno-r3")!.id);
    expect(sim.devices.some((sd) => sd.device?.type === "ili9341-tft-touch")).toBe(true);
    const changes: PinChange[] = [];
    const runner = createAvrRunner({ board: sim, variant: "uno", onSerial: () => {}, onPins: (c) => changes.push(...c) });
    const a = new Asm();
    a.sbi(DDRD, 6);
    a.ldi(16, 0x83).out(TCCR0A, 16);
    a.ldi(16, 64).out(OCR0A, 16);
    a.ldi(16, 0x03).out(TCCR0B, 16);
    a.halt();
    runner.load(a.hex());
    runner.stepCycles(CPU_HZ / 10);
    const d6 = changes.filter((c) => c.pin === "d6");
    const last = d6[d6.length - 1].drive as Extract<Drive, { kind: "pwm" }>;
    expect(last.kind).toBe("pwm");
    expect(d6.length).toBeLessThan(10);
  });
});
