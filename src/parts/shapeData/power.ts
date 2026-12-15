import type { Feature, PartShape } from "../shapes";

// R205: the shapes of the two Pololu regulators, the MAX17048 fuel gauge and
// the HUSB238 PD breakout. Each size is the maker's; every place on the board
// is read from its photos and is an estimate.
const T = 1.0; // Estimated PCB thickness (Pololu's boards are thin).
const T_ADA = 1.6;
const S9V11F5 = "https://www.pololu.com/product/2836";
const S9V11F3S5 = "https://www.pololu.com/product/2872";
const GAUGE_SHOP = "https://www.adafruit.com/product/5580";
const GAUGE_DS = "https://cdn.sparkfun.com/assets/3/e/b/0/b/MAX17048-MAX17049_Datasheet.pdf";
const PD_SHOP = "https://www.adafruit.com/product/5807";

const pad = (source: string, x: number, y: number, z: number): Feature => ({
  kind: "cylinder", source, estimate: true, x, y, z, diameter: 1.7, h: 0.15, axis: "z", finish: "metal",
});

export const POWER_SHAPES: Record<string, PartShape> = {
  "pololu-s9v11f5": {
    // "0.3″ × 0.45″ × 0.15″ (7.6 × 11.4 × 3.8 mm)" (Pololu). VIN, GND and VOUT are three holes at 0.1" along one edge.
    size: { source: S9V11F5, w: 11.4, d: 7.6, h: 3.8 },
    features: [
      { kind: "pcb", source: S9V11F5, x: 0, y: 0, w: 11.4, d: 7.6, t: T, finish: "pcb-green" },
      { kind: "chip", source: S9V11F5, estimate: true, x: 2.2, y: 2.3, z: T, w: 3, d: 3, h: 0.9, package: "qfn", pins: 10 }, // the TI buck-boost chip: its size and place are read from the photo
      { kind: "box", source: S9V11F5, estimate: true, x: 5.9, y: 4.6, z: T, w: 2.2, d: 2.2, h: 1.6, finish: "beige" }, // output capacitors: sizes and places from the photo
      { kind: "box", source: S9V11F5, estimate: true, x: 5.6, y: 0.8, z: T, w: 2.4, d: 2, h: 1.6, finish: "beige" },
      ...[1.26, 3.8, 6.34].map((y) => pad(S9V11F5, 10, y, T)),
    ],
  },
  "pololu-s9v11f3s5": {
    // "0.5″ × 0.6″ × 0.17″ (12.7 × 15.3 × 4.3 mm)" (Pololu). The five connections are holes at 0.1" along one edge, and SEL is a sixth beside them.
    size: { source: S9V11F3S5, w: 12.7, d: 15.3, h: 4.3 },
    features: [
      { kind: "pcb", source: S9V11F3S5, x: 0, y: 0, w: 12.7, d: 15.3, t: T, finish: "pcb-green" },
      { kind: "chip", source: S9V11F3S5, estimate: true, x: 3, y: 6, z: T, w: 4.2, d: 4.2, h: 1.2, package: "qfn", pins: 12 }, // the inductor sits on the chip in the photo; the chip's place and size are estimates
      { kind: "box", source: S9V11F3S5, estimate: true, x: 2, y: 5, z: T, w: 6, d: 6, h: 3.3, finish: "graphite" }, // inductor
      ...[1.4, 3.94, 6.48, 9.02, 11.56].map((y) => pad(S9V11F3S5, 11.2, y, T)),
    ],
  },
  "max17048-fuel-gauge": {
    // "25.7mm x 20.3mm x 7.2mm" (Adafruit). The chip is a 2 x 2 mm 8-pin TDFN (datasheet); the rest of the places are read from the photos.
    size: { source: GAUGE_SHOP, w: 25.7, d: 20.3, h: 7.2 },
    features: [
      { kind: "pcb", source: GAUGE_SHOP, x: 0, y: 0, w: 25.7, d: 20.3, t: T_ADA, finish: "pcb-purple" },
      { kind: "chip", source: GAUGE_DS, estimate: true, x: 9, y: 9, z: T_ADA, w: 2, d: 2, h: 0.75, package: "qfn", pins: 8, label: "MAX17048" },
      { kind: "box", source: GAUGE_SHOP, estimate: true, x: 2, y: 12, z: T_ADA, w: 8, d: 5.7, h: 5.5, finish: "white" }, // JST-PH battery port: size from the part's type
      { kind: "box", source: GAUGE_SHOP, estimate: true, x: 14, y: 12, z: T_ADA, w: 8, d: 5.7, h: 5.5, finish: "white" },
      { kind: "header", source: GAUGE_SHOP, estimate: true, x: 3.8, y: 2.54, z: T_ADA, pins: 6, rows: 1, pitch: 2.54, along: "x", style: "male-down" },
      { kind: "led", source: GAUGE_SHOP, estimate: true, x: 21, y: 6, z: T_ADA, size: 1.6, colour: "green", pin: "power" },
    ],
  },
  "husb238-pd": {
    // "24.5mm x 20.2mm x 4.9mm" (Adafruit). The USB-C socket is at the top of the board; its size and the other places are read from the photos.
    size: { source: PD_SHOP, w: 24.5, d: 20.2, h: 4.9 },
    features: [
      { kind: "pcb", source: PD_SHOP, x: 0, y: 0, w: 24.5, d: 20.2, t: T_ADA, finish: "pcb-purple" },
      { kind: "box", source: PD_SHOP, estimate: true, x: 7.7, y: 13.5, z: T_ADA, w: 9, d: 7.3, h: 3.2, finish: "metal" }, // USB-C receptacle
      { kind: "chip", source: PD_SHOP, estimate: true, x: 10, y: 8, z: T_ADA, w: 3, d: 3, h: 0.8, package: "qfn", pins: 10, label: "HUSB238" },
      { kind: "box", source: PD_SHOP, estimate: true, x: 17, y: 2, z: T_ADA, w: 6, d: 5, h: 3.3, finish: "green", terminals: 2 }, // the terminal block
      { kind: "header", source: PD_SHOP, estimate: true, x: 2.5, y: 2.54, z: T_ADA, pins: 4, rows: 1, pitch: 2.54, along: "x", style: "male-down" },
    ],
  },
};
