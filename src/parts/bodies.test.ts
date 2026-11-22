import { describe, expect, it } from "vitest";
import { BODIES, bodyFeatures, placeIsSourced } from "./bodies";
import { getPart } from "./catalog";
import { defaultSettings, resolvePins } from "./types";
import { UNLISTED_PIN_LABEL } from "../sim/pinReadout";

describe("board bodies (R165)", () => {
  it("are the Uno, Nano, Pico 2 and the two ESP32 DevKitCs, and (R177) the Mega, the Pico W, the C3 and the Pi 4", () => {
    expect(Object.keys(BODIES).sort()).toEqual([
      "arduino-mega-2560-r3", "arduino-nano", "arduino-uno-r3", "esp32-c3-devkitm-1", "esp32-devkitc", "esp32-s3-devkitc-1", "pi-pico-2", "pi-pico-w", "raspberry-pi-4",
    ]);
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

  it("light an LED from a pin the board has (or one with no header pin: the Pico 2's GP25, the Pico W's wireless chip's), the power, or nothing", () => {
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

  it("pins the four boards of R177 to their documents", () => {
    const mega = BODIES["arduino-mega-2560-r3"];
    expect([mega.outline.length, mega.outline.width]).toEqual([101.6, 53.34]);
    expect(mega.holes.map((h) => [h.x, h.y, h.d])).toEqual([[13.97, 2.54, 3.2], [15.24, 50.8, 3.2], [90.17, 50.8, 3.2], [96.52, 2.54, 3.2], [66.04, 7.62, 3.2], [66.04, 35.56, 3.2]]);
    expect(mega.leds.find((l) => l.id === "l")).toMatchObject({ pin: "d13", x: 27.94, y: 42.164 });
    expect(mega.connectors.map((c) => [c.kind, c.edge, c.at, c.overhang])).toEqual([["usb-b", "left", 38.1, 6.34], ["dc-jack", "left", 7.8, 1.8]]);
    const picoW = BODIES["pi-pico-w"];
    expect([picoW.outline.length, picoW.outline.width, picoW.thickness.mm]).toEqual([51, 21, 1]);
    expect(picoW.holes.filter(placeIsSourced).map((h) => [h.x, h.y, h.d])).toEqual([[2, 4.8, 2.1], [2, 16.2, 2.1]]);
    // Its LED is the wireless chip's, which only Pin("LED") reaches: never GP25.
    expect(picoW.leds).toMatchObject([{ id: "led", pin: "wl-gpio0", x: 4.8, y: 4.8 }]);
    const c3 = BODIES["esp32-c3-devkitm-1"];
    expect([c3.outline.length, c3.outline.width]).toEqual([38.91, 25.4]);
    expect(c3.holes).toEqual([]);
    expect(c3.beyond).toMatchObject([{ edge: "right", mm: 5.35, from: 6.1, to: 19.3 }]);
    expect(c3.buttons.map((b) => [b.label, b.x, b.y])).toEqual([["Boot", 3.175, 20.3], ["RST", 3.175, 5.095]]);
    const pi4 = BODIES["raspberry-pi-4"];
    expect([pi4.outline.length, pi4.outline.width]).toEqual([85, 56]);
    expect(pi4.holes.map((h) => [h.x, h.y, h.d])).toEqual([[3.5, 3.5, 2.7], [3.5, 52.5, 2.7], [61.5, 3.5, 2.7], [61.5, 52.5, 2.7]]);
    // The drawing's own chain along the bottom edge (11.2, 26.0, 39.5, 54.0) and up the right one (9, 27, 45.75), with its Z figures.
    expect(pi4.connectors.map((c) => [c.id, c.edge, c.at, c.height])).toEqual([
      ["power", "bottom", 11.2, 3.2], ["hdmi0", "bottom", 26, 3], ["hdmi1", "bottom", 39.5, 3], ["av", "bottom", 54, 6],
      ["usb2", "right", 9, 16], ["usb3", "right", 27, 16], ["ethernet", "right", 45.75, 13.5], ["sd", "left", 28.01, 2],
    ]);
    expect(pi4.leds.map((l) => [l.id, l.pin])).toEqual([["pwr", "power"], ["act", ""]]);
  });

  it("marks what no document gives as an estimate", () => {
    // No Arduino or Espressif document gives a height, nor the Uno's thickness. Raspberry Pi's 3D model of the
    // Pico W and its drawing of the Pi 4 (the "Z=" figures) do give heights (R177).
    const heightsGiven = ["pi-pico-w", "raspberry-pi-4"];
    for (const [id, b] of Object.entries(BODIES)) {
      expect(b.below.estimate, id).toBe(true);
      if (heightsGiven.includes(id)) continue;
      expect(b.above.estimate, id).toBe(true);
      for (const c of b.connectors) expect(c.estimate, `${id} ${c.id}`).toBe(true);
    }
    expect(BODIES["pi-pico-w"].above).toEqual({ mm: 2.69, source: "https://datasheets.raspberrypi.com/picow/PicoW-step.zip" });
    expect(BODIES["raspberry-pi-4"].above).toEqual({ mm: 16, source: "https://datasheets.raspberrypi.com/rpi4/raspberry-pi-4-mechanical-drawing.pdf" });
    // The Pi 4's microSD socket is under the board, and how far it hangs there is in no document.
    expect(BODIES["raspberry-pi-4"].connectors.filter((c) => c.estimate).map((c) => [c.id, c.under])).toEqual([["sd", true]]);
    expect(BODIES["raspberry-pi-4"].thickness.estimate).toBe(true);
    expect(BODIES["arduino-mega-2560-r3"].thickness.estimate).toBe(true);
    expect(BODIES["arduino-uno-r3"].thickness.estimate).toBe(true);
    // The far pair of the Pico 2's holes is scaled off its drawing.
    expect(BODIES["pi-pico-2"].holes.filter((h) => h.estimate)).toHaveLength(2);
  });
});
