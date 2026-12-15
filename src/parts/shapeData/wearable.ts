import type { Feature, PartShape } from "../shapes";

// R200: the shapes of the head-tracking, power and light-ring parts.
const T = 1.6; // Estimated PCB thickness.
const BNO_SHOP = "https://www.adafruit.com/product/4754";
const BNO_DS = "https://www.ceva-ip.com/wp-content/uploads/BNO080_085-Datasheet.pdf";
const CELL = "https://www.adafruit.com/product/258";
const TP_MODULE = "https://www.teachmemicro.com/tp4056-charging-module-pinout-wiring-charging-current-and-arduino-use/";
const TP4056 = "https://dlnmh9ip6v2uc.cloudfront.net/datasheets/Prototyping/TP4056.pdf";
const MT_MODULE = "https://components101.com/modules/mt3608-2a-dc-dc-step-up-power-module";
const MT3608 =
  "https://e2e.ti.com/cfs-file/__key/communityserver-discussions-components-files/196/4012002220_2D004753D358_IC_5B00_MT3608_2C00_SMD_2C00_SOT23_2D00_6L_2C00_AEROSEMI_5D00_.pdf";
const RING = "https://www.adafruit.com/product/1463";
const WS2812B = "https://cdn-shop.adafruit.com/datasheets/WS2812B.pdf";

// The ring: "44.5 mm outer diameter, 31.7 mm inner diameter, 6.7 mm thick"
// (Adafruit). A circle of 48 points for the board; sixteen LEDs on the circle
// half way between the two edges.
const R_OUT = 44.5 / 2;
const R_IN = 31.7 / 2;
const R_LED = (R_OUT + R_IN) / 2;
const ringOutline: [number, number][] = Array.from({ length: 48 }, (_, i): [number, number] => {
  const a = (i / 48) * 2 * Math.PI;
  return [R_OUT + R_OUT * Math.cos(a), R_OUT + R_OUT * Math.sin(a)];
});
const ringLeds: Feature[] = Array.from({ length: 16 }, (_, i): Feature => {
  const a = (i / 16) * 2 * Math.PI;
  return { kind: "led", x: R_OUT + R_LED * Math.cos(a), y: R_OUT + R_LED * Math.sin(a), z: T, size: 5, colour: "rgb", pin: "din", source: WS2812B, estimate: true }; // 5050 package; the first LED's place and the direction round are not printed
});

export const WEARABLE_SHAPES: Record<string, PartShape> = {
  bno085: {
    // "25.6 x 22.7 x 4.6 mm" (Adafruit product page). No drawing places anything on the board.
    size: { source: BNO_SHOP, w: 25.6, d: 22.7, h: 4.6 },
    features: [
      { kind: "pcb", source: BNO_SHOP, estimate: true, x: 0, y: 0, w: 25.6, d: 22.7, t: T, finish: "pcb-purple" }, // outline printed; thickness and mounting holes not
      // BNO085 28-pin LGA, 5.2 x 3.8 x 1.1 mm (datasheet, packaging); place estimated.
      { kind: "chip", source: BNO_DS, estimate: true, x: 10, y: 9, z: T, w: 5.2, d: 3.8, h: 1.1, package: "module", pins: 28, label: "BNO085" },
      // "a 12-pin header" (the product page's picture captions): its layout is not printed, so two rows of six along the bottom edge are a look, and no pin is placed.
      { kind: "header", source: BNO_SHOP, estimate: true, x: 6.2, y: 2.54, z: T, pins: 6, rows: 2, pitch: 2.54, along: "x", style: "male-down" },
    ],
  },
  "lipo-1s": {
    // "34mm x 62mm x 5mm" and a pre-attached 2-pin JST-PH (Adafruit product 258).
    size: { source: CELL, w: 62 + 20, d: 34, h: 5 },
    features: [
      { kind: "box", source: CELL, x: 0, y: 0, z: 0, w: 62, d: 34, h: 5, finish: "grey" },
      { kind: "box", source: CELL, estimate: true, x: 6, y: 4, z: 5, w: 50, d: 26, h: 0.08, finish: "white" }, // label sticker: a look
      { kind: "text", source: CELL, estimate: true, x: 31, y: 17, z: 5.1, w: 36, text: "3.7V 1200mAh", finish: "black" },
      { kind: "cylinder", source: CELL, estimate: true, x: 62, y: 15.5, z: 2.5, diameter: 1.6, h: 14, axis: "x", finish: "red" }, // leads: length not printed
      { kind: "cylinder", source: CELL, estimate: true, x: 62, y: 18.5, z: 2.5, diameter: 1.6, h: 14, axis: "x", finish: "black" },
      { kind: "box", source: CELL, estimate: true, x: 76, y: 14, z: 0.5, w: 6, d: 6, h: 4, finish: "white" }, // JST-PH housing: size not printed
    ],
  },
  "tp4056-module": {
    // No document gives this module's size: 26 x 17 mm is read from the usual board; every place is estimated.
    size: { source: TP_MODULE, estimate: true, w: 26, d: 17, h: 4.5 },
    features: [
      { kind: "pcb", source: TP_MODULE, estimate: true, x: 0, y: 0, w: 26, d: 17, t: T, finish: "pcb-blue" },
      { kind: "chip", source: TP4056, estimate: true, x: 11, y: 11, z: T, w: 4.9, d: 3.9, h: 1.5, package: "soic", pins: 8, label: "TP4056" }, // SOP-8
      { kind: "chip", source: TP_MODULE, estimate: true, x: 17, y: 11, z: T, w: 2.9, d: 1.6, h: 1.1, package: "sot", pins: 6, label: "DW01A" },
      { kind: "chip", source: TP_MODULE, estimate: true, x: 20, y: 6, z: T, w: 4.9, d: 3.9, h: 1.5, package: "soic", pins: 8, label: "8205A" },
      { kind: "box", source: TP_MODULE, estimate: true, x: -1, y: 4.5, z: T, w: 7.5, d: 8.4, h: 3, finish: "metal" }, // USB socket on the input end
      { kind: "led", source: TP_MODULE, estimate: true, x: 9, y: 4, z: T, size: 1.6, colour: "red", pin: "power" },
      { kind: "led", source: TP_MODULE, estimate: true, x: 12, y: 4, z: T, size: 1.6, colour: "green", pin: "power" },
      ...[[1.5, 1.5], [1.5, 15.5], [24.5, 1.5], [24.5, 15.5], [24.5, 8.5], [1.5, 8.5]].map(([x, y]): Feature => ({
        kind: "cylinder", source: TP_MODULE, estimate: true, x, y, z: T, diameter: 2.4, h: 0.15, axis: "z", finish: "metal",
      })), // the six pads
    ],
  },
  mt3608: {
    // "37.2 mm x 17.2 mm x 14.0 mm" (Components101); the parts on it are estimated from the photo, as on the LM2596.
    size: { source: MT_MODULE, w: 37.2, d: 17.2, h: 14 },
    features: [
      { kind: "pcb", source: MT_MODULE, estimate: true, x: 0, y: 0, w: 37.2, d: 17.2, t: T, finish: "pcb-blue" },
      { kind: "chip", source: MT3608, estimate: true, x: 11, y: 4, z: T, w: 2.9, d: 1.6, h: 1.1, package: "sot", pins: 6, label: "MT3608" }, // SOT23-6
      { kind: "box", source: MT_MODULE, estimate: true, x: 17, y: 8, z: T, w: 5, d: 5, h: 2.5, finish: "black" }, // inductor
      { kind: "box", source: MT_MODULE, estimate: true, x: 25, y: 9, z: T, w: 9, d: 4.8, h: 8.4, finish: "blue" }, // trimmer
      { kind: "cylinder", source: MT_MODULE, estimate: true, x: 6, y: 11.5, z: T, diameter: 6.3, h: 14 - T, axis: "z", finish: "black", cap: "vent" }, // the 14 mm height is a capacitor
      ...[[2, 3], [2, 14], [35, 3], [35, 14]].map(([x, y]): Feature => ({
        kind: "cylinder", source: MT_MODULE, estimate: true, x, y, z: T, diameter: 2.4, h: 0.15, axis: "z", finish: "metal",
      })),
    ],
  },
  "neopixel-ring-16": {
    // "44.5 mm outer diameter, 31.7 mm inner diameter, 6.7 mm thick" (Adafruit).
    size: { source: RING, w: 44.5, d: 44.5, h: 6.7 },
    features: [
      { kind: "pcb", source: RING, x: 0, y: 0, w: 44.5, d: 44.5, t: T, finish: "pcb-black", outline: ringOutline, holes: [[R_OUT, R_OUT, 31.7]] },
      ...ringLeds,
    ],
  },
};
