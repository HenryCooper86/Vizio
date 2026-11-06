// Shared by the AA battery packs. Not a part itself.
import type { Figure, SettingDef } from "../types";

// Energizer E91 alkaline AA datasheet.
export const E91 =
  "https://cdn.connectec.uk/Files/Products/Batteries/energizer_batteries/e91_aa_battery_datasheet.pdf";
// Panasonic eneloop pro (BK-3HCC) NiMH AA technical data sheet, via Electrokit.
export const ENELOOP =
  "https://www.electrokit.com/upload/quick/6f/6f/66cf_41021921-tds.pdf";

export const CELL_SETTING: SettingDef = {
  id: "cells",
  label: "Cell type",
  type: "choice",
  default: "alkaline",
  options: [
    { value: "alkaline", label: "Alkaline (1.5 V)" },
    { value: "nimh", label: "Rechargeable NiMH (1.2 V)" },
  ],
  help: "Rechargeable NiMH cells give 1.2 V each instead of 1.5 V, so the pack's voltage is lower.",
};

// The mAh printed on one cell. Read from the bar chart "Milliamp-Hours
// Capacity, continuous discharge to 0.8 volts at 21°C" in the E91 sheet (the
// bars have no numbers on them): about 1,700 mAh at 250 mA and 1,300 mAh at
// 500 mA, against about 2,950 mAh at 25 mA. The eneloop pro sheet gives
// "Capacity Typical 2550mAh, Minimum 2450mAh" at "Discharge : 500mA
// (E.V.=1.0V)", so alkaline is the lower of the two at a robot-sized current
// of a few hundred mA. The default is that lower figure for both cell types:
// 1,700 mAh (a chart reading, so approximate; rulings R41).
export const CAPACITY_SETTING: SettingDef = {
  id: "capacityMah",
  label: "Capacity (mAh)",
  type: "number",
  default: 1700,
  min: 100,
  max: 20000,
  step: 50,
  unit: "mAh",
  help: "Enter one cell's mAh: cells in series add volts, not mAh. For NiMH, use the rating printed on the cell. Alkaline cells give about 1,700 mAh at a robot's current, much less than printed, so keep 1,700 for them.",
};

type Cell = {
  volts: number;
  source: string;
  maxCurrentMa: Figure;
  usableFraction: Figure;
};

export const CELLS: Record<string, Cell> = {
  // "Nominal Voltage: 1.5 volts" (E91).
  // Estimate. The E91 sheet gives no continuous current limit; its discharge
  // curves run up to 500 mA and its heaviest test is "1K mA 10 sec/min".
  // Alkaline voltage sags a lot above that, so we take about 1,000 mA.
  alkaline: {
    volts: 1.5,
    source: E91,
    maxCurrentMa: { value: 1000, source: E91, estimate: true },
    // Estimate. The default capacity (1,700 mAh) is already read at a robot's
    // current, so this only covers the end of the discharge: the E91 curves
    // are measured to 0.8 V per cell, but a robot's regulator or motors
    // brown out earlier, while the curves fall away steeply. We take 80%.
    usableFraction: { value: 0.8, source: E91, estimate: true },
  },
  // "Nominal Voltage 1.2V" (eneloop). Estimate. The eneloop sheet shows
  // discharge curves up to 5,000 mA, but a typical pack's springs and thin
  // leads are the limit, so we take a cautious 2,000 mA.
  nimh: {
    volts: 1.2,
    source: ENELOOP,
    maxCurrentMa: { value: 2000, source: ENELOOP, estimate: true },
    // Estimate. "Typical 2550mAh, Minimum 2450mAh" at 500 mA to 1.0 V: even
    // the minimum cell gives 96% of typical at a robot's current, and the
    // discharge curves are flat until near 1.0 V, so little is lost to
    // brown-out. We take a cautious 90%.
    usableFraction: { value: 0.9, source: ENELOOP, estimate: true },
  },
};

/**
 * The chosen cell. Saved designs can't reach an unknown type (parseDesign and
 * setSetting keep only CELL_SETTING's options), so one is a programmer error:
 * it throws rather than quietly pricing the pack as alkaline.
 */
function cellOf(cells: unknown): Cell {
  const key = String(cells);
  if (!Object.hasOwn(CELLS, key))
    throw new Error(`Unknown AA cell type: ${key}`);
  return CELLS[key];
}

/** Pack voltage: cells × the chosen cell's nominal volts. */
export function packVolts(count: number, cells: unknown): Figure {
  const cell = cellOf(cells);
  // Rounded so 4 × 1.2 is exactly 4.8, not 4.800000000000001.
  return {
    value: Math.round(count * cell.volts * 100) / 100,
    source: cell.source,
  };
}

export function packBudget(cells: unknown): Figure {
  return cellOf(cells).maxCurrentMa;
}

export function packUsable(cells: unknown): Figure {
  return cellOf(cells).usableFraction;
}
