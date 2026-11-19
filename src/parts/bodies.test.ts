import { describe, expect, it } from "vitest";
import { BODIES, bodyFeatures, placeIsSourced } from "./bodies";
import { getPart } from "./catalog";
import { defaultSettings, resolvePins } from "./types";
import { UNLISTED_PIN_LABEL } from "../sim/pinReadout";

describe("board bodies (R165)", () => {
  it("are the four boards asked for: Uno, Nano, Pico 2 and the two ESP32 DevKitCs", () => {
    expect(Object.keys(BODIES).sort()).toEqual(["arduino-nano", "arduino-uno-r3", "esp32-devkitc", "esp32-s3-devkitc-1", "pi-pico-2"]);
    for (const id of Object.keys(BODIES)) expect(getPart(id)?.category, id).toBe("Boards");
  });

  it("take every feature from one of the part's sources", () => {
    for (const [id, body] of Object.entries(BODIES)) {
      const sources = getPart(id)!.sources;
      for (const f of bodyFeatures(body)) expect(sources, id).toContain(f.source);
    }
  });

  it("keep holes, buttons and LEDs on the board and connectors on an edge", () => {
    for (const [id, b] of Object.entries(BODIES)) {
      const { length: L, width: W } = b.outline;
      for (const f of [...b.holes, ...b.buttons, ...b.leds]) {
        expect(f.x, id).toBeGreaterThan(0);
        expect(f.x, id).toBeLessThan(L);
        expect(f.y, id).toBeGreaterThan(0);
        expect(f.y, id).toBeLessThan(W);
      }
      for (const c of b.connectors) {
        const span = c.edge === "left" || c.edge === "right" ? W : L;
        expect(c.at - c.width / 2, `${id} ${c.id}`).toBeGreaterThanOrEqual(0);
        expect(c.at + c.width / 2, `${id} ${c.id}`).toBeLessThanOrEqual(span);
      }
      if (b.outline.points) for (const [x, y] of b.outline.points) expect(x >= 0 && x <= L && y >= 0 && y <= W, id).toBe(true);
    }
  });

  it("light an LED from a pin the board has (or the Pico 2's GP25, which has no header pin), the power, or nothing", () => {
    for (const [id, b] of Object.entries(BODIES)) {
      const def = getPart(id)!;
      const pins = new Set(resolvePins(def, defaultSettings(def)).map((p) => p.id));
      for (const led of b.leds) {
        if (led.pin === "power" || led.pin === "") continue;
        expect(pins.has(led.pin) || led.pin in UNLISTED_PIN_LABEL, `${id} ${led.id}`).toBe(true);
      }
    }
  });

  it("pins the figures read from the documents", () => {
    const uno = BODIES["arduino-uno-r3"];
    expect([uno.outline.length, uno.outline.width]).toEqual([68.58, 53.34]);
    expect(uno.holes.map((h) => [h.x, h.y, h.d])).toEqual([[13.97, 2.54, 3.2], [15.24, 50.8, 3.2], [66.04, 7.62, 3.2], [66.04, 35.56, 3.2]]);
    expect(uno.leds.find((l) => l.id === "l")).toMatchObject({ pin: "d13", x: 27.94, y: 42.164 });
    const pico = BODIES["pi-pico-2"];
    expect([pico.outline.length, pico.outline.width, pico.thickness.mm]).toEqual([51, 21, 1]);
    expect(pico.holes.filter(placeIsSourced).map((h) => [h.x, h.y, h.d])).toEqual([[2, 4.8, 2.1], [2, 16.2, 2.1]]);
    const nano = BODIES["arduino-nano"];
    expect([nano.outline.length, nano.outline.width, nano.thickness.mm]).toEqual([43.2, 18, 1.6]);
    expect(BODIES["esp32-devkitc"].holes).toEqual([]);
    expect(BODIES["esp32-devkitc"].beyond[0].mm).toBe(6.04);
    expect(BODIES["esp32-s3-devkitc-1"].outline.length).toBe(62.865);
  });

  it("marks what no document gives as an estimate", () => {
    // No Arduino or Espressif document gives a height, nor the Uno's thickness.
    for (const b of Object.values(BODIES)) {
      expect(b.above.estimate).toBe(true);
      expect(b.below.estimate).toBe(true);
      for (const c of b.connectors) expect(c.estimate).toBe(true);
    }
    expect(BODIES["arduino-uno-r3"].thickness.estimate).toBe(true);
    // The far pair of the Pico 2's holes is scaled off its drawing.
    expect(BODIES["pi-pico-2"].holes.filter((h) => h.estimate)).toHaveLength(2);
  });
});
