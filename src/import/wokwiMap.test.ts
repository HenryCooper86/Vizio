// The Wokwi mapping table held to the catalog (R184): every Vizio part and pin
// it names exists, and the names that can be checked against the part's own
// labels are.

import { describe, expect, it } from "vitest";
import { getPart } from "../parts/catalog";
import { shapeOf } from "../parts/shapeData";
import { defaultSettings, resolvePins } from "../parts/types";
import { PICO_GROUND_PINS, WOKWI_PARTS, attrText, unmappedReason, wokwiPart } from "./wokwiMap";

const pinsOf = (partId: string, settings?: Record<string, number>) => {
  const def = getPart(partId)!;
  return new Map(resolvePins(def, { ...defaultSettings(def), ...settings }).map((p) => [p.id, p]));
};

describe("the Wokwi mapping table", () => {
  it("has each Wokwi type once, each with a documentation page named for it", () => {
    const types = WOKWI_PARTS.map((p) => p.type);
    expect(new Set(types).size).toBe(types.length);
    for (const p of WOKWI_PARTS) expect(p.page, p.type).toBe(`https://docs.wokwi.com/parts/${p.type}`);
  });

  it("names only catalog parts and pins those parts have, for the settings the import sets", () => {
    for (const w of WOKWI_PARTS) {
      expect(getPart(w.part), w.type).toBeDefined();
      // The settings an import may set: every verdict `accept` can give for a sample of attributes.
      const samples: Record<string, unknown>[] = [{}, { pins: "i2c" }, { size: "17" }, { chain: "1" }, { pixels: "1" }, { pixels: "60" }, { pixels: "8" }];
      const sets = samples.flatMap((s) => {
        const v = w.accept?.(s);
        return v?.ok ? [Object.fromEntries((v.settings ?? []).map((x) => [x.id, x.value]))] : [];
      });
      if (sets.length === 0) sets.push({});
      for (const settings of sets) {
        const pins = pinsOf(w.part, settings);
        for (const [name, id] of Object.entries(w.pins)) expect(pins.has(id), `${w.type} ${name} -> ${id}`).toBe(true);
      }
    }
  });

  it("maps no two Wokwi pins of a part to the same Vizio pin", () => {
    for (const w of WOKWI_PARTS) {
      const ids = Object.values(w.pins);
      expect(new Set(ids).size, w.type).toBe(ids.length);
    }
  });

  it("sets only settings the part has, in range", () => {
    const strip = wokwiPart("wokwi-led-strip")!;
    const def = getPart(strip.part)!;
    const leds = def.settings!.find((s) => s.id === "leds")!;
    expect(leds.type).toBe("number");
    for (const pixels of ["1", "8", "60"]) {
      const v = strip.accept!({ pixels });
      expect(v.ok && v.settings).toEqual([{ id: "leds", value: Number(pixels) }]);
    }
    for (const pixels of ["0", "61", "abc", "2.5", "-3"]) expect(strip.accept!({ pixels })).toEqual({ ok: false, reason: "strip-length" });
    expect(wokwiPart("wokwi-neopixel")!.accept!({})).toMatchObject({ ok: true, settings: [{ id: "leds", value: 1 }] });
  });

  it("sends ground and supply names to ground and power pins", () => {
    for (const w of WOKWI_PARTS) {
      const pins = pinsOf(w.part);
      for (const [name, id] of Object.entries(w.pins)) {
        const kind = pins.get(id)!.kind;
        if (/^(GND|VSS)(\.\d)?$/.test(name)) expect(kind, `${w.type} ${name}`).toBe("ground");
        if (/^(VCC|VDD|V\+|5V(\.\d)?|VIN|VMOT)$/.test(name)) expect(["power-in", "power-rail"], `${w.type} ${name}`).toContain(kind);
      }
    }
  });

  it("matches the Arduino boards' digital and analog pins to their printed labels", () => {
    for (const [type, last] of [["wokwi-arduino-uno", 13], ["wokwi-arduino-nano", 13], ["wokwi-arduino-mega", 53]] as const) {
      const w = wokwiPart(type)!;
      const pins = pinsOf(w.part);
      for (let n = 0; n <= last; n++) expect(pins.get(w.pins[String(n)])!.label, `${type} ${n}`).toMatch(new RegExp(`^D${n}(/|$)`));
      for (const [name, id] of Object.entries(w.pins)) if (/^A\d+$/.test(name)) expect(pins.get(id)!.label).toBe(name);
    }
    expect(wokwiPart("wokwi-arduino-uno")!.pins).not.toHaveProperty("A6");
    expect(wokwiPart("wokwi-arduino-nano")!.pins).toHaveProperty("A7", "a7");
    expect(wokwiPart("wokwi-arduino-mega")!.pins).toHaveProperty("A15", "a15");
    expect(Object.keys(wokwiPart("wokwi-arduino-mega")!.pins).filter((n) => /^GND/.test(n))).toHaveLength(5);
    expect(wokwiPart("wokwi-arduino-mega")!.pins["5V.1"]).toBe("5v-x1");
  });

  it("puts each numbered ground on the header Wokwi's own pin table has it on", () => {
    // From wokwi-elements' pin tables (read 2026-12-13) and where Vizio's pins are on each board
    // (shapeData/boards.ts): on the Uno and the Mega GND.1 is beside AREF, GND.2 and GND.3 beside 5V.
    for (const type of ["wokwi-arduino-uno", "wokwi-arduino-mega"]) {
      const pins = wokwiPart(type)!.pins;
      expect([pins["GND.1"], pins["GND.2"], pins["GND.3"]], type).toEqual(["gnd3", "gnd1", "gnd2"]);
    }
    expect([wokwiPart("wokwi-arduino-mega")!.pins["GND.4"], wokwiPart("wokwi-arduino-mega")!.pins["GND.5"]]).toEqual(["gnd4", "gnd5"]);
    // Vizio's own board data agrees: gnd3 shares the digital header with AREF, gnd1 and gnd2 the power header with 5V.
    for (const board of ["arduino-uno-r3", "arduino-mega-2560-r3"]) {
      const headers = shapeOf(board)!.features.flatMap((f) => (f.kind === "header" && f.pinIds ? [f.pinIds] : []));
      expect(headers.find((h) => h.includes("gnd3")), board).toContain("aref");
      expect(headers.find((h) => h.includes("gnd1")), board).toEqual(expect.arrayContaining(["5v", "gnd2", "vin"]));
    }
    // The Nano: GND.2 and RESET.2 between D2 and D0, GND.1 and RESET between 5V and VIN.
    const nano = wokwiPart("wokwi-arduino-nano")!.pins;
    expect([nano["GND.2"], nano["RESET.2"], nano["GND.1"], nano.RESET, nano.AREF]).toEqual(["gnd1", "reset1", "gnd2", "reset2", "aref"]);
    const rows = shapeOf("arduino-nano")!.features.flatMap((f) => (f.kind === "header" && f.pinIds ? [f.pinIds] : []));
    expect(rows.find((h) => h.includes("gnd1"))).toEqual(expect.arrayContaining(["d2", "reset1", "d0"]));
    expect(rows.find((h) => h.includes("gnd2"))).toEqual(expect.arrayContaining(["5v", "reset2", "vin"]));
    // The programming header's pins and the second SDA/SCL pair are not mapped.
    for (const name of ["GND.3", "5V.2", "12.2"]) expect(Object.keys(nano)).not.toContain(name);
    for (const name of ["A4.2", "A5.2"]) expect(Object.keys(wokwiPart("wokwi-arduino-uno")!.pins)).not.toContain(name);
    for (const name of ["SDA", "SCL"]) expect(Object.keys(wokwiPart("wokwi-arduino-mega")!.pins)).not.toContain(name);
  });

  it("maps only the same real part: not the comparator photoresistor module, and no Pico but the Pico 2", () => {
    expect(wokwiPart("wokwi-photoresistor-sensor")).toBeUndefined();
    for (const type of ["wokwi-pi-pico", "board-pi-pico-w", "board-pi-pico-2w"]) {
      expect(wokwiPart(type), type).toBeUndefined();
      expect(unmappedReason(type), type).toBe("other-pico");
    }
  });

  it("matches the Pico 2's GP names to the pin labels and its grounds to the page's physical numbers", () => {
    const w = wokwiPart("board-pi-pico-2")!;
    const pins = pinsOf(w.part);
    for (const [name, id] of Object.entries(w.pins)) {
      const label = pins.get(id)!.label;
      if (/^GP\d+$/.test(name)) expect(label.startsWith(`${name} (pin `), `${name} -> ${label}`).toBe(true);
    }
    expect(Object.keys(w.pins).filter((n) => /^GP\d+$/.test(n))).toHaveLength(26);
    PICO_GROUND_PINS.forEach((n, i) => {
      expect(w.pins[`GND.${i + 1}`]).toBe(`pin${n}`);
      expect(pins.get(`pin${n}`)!.kind).toBe("ground");
    });
    expect(pins.get(w.pins["3V3"])!.label).toContain("3V3");
    expect(pins.get(w.pins.VSYS)!.label).toContain("VSYS");
    expect(pins.get(w.pins.VBUS)!.label).toContain("VBUS");
  });

  it("keeps the button's tied legs paired as Wokwi's are", () => {
    const def = getPart("push-button-6mm")!;
    const ties = (def.ties ?? []).map((t) => [...t].sort().join());
    for (const type of ["wokwi-pushbutton", "wokwi-pushbutton-6mm"]) {
      const m = wokwiPart(type)!.pins;
      expect(ties).toContain([m["1.l"], m["1.r"]].sort().join());
      expect(ties).toContain([m["2.l"], m["2.r"]].sort().join());
    }
  });

  it("does not map the boards and parts that are not the same thing", () => {
    for (const type of ["wokwi-esp32-devkit-v1", "board-esp32-devkit-c-v4", "board-esp32-s3-devkitc-1", "wokwi-pi-pico", "board-pi-pico-2w", "wokwi-buzzer", "wokwi-ds1307", "wokwi-resistor", "wokwi-breadboard-half"]) {
      expect(wokwiPart(type), type).toBeUndefined();
    }
    expect(unmappedReason("board-esp32-devkit-c-v4")).toBe("esp32");
    expect(unmappedReason("wokwi-esp32-devkit-v1")).toBe("esp32");
    expect(unmappedReason("wokwi-pi-pico")).toBe("other-pico");
    expect(unmappedReason("board-pi-pico-2w")).toBe("other-pico");
    expect(unmappedReason("wokwi-resistor")).toBe("resistor");
    expect(unmappedReason("wokwi-breadboard-half")).toBe("breadboard");
    expect(unmappedReason("wokwi-logic-analyzer")).toBe("no-counterpart");
  });

  it("holds the variant rules", () => {
    const lcd = wokwiPart("wokwi-lcd1602")!;
    expect(lcd.accept!({ pins: "i2c" })).toEqual({ ok: true });
    expect(lcd.accept!({})).toEqual({ ok: false, reason: "lcd-parallel" });
    expect(lcd.accept!({ pins: "full" })).toEqual({ ok: false, reason: "lcd-parallel" });
    const step = wokwiPart("wokwi-stepper-motor")!;
    expect(step.accept!({ size: "17" })).toEqual({ ok: true });
    expect(step.accept!({})).toEqual({ ok: false, reason: "stepper-size" });
    expect(step.accept!({ size: "23" })).toEqual({ ok: false, reason: "stepper-size" });
    const matrix = wokwiPart("wokwi-max7219-matrix")!;
    expect(matrix.accept!({})).toEqual({ ok: true });
    expect(matrix.accept!({ chain: "4" })).toEqual({ ok: false, reason: "matrix-chain" });
  });

  it("reads attributes as text only where they are text or numbers", () => {
    expect(attrText({ a: "x", b: 3, c: {}, d: null }, "a")).toBe("x");
    expect(attrText({ b: 3 }, "b")).toBe("3");
    expect(attrText({ c: {} }, "c")).toBeUndefined();
    expect(attrText({}, "toString")).toBeUndefined();
    expect(attrText({}, "__proto__")).toBeUndefined();
  });
});
