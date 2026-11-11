// The shopping list: quantity, approximate price, total.

import { CATALOG, getPart } from "../parts/catalog";
import { isCustomPartId } from "../parts/custom";
import { cableTypeFor } from "../parts/ports";
import type { Design } from "../design/types";
import type { BuyLink, Currency } from "../parts/types";
import { buyUrl, SEARCH_SHOP_TAOBAO, type Shop } from "../parts/shops";
import { findPort } from "../design/ports";
import type { Lang } from "../i18n/lang";
import { cableTypeName } from "../i18n/partText";

export type PartRow = {
  kind: "part" | "cable";
  type: string;
  name: string;
  qty: number;
  unit: number;
  line: number;
  overridden: boolean;
  estimate: boolean; // a ¥ catalog price that is a guess and not overridden
  buy?: BuyLink;
};

/** The link as the chosen shop sees it; a fixed link (no query) is unchanged. */
function forShop(buy: BuyLink | undefined, shop: Shop): { buy?: BuyLink } {
  if (!buy) return {};
  if (shop === "jd" || buy.query === undefined) return { buy };
  return { buy: { ...buy, url: buyUrl(buy, shop), shop: SEARCH_SHOP_TAOBAO } };
}

const cents = (n: number) => Math.round(n * 100) / 100;

type Priced = { id: string; priceUsd: number; priceCny?: { value: number; estimate?: boolean }; buy?: BuyLink };

/** Unit price, override flag and estimate flag for one catalog item. */
function priceOf(d: Design, item: Priced, currency: Currency) {
  const overrides = (currency === "cny" ? d.pricesCny : d.prices) ?? {};
  const overridden = item.id in overrides;
  const unit = overridden ? overrides[item.id] : currency === "cny" ? (item.priceCny?.value ?? 0) : item.priceUsd;
  const estimate = currency === "cny" && !overridden && (item.priceCny?.estimate ?? false);
  return { unit, overridden, estimate };
}

export function partsList(
  d: Design,
  currency: Currency = "usd",
  lang: Lang = "en",
  shop: Shop = "jd",
): { rows: PartRow[]; total: number; estimate: boolean } {
  const rows: PartRow[] = [];
  // Catalog parts in library order, then the maker's own in the order the design first places them.
  const own = [...new Set(d.parts.map((p) => p.type).filter(isCustomPartId))].flatMap((t) => getPart(t) ?? []);
  for (const def of [...CATALOG, ...own]) {
    const qty = d.parts.filter((p) => p.type === def.id).length;
    if (qty === 0) continue;
    const { unit, overridden, estimate } = priceOf(d, def, currency);
    rows.push({
      kind: "part",
      type: def.id,
      name: def.name,
      qty,
      unit,
      line: cents(qty * unit),
      overridden,
      estimate,
      ...forShop(def.buy, shop),
    });
  }
  // Cables that don't ship with either end's part, in order of first appearance.
  const cables = new Map<string, PartRow>();
  // For cables with one leg per socket: the parts already counted, by type.
  const served = new Map<string, Set<string>>();
  for (const c of d.cables) {
    const a = findPort(d, c.a);
    const b = findPort(d, c.b);
    if (!a || !b) continue;
    const t = cableTypeFor(a.port.type, b.port.type);
    if (!t || t.inBoxWith.includes(a.part.type) || t.inBoxWith.includes(b.part.type)) continue;
    if (t.onePerPart) {
      const hub = a.port.type === t.onePerPart ? a.part.id : b.part.id;
      const parts = served.get(t.id) ?? new Set<string>();
      if (parts.has(hub)) continue;
      served.set(t.id, parts.add(hub));
    }
    const row = cables.get(t.id);
    const { unit, overridden, estimate } = priceOf(d, t, currency);
    const qty = (row?.qty ?? 0) + 1;
    cables.set(t.id, { kind: "cable", type: t.id, name: cableTypeName(lang, t.id), qty, unit, line: cents(qty * unit), overridden, estimate, ...forShop(t.buy, shop) });
  }
  rows.push(...cables.values());
  return { rows, total: cents(rows.reduce((s, r) => s + r.line, 0)), estimate: rows.some((r) => r.estimate) };
}
