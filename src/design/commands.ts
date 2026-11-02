import { getPart } from "../parts/catalog";
import { defaultSettings, resolvePins } from "../parts/types";
import { NAME_MAX, PRICE_MAX } from "./types";
import type { Design, PinRef, PlacedPart } from "./types";

const touch = (d: Design, patch: Partial<Design>): Design => ({
  ...d,
  ...patch,
  updatedAt: new Date().toISOString(),
});

function uniqueName(d: Design, type: string, base: string): string {
  const taken = new Set(d.parts.filter((p) => p.type === type).map((p) => p.name));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

export function addPart(
  d: Design,
  type: string,
  at: { x: number; y: number },
): { design: Design; partId: string } {
  const def = getPart(type);
  if (!def) throw new Error(`Unknown part: ${type}`);
  const part: PlacedPart = {
    id: crypto.randomUUID(),
    type,
    name: uniqueName(d, type, def.name),
    x: at.x,
    y: at.y,
    settings: defaultSettings(def),
  };
  return { design: touch(d, { parts: [...d.parts, part] }), partId: part.id };
}

export function movePart(d: Design, partId: string, to: { x: number; y: number }): Design {
  const p = d.parts.find((x) => x.id === partId);
  if (!p || !Number.isFinite(to.x) || !Number.isFinite(to.y)) return d;
  if (p.x === to.x && p.y === to.y) return d;
  return touch(d, {
    parts: d.parts.map((x) => (x.id === partId ? { ...x, x: to.x, y: to.y } : x)),
  });
}

const cleanName = (s: string) => s.trim().slice(0, NAME_MAX).trim();

export function renamePart(d: Design, partId: string, name: string): Design {
  const n = cleanName(name);
  const p = d.parts.find((x) => x.id === partId);
  if (!n || !p || p.name === n) return d;
  return touch(d, { parts: d.parts.map((x) => (x.id === partId ? { ...x, name: n } : x)) });
}

export function renameDesign(d: Design, name: string): Design {
  const n = cleanName(name);
  if (!n || d.name === n) return d;
  return touch(d, { name: n });
}

export function duplicatePart(d: Design, partId: string): { design: Design; partId: string } {
  const p = d.parts.find((x) => x.id === partId);
  if (!p) return { design: d, partId };
  const def = getPart(p.type);
  const copy: PlacedPart = {
    ...p,
    id: crypto.randomUUID(),
    name: uniqueName(d, p.type, def?.name ?? p.name),
    x: p.x + 24,
    y: p.y + 24,
    settings: { ...p.settings },
  };
  return { design: touch(d, { parts: [...d.parts, copy] }), partId: copy.id };
}

export function deletePart(d: Design, partId: string): Design {
  if (!d.parts.some((p) => p.id === partId)) return d;
  return touch(d, {
    parts: d.parts.filter((p) => p.id !== partId),
    wires: d.wires.filter((w) => w.a.part !== partId && w.b.part !== partId),
  });
}

function pinExists(d: Design, ref: PinRef): boolean {
  const p = d.parts.find((x) => x.id === ref.part);
  const def = p && getPart(p.type);
  if (!p || !def) return false;
  return resolvePins(def, p.settings).some((pin) => pin.id === ref.pin);
}

const same = (a: PinRef, b: PinRef) => a.part === b.part && a.pin === b.pin;

export function addWire(
  d: Design,
  a: PinRef,
  b: PinRef,
): { design: Design; wireId: string | null } {
  if (same(a, b) || !pinExists(d, a) || !pinExists(d, b)) return { design: d, wireId: null };
  if (d.wires.some((w) => (same(w.a, a) && same(w.b, b)) || (same(w.a, b) && same(w.b, a)))) {
    return { design: d, wireId: null };
  }
  const wire = {
    id: crypto.randomUUID(),
    a: { part: a.part, pin: a.pin },
    b: { part: b.part, pin: b.pin },
  };
  return { design: touch(d, { wires: [...d.wires, wire] }), wireId: wire.id };
}

export function deleteWire(d: Design, wireId: string): Design {
  if (!d.wires.some((w) => w.id === wireId)) return d;
  return touch(d, { wires: d.wires.filter((w) => w.id !== wireId) });
}

export function setSetting(
  d: Design,
  partId: string,
  key: string,
  value: boolean | number | string,
): Design {
  const p = d.parts.find((x) => x.id === partId);
  const def = p && getPart(p.type);
  const s = def?.settings?.find((x) => x.id === key);
  if (!p || !s) return d;
  const ok =
    (s.type === "boolean" && typeof value === "boolean") ||
    (s.type === "number" &&
      typeof value === "number" &&
      Number.isFinite(value) &&
      value >= s.min &&
      value <= s.max) ||
    (s.type === "choice" && typeof value === "string" && s.options.some((o) => o.value === value));
  if (!ok || p.settings[key] === value) return d;
  return touch(d, {
    parts: d.parts.map((x) =>
      x.id === partId ? { ...x, settings: { ...x.settings, [key]: value } } : x,
    ),
  });
}

export function setPrice(
  d: Design,
  type: string,
  input: string,
): { design: Design; error: string | null } {
  const error = "Enter a price between $0 and $10,000.";
  const text = input.trim();
  if (!getPart(type)) return { design: d, error };
  if (text === "") {
    if (!(type in d.prices)) return { design: d, error: null };
    const prices = { ...d.prices };
    delete prices[type];
    return { design: touch(d, { prices }), error: null };
  }
  const n = /^(\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : NaN;
  if (!Number.isFinite(n) || n < 0 || n > PRICE_MAX) return { design: d, error };
  const cents = Math.round(n * 100) / 100;
  if (d.prices[type] === cents) return { design: d, error: null };
  return { design: touch(d, { prices: { ...d.prices, [type]: cents } }), error: null };
}
