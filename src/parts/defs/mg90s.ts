import type { Figure, PartDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Tower Pro's own MG90S product page (specifications, dimensions, weight).
const TOWERPRO = "https://www.towerpro.com.tw/product/mg90s-3/";
// A distributor's copy of the MG90S data sheet ("MG90S servo, Metal gear with
// one bearing"), which prints the voltage range.
const DATASHEET = "https://www.electronicoscaldas.com/datasheet/MG90S_Tower-Pro.pdf";
// ProtoSupplies' MG90S page, with measured currents and the wire colours.
const PROTOSUPPLIES =
  "https://protosupplies.com/product/servo-motor-micro-mg90s/";

// "Operating voltage: 4.8 V - 6.0 V" (data sheet). Tower Pro's own page prints
// only "Operating voltage: 4.8V", so its range comes from the data sheet; its
// stall torque row also quotes "2.2kg/cm (6.6V)", but the 6 V top is the one
// both the data sheet and ProtoSupplies ("4.8-6 VDC") print.
const MIN_IN: Figure = { value: 4.8, source: DATASHEET };
const MAX_IN: Figure = { value: 6, source: DATASHEET };

// Estimate. Neither Tower Pro page nor the data sheet prints a stall current.
// ProtoSupplies prints "Current (stall) 700mA (measured)": one measurement,
// not a maker's rating (its other page figures are for a generic MG90S). Used
// as the worst case until a maker figure turns up.
const STALL: Figure = { value: 700, source: PROTOSUPPLIES, estimate: true };

// Estimate. ProtoSupplies prints "Current (idle) 10mA (typical)" and "Current
// (typical during movement) 120-250mA". A robot's servo spends its time
// moving under light load, so we take the middle of the moving range:
//   (120 + 250) / 2 = 185 mA (rulings R45).
const TYPICAL: Figure = { value: 185, source: PROTOSUPPLIES, estimate: true };

export const mg90s: PartDef = {
  id: "mg90s",
  name: "MG90S micro servo",
  category: "Motors",
  description:
    "The Tower Pro MG90S 9 g metal-gear micro servo (and its common clones) with a brown-red-orange lead, about 180° travel, for 4.8–6 V. Brown is GND, red is V+ and orange is the signal. The motor can draw several hundred milliamps when it moves or stalls, so give it its own supply rather than a board's 5 V pin.",
  keywords: [
    "mg90s",
    "mg90",
    "servo",
    "micro servo",
    "metal gear",
    "9g",
    "tower pro",
    "towerpro",
  ],
  priceUsd: 4,
  priceCny: estimatedCny(4, "MG90S 舵机 金属齿轮 9g"),
  buy: searchBuy("MG90S 舵机 金属齿轮 9g"),
  sources: [TOWERPRO, DATASHEET, PROTOSUPPLIES],
  pins: [
    // "Brown" is "Ground", "Red" is "5V", "Orange" is "PWM Signal" (ProtoSupplies).
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "servo",
      side: "left",
      required: true,
    },
    {
      id: "vplus",
      label: "V+",
      kind: "power-in",
      group: "servo",
      side: "left",
      minInVolts: MIN_IN,
      maxInVolts: MAX_IN,
      drawMa: STALL,
      typicalMa: TYPICAL,
      required: true,
    },
    // A hobby-servo pulse input (1–2 ms every 20 ms). No maker figure gives
    // its threshold; in practice 3.3 V and 5 V boards both drive it, and 5 V
    // pulses don't harm it.
    {
      id: "signal",
      label: "Signal",
      kind: "input",
      group: "servo",
      side: "left",
      tolerant5V: true,
      needs: ["pwm"],
      required: true,
    },
  ],
};
