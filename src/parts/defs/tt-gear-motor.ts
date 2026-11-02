import type { Figure, PartDef } from "../types";

// Adafruit's listing for the common yellow TT gearbox motor (product 3777).
const ADAFRUIT = "https://www.adafruit.com/product/3777";

// "Rated Voltage: 3~6V" (Adafruit). Adafruit's bench measurements put the
// stall current at about 1.1 A at 3 V, 1.2 A at 4.5 V and 1.5 A at 6 V. That
// stall current is why a motor can't run from a board pin and needs a driver.
// Estimate. Each terminal carries the stall figure at the top of the rated
// range (1.5 A at 6 V, a bench measurement, not a datasheet maximum). It is
// used only when a terminal sits on a board's own pins; motor current isn't
// passed through drivers in v1 (R6).
const STALL: Figure = { value: 1500, source: ADAFRUIT, estimate: true };
export const ttGearMotor: PartDef = {
  id: "tt-gear-motor",
  name: "TT gear motor",
  category: "Motors",
  description:
    "The common yellow plastic TT gearbox DC motor (about 1:48), rated 3–6 V. It can draw up to about 1.5 A when stalled, so it needs a motor driver.",
  keywords: [
    "tt",
    "dc motor",
    "gear motor",
    "gearbox",
    "yellow",
    "wheel",
    "robot car",
  ],
  priceUsd: 3,
  sources: [ADAFRUIT],
  pins: [
    {
      id: "m1",
      label: "M+",
      kind: "motor-in",
      group: "motor",
      side: "left",
      drawMa: STALL,
      required: true,
    },
    {
      id: "m2",
      label: "M−",
      kind: "motor-in",
      group: "motor",
      side: "left",
      drawMa: STALL,
      required: true,
    },
  ],
};
