import type { Figure, PartDef } from "../types";
import { SEARCH_SHOP, estimatedCny, searchUrl } from "../shops";

// ShillehTek's manual for the 4-pin TCRT5000 + LM393 line sensor module.
const MANUAL =
  "https://shillehtek.com/blogs/shillehtek-product-manuals/tcrt5000-ir-reflective-line-follower-sensor-for-arduino-robot-manual";

// "3.3V - 5V DC" and "~20 mA" (manual).
const VCC_MIN: Figure = { value: 3.3, source: MANUAL };
const VCC_MAX: Figure = { value: 5, source: MANUAL };
const VCC_DRAW: Figure = { value: 20, source: MANUAL };
// "~20 mA" is the only operating figure the manual prints, so it is also the
// typical one (rulings R49).
const VCC_TYPICAL: Figure = { value: 20, source: MANUAL };

export const tcrt5000: PartDef = {
  id: "tcrt5000",
  name: "TCRT5000 IR line sensor",
  category: "Sensors",
  description:
    "The 4-pin TCRT5000 infrared line sensor module with an LM393 comparator and a threshold trimmer (VCC, GND, DO, AO), for 3.3–5 V. Its outputs swing up to VCC.",
  keywords: [
    "tcrt5000",
    "ir",
    "infrared",
    "line sensor",
    "line follower",
    "tracking",
    "reflective",
    "lm393",
  ],
  priceUsd: 2,
  priceCny: estimatedCny(2, "TCRT5000 红外循迹模块"),
  buy: { url: searchUrl("TCRT5000 红外循迹模块"), shop: SEARCH_SHOP },
  sources: [MANUAL],
  pins: [
    {
      id: "vcc",
      label: "VCC",
      kind: "power-in",
      group: "header",
      side: "bottom",
      minInVolts: VCC_MIN,
      maxInVolts: VCC_MAX,
      drawMa: VCC_DRAW,
      typicalMa: VCC_TYPICAL,
      required: true,
    },
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "header",
      side: "bottom",
      required: true,
    },
    // DO: "HIGH/LOW based on trim pot threshold" (manual), from the LM393
    // with a pull-up to VCC.
    {
      id: "do",
      label: "DO",
      kind: "output",
      group: "header",
      side: "bottom",
      logic: { followsPin: "vcc" },
      required: true,
    },
    // AO: "~0V (light surface) to ~VCC (dark surface)" (manual). Optional;
    // reading it needs an analog pin.
    {
      id: "ao",
      label: "AO",
      kind: "output",
      group: "header",
      side: "bottom",
      logic: { followsPin: "vcc" },
      analogOut: true,
    },
  ],
};
