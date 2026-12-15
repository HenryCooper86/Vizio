// Where each pin is on a part's shape (R182). This is pin data: a wire in the
// Picture view lands where these say, so every mapping is held to the part's
// own pins, and a few spots are held to the documents they were read from.
import { describe, expect, it } from "vitest";
import { getPart } from "./catalog";
import { SHAPES } from "./shapeData";
import { headerSpot, pinSpots, type Feature } from "./shapes";
import { resolvePins, type PartDef, type SettingDef, type SettingValues } from "./types";

/** Every combination of a part's setting values, as catalog.snapshot.test.ts enumerates them. */
function settingCombos(part: PartDef): SettingValues[] {
  const values = (s: SettingDef): (boolean | number | string)[] =>
    s.type === "boolean" ? [false, true] : s.type === "choice" ? s.options.map((o) => o.value) : [...new Set([s.min, s.default, s.max])];
  let combos: SettingValues[] = [{}];
  for (const s of part.settings ?? []) combos = combos.flatMap((c) => values(s).map((v) => ({ ...c, [s.id]: v })));
  return combos;
}

type Mapped = { id: string; positions: number; ids: readonly (string | null)[] };

function mappings(features: Feature[]): Mapped[] {
  const out: Mapped[] = [];
  features.forEach((f, i) => {
    if (f.kind === "header" && f.pinIds) out.push({ id: `header ${i}`, positions: f.pins * f.rows, ids: f.pinIds });
    if (f.kind === "pcb" && f.platedIds) out.push({ id: `plated holes ${i}`, positions: f.plated?.length ?? 0, ids: f.platedIds });
  });
  return out;
}

describe("pin spots on the parts' shapes (R182)", () => {
  it("name only real pins of the part, each once, and never more than the header has", () => {
    let mapped = 0;
    for (const [type, shape] of Object.entries(SHAPES)) {
      const def = getPart(type)!;
      const real = new Set(settingCombos(def).flatMap((c) => resolvePins(def, c).map((p) => p.id)));
      const seen = new Set<string>();
      for (const m of mappings(shape.features)) {
        expect(m.ids.length, `${type} ${m.id}: longer than its header`).toBeLessThanOrEqual(m.positions);
        for (const id of m.ids) {
          if (id === null) continue;
          expect(real.has(id), `${type}: ${id} is not one of its pins`).toBe(true);
          expect(seen.has(id), `${type}: ${id} is mapped twice`).toBe(false);
          seen.add(id);
          mapped++;
        }
      }
      // A mapping is the whole header's: a short one would leave pins unsaid by mistake.
      for (const m of mappings(shape.features)) expect(m.ids.length, `${type} ${m.id}`).toBe(m.positions);
    }
    expect(mapped).toBeGreaterThan(300);
  });

  it("put every spot on the part", () => {
    for (const [type, shape] of Object.entries(SHAPES)) {
      for (const [id, s] of pinSpots(shape)) {
        expect(s.x >= -1 && s.x <= shape.size.w + 7 && s.y >= -1 && s.y <= shape.size.d + 1, `${type} ${id} at ${s.x},${s.y}`).toBe(true);
        expect(Math.abs(s.out[0]) + Math.abs(s.out[1]), `${type} ${id}`).toBe(1);
      }
    }
  });

  it("number a header from its first pin, then its next row", () => {
    const f = { kind: "header", x: 10, y: 20, z: 0, pins: 3, rows: 2, pitch: 2.54, along: "y", style: "male-up", source: "x" } as const;
    expect(headerSpot(f, 0)).toEqual([10, 20]);
    expect(headerSpot(f, 2)).toEqual([10, 20 + 2 * 2.54]);
    expect(headerSpot(f, 3)).toEqual([12.54, 20]);
  });

  const at = (type: string, pin: string) => {
    const s = pinSpots(SHAPES[type]).get(pin);
    return s ? [Math.round(s.x * 100) / 100, Math.round(s.y * 100) / 100] : null;
  };

  it("match the makers' board files on the Arduino boards", () => {
    // UNO-TH_Rev3e.brd: SCK (D13) on IOH pad 6 at (28.96, 50.8), IO0 at (63.5, 50.8), RESET at (33.02, 2.54), AD0 at (50.8, 2.54).
    expect(at("arduino-uno-r3", "d13")).toEqual([28.96, 50.8]);
    expect(at("arduino-uno-r3", "d0")).toEqual([63.5, 50.8]);
    expect(at("arduino-uno-r3", "reset")).toEqual([33.02, 2.54]);
    expect(at("arduino-uno-r3", "a0")).toEqual([50.8, 2.54]);
    // NanoV3.3.brd: D1/TX on J1 pad 1 at (39.37, 16.51), D13/SCK on J2 pad 15 at (3.81, 1.27), VIN at (39.37, 1.27).
    expect(at("arduino-nano", "d1")).toEqual([39.37, 16.51]);
    expect(at("arduino-nano", "d13")).toEqual([3.81, 1.27]);
    expect(at("arduino-nano", "vin")).toEqual([39.37, 1.27]);
    // MEGA2560_Rev3e.brd: PA0 (D22) at (93.98, 48.26), PA1 (D23) at (96.52, 48.26), PB0 (D53) at (96.52, 10.16), SCL (D21) at (86.36, 50.8).
    expect(at("arduino-mega-2560-r3", "d22")).toEqual([93.98, 48.26]);
    expect(at("arduino-mega-2560-r3", "d23")).toEqual([96.52, 48.26]);
    expect(at("arduino-mega-2560-r3", "d53")).toEqual([96.52, 10.16]);
    expect(at("arduino-mega-2560-r3", "d21")).toEqual([86.36, 50.8]);
  });

  it("put pin 1 of a Raspberry Pi's header at the low-x end of the inner row, pin 2 beside it on the edge", () => {
    for (const type of ["raspberry-pi-5", "raspberry-pi-4"]) {
      expect(at(type, "pin1"), type).toEqual([8.37, 51.23]);
      expect(at(type, "pin2"), type).toEqual([8.37, 53.77]);
      expect(at(type, "pin40"), type).toEqual([56.63, 53.77]);
    }
  });

  it("put the Pico's pin 1 beside the USB socket and pin 40 across from it", () => {
    for (const type of ["pi-pico-2", "pi-pico-w"]) {
      expect(at(type, "pin1"), type).toEqual([1.37, 1.61]);
      expect(at(type, "pin20"), type).toEqual([49.63, 1.61]);
      expect(at(type, "pin21"), type).toEqual([49.63, 19.39]);
      expect(at(type, "pin40"), type).toEqual([1.37, 19.39]);
    }
  });

  it("put an ESP32 board's pin 1 of each header at the antenna end", () => {
    expect(at("esp32-devkitc", "3v3")).toEqual([1.29 + 18 * 2.54, 26.64].map((v) => Math.round(v * 100) / 100));
    expect(at("esp32-devkitc", "5v")).toEqual([1.29, 26.64]);
    expect(at("esp32-devkitc", "gpio6")).toEqual([1.29, 1.3]);
    expect(at("esp32-s3-devkitc-1", "3v3_1")).toEqual([61.3, 24.13]);
    expect(at("esp32-s3-devkitc-1", "gnd2")).toEqual([61.3, 1.27]);
    expect(at("esp32-c3-devkitm-1", "gnd1")).toEqual([36.83, 24.13]);
    expect(at("esp32-c3-devkitm-1", "gpio21")).toEqual([34.29, 1.27]);
  });

  it("match Adafruit's board files on the MAX17048 and HUSB238 breakouts (R207)", () => {
    // Adafruit-MAX17048-PCB: JP1 1X06 at (12.7, 2.54), VIN, GND, SCL, SDA, INT, QStart at x 6.35 to 19.05.
    expect(at("max17048-fuel-gauge", "vin")).toEqual([6.35, 2.54]);
    expect(at("max17048-fuel-gauge", "scl")).toEqual([11.43, 2.54]);
    expect(at("max17048-fuel-gauge", "qstart")).toEqual([19.05, 2.54]);
    // Adafruit-USB-Type-C-Power-Delivery-Dummy-Breakout-PCB: JP3 SDA, SCL, V+ at x 2.54, 5.08, 7.62; JP4 GND at x 12.7 (D- and D+ are not pins here); y 2.54.
    expect(at("husb238-pd", "sda")).toEqual([2.54, 2.54]);
    expect(at("husb238-pd", "scl")).toEqual([5.08, 2.54]);
    expect(at("husb238-pd", "vplus")).toEqual([7.62, 2.54]);
    expect(at("husb238-pd", "gnd")).toEqual([12.7, 2.54]);
  });

  it("leave unmapped what no document places", () => {
    // The RDK boards' header row order is an assumption in their shapes; the Nano's ICSP and the A4988's rows are unsaid.
    for (const type of ["rdk-x5", "rdk-x3", "rdk-s100", "rdk-x3-module", "a4988", "drv8825"]) expect(pinSpots(SHAPES[type]).size, type).toBe(0);
    // The OLED's VCC and GND swap between makers.
    expect(at("ssd1306-oled-i2c", "vcc")).toBeNull();
    expect(at("ssd1306-oled-i2c", "scl")).not.toBeNull();
  });
});
