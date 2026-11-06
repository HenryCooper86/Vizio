import type { Figure, PartDef, PinDef } from "../types";
import { SEARCH_SHOP, estimatedCny, searchUrl } from "../shops";

// Adafruit's 4-channel BSS138 bidirectional level shifter (product 757).
const ADAFRUIT = "https://www.adafruit.com/product/757";
// SparkFun's hookup guide for the same design (BOB-12009), with the labels.
const GUIDE =
  "https://learn.sparkfun.com/tutorials/bi-directional-logic-level-converter-hookup-guide/all";

// "It works down to 1.8V on the low side, and up to 10V on the high side"
// (Adafruit). "The voltage supplied to the HV and GND inputs should be higher
// than that supplied to the LV side" (SparkFun).
const LV_MIN: Figure = { value: 1.8, source: ADAFRUIT };
const HV_MAX: Figure = { value: 10, source: ADAFRUIT };

// Estimate. Each channel has "10K pullups" on both sides (Adafruit). With
// every channel held low, HV draws 4 × 5 V / 10 kΩ = 2 mA at 5 V, and LV
// 4 × 3.3 V / 10 kΩ = 1.3 mA at 3.3 V. Other rail voltages scale with it.
const HV_DRAW: Figure = { value: 2, source: ADAFRUIT, estimate: true };
const LV_DRAW: Figure = { value: 1.3, source: ADAFRUIT, estimate: true };

// Estimate. The figures above assume all four channels held low at once. In
// use a bus is mostly high, and the pull-ups only conduct while a line is low,
// so we take one channel low at a time: a quarter of the figures above, 0.5 mA
// on HV at 5 V and 0.33 mA on LV at 3.3 V (rulings R51).
const HV_TYPICAL: Figure = { value: 0.5, source: ADAFRUIT, estimate: true };
const LV_TYPICAL: Figure = { value: 0.33, source: ADAFRUIT, estimate: true };

function channel(side: "hv" | "lv", n: number): PinDef {
  return {
    id: `${side}${n}`,
    label: `${side.toUpperCase()}${n}`,
    kind: "shifted",
    group: side,
    side: side === "hv" ? "right" : "left",
    logic: { followsPin: side },
  };
}

export const levelShifterBss138: PartDef = {
  id: "level-shifter-bss138",
  name: "Logic level shifter (4-channel)",
  category: "Helpers",
  description:
    "The 4-channel bidirectional logic level converter with BSS138 MOSFETs and 10 kΩ pull-ups (Adafruit 757 / SparkFun BOB-12009 style). Connects 5 V parts to 3.3 V boards safely: HV to the 5 V side, LV to the 3.3 V side.",
  keywords: [
    "level shifter",
    "level converter",
    "logic level",
    "bss138",
    "bidirectional",
    "3.3v",
    "5v",
    "voltage translator",
  ],
  priceUsd: 3,
  priceCny: estimatedCny(3, "4路 双向电平转换模块 5V 3.3V"),
  buy: { url: searchUrl("4路 双向电平转换模块 5V 3.3V"), shop: SEARCH_SHOP },
  sources: [ADAFRUIT, GUIDE],
  ties: [["gnd1", "gnd2"]],
  // LV side on the left (LV1, LV2, LV, GND, LV3, LV4), HV side on the right.
  pins: [
    channel("lv", 1),
    channel("lv", 2),
    {
      id: "lv",
      label: "LV",
      kind: "power-in",
      group: "lv",
      side: "left",
      minInVolts: LV_MIN,
      drawMa: LV_DRAW,
      typicalMa: LV_TYPICAL,
      required: true,
    },
    {
      id: "gnd2",
      label: "GND",
      kind: "ground",
      group: "lv",
      side: "left",
      required: true,
    },
    channel("lv", 3),
    channel("lv", 4),
    channel("hv", 1),
    channel("hv", 2),
    {
      id: "hv",
      label: "HV",
      kind: "power-in",
      group: "hv",
      side: "right",
      maxInVolts: HV_MAX,
      drawMa: HV_DRAW,
      typicalMa: HV_TYPICAL,
      required: true,
    },
    {
      id: "gnd1",
      label: "GND",
      kind: "ground",
      group: "hv",
      side: "right",
      required: true,
    },
    channel("hv", 3),
    channel("hv", 4),
  ],
};
