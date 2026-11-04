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

type Cell = { volts: number; source: string; maxCurrentMa: Figure };

export const CELLS: Record<string, Cell> = {
  // "Nominal Voltage: 1.5 volts" (E91).
  // Estimate. The E91 sheet gives no continuous current limit; its discharge
  // curves run up to 500 mA and its heaviest test is "1K mA 10 sec/min".
  // Alkaline voltage sags a lot above that, so we take about 1,000 mA.
  alkaline: {
    volts: 1.5,
    source: E91,
    maxCurrentMa: { value: 1000, source: E91, estimate: true },
  },
  // "Nominal Voltage 1.2V" (eneloop). Estimate. The eneloop sheet shows
  // discharge curves up to 5,000 mA, but a typical pack's springs and thin
  // leads are the limit, so we take a cautious 2,000 mA.
  nimh: {
    volts: 1.2,
    source: ENELOOP,
    maxCurrentMa: { value: 2000, source: ENELOOP, estimate: true },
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
