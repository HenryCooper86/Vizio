import type { Figure, PartDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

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
// "At 6VDC we measured 160mA @ 250 RPM no-load" (Adafruit); the page's
// Technical Details also print "Continuous No-Load Current: 150mA +/- 10%".
// Typical means running at the top of the rated range with a light load, and
// the printed no-load figure at 6 V is the closest the page gives (rulings R44).
const NO_LOAD: Figure = { value: 160, source: ADAFRUIT };

// "Rated Voltage: 3~6V"; "You can power these motors with 3VDC up to 6VDC" (Adafruit).
const RATED: Figure = { value: 6, source: ADAFRUIT };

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
  priceCny: estimatedCny(3, "TT马达 减速电机 黄色"),
  buy: searchBuy("TT马达 减速电机 黄色"),
  sources: [ADAFRUIT],
  motorMaxVolts: RATED,
  pins: [
    {
      id: "m1",
      label: "M+",
      kind: "motor-in",
      group: "motor",
      side: "left",
      drawMa: STALL,
      typicalMa: NO_LOAD,
      required: true,
    },
    {
      id: "m2",
      label: "M−",
      kind: "motor-in",
      group: "motor",
      side: "left",
      drawMa: STALL,
      typicalMa: NO_LOAD,
      required: true,
    },
  ],
};
