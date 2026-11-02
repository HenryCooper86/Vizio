// The shopping list: quantity, approximate price, total.

import { CATALOG } from "../parts/catalog";
import type { Design } from "../design/types";

export type PartRow = {
  type: string;
  name: string;
  qty: number;
  unitUsd: number;
  lineUsd: number;
  overridden: boolean;
};

const cents = (n: number) => Math.round(n * 100) / 100;

export function partsList(d: Design): { rows: PartRow[]; totalUsd: number } {
  const rows: PartRow[] = [];
  for (const def of CATALOG) {
    const qty = d.parts.filter((p) => p.type === def.id).length;
    if (qty === 0) continue;
    const overridden = def.id in d.prices;
    const unitUsd = overridden ? d.prices[def.id] : def.priceUsd;
    rows.push({
      type: def.id,
      name: def.name,
      qty,
      unitUsd,
      lineUsd: cents(qty * unitUsd),
      overridden,
    });
  }
  return { rows, totalUsd: cents(rows.reduce((s, r) => s + r.lineUsd, 0)) };
}
