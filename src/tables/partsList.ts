// The shopping list: quantity, approximate price, total.

import { CATALOG, getPart } from "../parts/catalog";
import { cableTypeFor } from "../parts/ports";
import type { Design } from "../design/types";

export type PartRow = {
  kind: "part" | "cable";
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
      kind: "part",
      type: def.id,
      name: def.name,
      qty,
      unitUsd,
      lineUsd: cents(qty * unitUsd),
      overridden,
    });
  }
  // Cables that don't ship with either end's part, in order of first appearance.
  const cables = new Map<string, PartRow>();
  for (const c of d.cables) {
    const a = d.parts.find((p) => p.id === c.a.part);
    const b = d.parts.find((p) => p.id === c.b.part);
    const portA = a && getPart(a.type)?.ports?.find((p) => p.id === c.a.port);
    const portB = b && getPart(b.type)?.ports?.find((p) => p.id === c.b.port);
    if (!a || !b || !portA || !portB) continue;
    const t = cableTypeFor(portA.type, portB.type);
    if (!t || t.inBoxWith.includes(a.type) || t.inBoxWith.includes(b.type)) continue;
    const row = cables.get(t.id);
    const overridden = t.id in d.prices;
    const unitUsd = overridden ? d.prices[t.id] : t.priceUsd;
    const qty = (row?.qty ?? 0) + 1;
    cables.set(t.id, { kind: "cable", type: t.id, name: t.name, qty, unitUsd, lineUsd: cents(qty * unitUsd), overridden });
  }
  rows.push(...cables.values());
  return { rows, totalUsd: cents(rows.reduce((s, r) => s + r.lineUsd, 0)) };
}
