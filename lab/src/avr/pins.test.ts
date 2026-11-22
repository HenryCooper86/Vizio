// @vitest-environment node
// The port map against the catalog: every mapped id is a real signal pin of
// both boards, its printed label names the same Arduino pin, and the
// capabilities the catalog gives agree with the chip (I²C on PC4/PC5, the
// UART on PD0/PD1, Timer0–2's compare outputs on the PWM pins).

import { describe, expect, it } from "vitest";
import { getPart } from "../../../src/parts/catalog";
import { resolvePins, type PinDef } from "../../../src/parts/types";
import { adcPin, portPins, variantOf, VARIANT_BOARD } from "./pins";
import { SCL, SDA } from "./twi";

const pinsOf = (type: string): Map<string, PinDef> => {
  const def = getPart(type)!;
  return new Map(resolvePins(def, {}).map((p) => [p.id, p]));
};

// Timer compare outputs (ATmega328P datasheet §1.1, pin descriptions): OC0A PD6, OC0B PD5, OC1A PB1, OC1B PB2, OC2A PB3, OC2B PD3.
const OC_PINS = new Set(["D6", "D5", "B1", "B2", "B3", "D3"]);

describe("the Uno's and Nano's port pins", () => {
  for (const variant of ["uno", "nano"] as const) {
    it(`maps every ${variant} signal pin to its port bit`, () => {
      const pins = pinsOf(VARIANT_BOARD[variant]);
      const mapped = portPins();
      expect(mapped).toHaveLength(20);
      for (const p of mapped) {
        const def = pins.get(p.id);
        expect(def, p.id).toBeDefined();
        expect(def!.kind).toBe("io");
        // The label is the Arduino pin the id names (the Nano's D0/D1 carry "/RX", "/TX").
        expect(def!.label.split("/")[0]).toBe(p.id.toUpperCase());
        const n = Number(p.id.slice(1));
        const arduino = p.id[0] === "d" ? n : 14 + n; // A0 is digital 14
        const expected =
          arduino < 8
            ? { port: "D", bit: arduino }
            : arduino < 14
              ? { port: "B", bit: arduino - 8 }
              : { port: "C", bit: arduino - 14 };
        expect({ port: p.port, bit: p.bit }).toEqual(expected);
        const caps = def!.caps ?? [];
        expect(caps.includes("pwm"), `${p.id} pwm`).toBe(
          OC_PINS.has(`${p.port}${p.bit}`),
        );
        expect(caps.includes("uart-rx")).toBe(p.port === "D" && p.bit === 0);
        expect(caps.includes("uart-tx")).toBe(p.port === "D" && p.bit === 1);
        expect(caps.includes("i2c-sda")).toBe(p.id === SDA);
        expect(caps.includes("i2c-scl")).toBe(p.id === SCL);
      }
      // Every signal pin of the board is mapped, or (A6/A7) an ADC-only pin.
      const mappedIds = new Set(mapped.map((p) => p.id));
      for (const def of pins.values()) {
        if (def.kind !== "io") continue;
        if (!mappedIds.has(def.id)) expect(def.analogOnly, def.id).toBe(true);
      }
    });
  }

  it("reads ADC channels 0–5 on A0–A5, and 6/7 on the Nano's A6/A7 only", () => {
    for (let c = 0; c <= 5; c++) {
      expect(adcPin("uno", c)).toBe(`a${c}`);
      expect(adcPin("nano", c)).toBe(`a${c}`);
    }
    expect(adcPin("uno", 6)).toBeNull();
    expect(adcPin("uno", 7)).toBeNull();
    expect(adcPin("nano", 6)).toBe("a6");
    expect(adcPin("nano", 7)).toBe("a7");
    const nano = pinsOf("arduino-nano");
    expect(nano.get("a6")?.caps).toContain("analog");
    expect(nano.get("a7")?.analogOnly).toBe(true);
    expect(adcPin("nano", 8)).toBeNull();
  });

  it("knows the three boards by part type", () => {
    expect(variantOf("arduino-uno-r3")).toBe("uno");
    expect(variantOf("arduino-nano")).toBe("nano");
    expect(variantOf("arduino-mega-2560-r3")).toBe("mega");
    expect(variantOf("raspberry-pi-5")).toBeNull();
  });
});
