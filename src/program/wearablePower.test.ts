// R205: the starter program reads a fuel gauge and a PD breakout over I²C and
// says why a regulator is left out.
import { describe, expect, it } from "vitest";
import { builder } from "../checks/testing";
import { starterGap, starterProgram } from "./starterProgram";

function uno() {
  const b = builder();
  const board = b.add("arduino-uno-r3");
  const cell = b.add("lipo-1s");
  const gauge = b.add("max17048-fuel-gauge");
  const pd = b.add("husb238-pd");
  const reg = b.add("pololu-s9v11f5");
  b.wire([gauge, "vin"], [board, "5v"]);
  b.wire([gauge, "gnd"], [board, "gnd1"]);
  b.wire([gauge, "sda"], [board, "a4"]);
  b.wire([gauge, "scl"], [board, "a5"]);
  b.wire([gauge, "bat"], [cell, "plus"]);
  b.wire([cell, "minus"], [board, "gnd1"]);
  b.wire([pd, "sda"], [board, "a4"]);
  b.wire([pd, "scl"], [board, "a5"]);
  b.wire([pd, "gnd"], [board, "gnd1"]);
  b.wire([pd, "vplus"], [reg, "vin"]);
  b.wire([reg, "gnd"], [board, "gnd1"]);
  b.wire([reg, "vout"], [board, "5v"]);
  return { d: b.design, board, gauge, pd, reg };
}

describe("the starter program for the wearable power parts", () => {
  it("reads the gauge's VCELL and SOC and the charger's PD_STATUS0 in C++", () => {
    const { d, board, gauge, pd } = uno();
    const p = starterProgram(d, board, "en")!;
    expect(p.covered).toEqual(expect.arrayContaining([gauge, pd]));
    expect(p.code).toContain("readRegisters(0x36, 0x02, d, 4)");
    expect(p.code).toContain("readRegisters(0x08, 0x00, &status, 1)");
  });

  it("is the same in Python on a Pico, with Chinese text", () => {
    const b = builder();
    const board = b.add("pi-pico-2");
    const cell = b.add("lipo-1s");
    const gauge = b.add("max17048-fuel-gauge");
    b.wire([gauge, "vin"], [board, "pin36"]);
    b.wire([gauge, "gnd"], [board, "pin38"]);
    b.wire([gauge, "sda"], [board, "pin6"]);
    b.wire([gauge, "scl"], [board, "pin7"]);
    b.wire([gauge, "bat"], [cell, "plus"]);
    b.wire([cell, "minus"], [board, "pin38"]);
    for (const lang of ["en", "zh"] as const) {
      const p = starterProgram(b.design, board, lang)!;
      expect(p.code, lang).toContain("i2c.readfrom_mem(0x36, 0x02, 4)");
    }
  });

  it("names the regulator as left out, with its reason", () => {
    const { d, board, reg } = uno();
    expect(starterGap(d, board, reg, "en")).toMatch(/only changes a voltage/);
    expect(starterGap(d, board, reg, "zh")).toMatch(/只改变电压/);
  });
});
