// Helpers the warning rules share: naming parts and pins in copy, finding a
// board's free pins, and building stable ids.

import { getPart } from "../../parts/catalog";
import { defaultSettings, resolvePins } from "../../parts/types";
import type { Capability, PinDef } from "../../parts/types";
import type { NetPin } from "../nets";
import { pinKey } from "../nets";
import type { RuleContext, RuleId } from "../types";

export function partName(ctx: RuleContext, partId: string): string {
  return ctx.design.parts.find((p) => p.id === partId)?.name ?? "A part";
}

/** "Arduino Uno R3's D5": the placed part's name and the pin's label. */
export function pinName(ctx: RuleContext, np: NetPin): string {
  const name = partName(ctx, np.ref.part);
  return `${name}${name.endsWith("s") ? "'" : "'s"} ${np.def.label}`;
}

/** "a", "a and b", "a, b and c" (or "or"). */
export function joinList(items: string[], word: "and" | "or" = "and"): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${word} ${items[items.length - 1]}`;
}

/** 5 → "5", 3.3 → "3.3". */
export function volts(v: number): string {
  return `${Math.round(v * 10) / 10}`;
}

export function warningId(rule: RuleId, keys: string[]): string {
  return `${rule}:${[...keys].sort().join(",")}`;
}

/** Placed-part ids in first-seen order. */
export function partsOf(pins: NetPin[]): string[] {
  return [...new Set(pins.map((p) => p.ref.part))];
}

export function catalogName(type: string): string {
  return getPart(type)?.name ?? type;
}

export function pinsOfPart(ctx: RuleContext, partId: string): PinDef[] {
  const p = ctx.design.parts.find((x) => x.id === partId);
  const def = p && getPart(p.type);
  if (!p || !def) return [];
  return resolvePins(def, { ...defaultSettings(def), ...p.settings });
}

const naturalLabel = (a: PinDef, b: PinDef) =>
  a.label.localeCompare(b.label, "en", { numeric: true });

// Bus pins are kept for their bus: suggesting the Uno's D0/D1 or A4/A5 for a
// plain signal would break serial or I²C.
const BUS: Capability[] = ["uart-tx", "uart-rx", "i2c-sda", "i2c-scl"];

// Pins that work but are poor first suggestions for a beginner, listed last.
// ESP32 strapping pins 0, 2, 5, 12 and 15 set the boot mode: "GPIO12 pulled
// high at boot selects 1.8 V flash and stops the board booting" (the part
// file's note, from https://documentation.espressif.com/esp32_datasheet_en.pdf).
// This only orders suggestions; it never makes a warning fire.
const LAST: Record<string, Set<string>> = {
  "esp32-devkitc": new Set(["gpio0", "gpio2", "gpio5", "gpio12", "gpio15"]),
};

/**
 * A board's unwired io pins that have every capability in `caps`, best first:
 * ordinary pins before boot-sensitive ones, then the fewest extra
 * capabilities (so dedicated pins stay free),
 * at most `limit`, listed in label order. `more` says whether others were left out.
 */
export function freePins(
  ctx: RuleContext,
  partId: string,
  caps: Capability[],
  limit = 6,
): { labels: string[]; more: boolean } {
  const wired = new Set<string>();
  for (const n of ctx.nets) for (const p of n.pins) wired.add(pinKey(p.ref));
  const fits = pinsOfPart(ctx, partId).filter(
    (pin) =>
      pin.kind === "io" &&
      !wired.has(pinKey({ part: partId, pin: pin.id })) &&
      caps.every((c) => pin.caps?.includes(c)) &&
      !(pin.caps ?? []).some((c) => BUS.includes(c) && !caps.includes(c)),
  );
  const type = ctx.design.parts.find((p) => p.id === partId)?.type ?? "";
  const last = (pin: PinDef) => Number(LAST[type]?.has(pin.id) ?? false);
  const extra = (pin: PinDef) =>
    (pin.caps ?? []).filter((c) => !caps.includes(c)).length;
  const best = [...fits]
    .sort(
      (a, b) => last(a) - last(b) || extra(a) - extra(b) || naturalLabel(a, b),
    )
    .slice(0, limit)
    .sort(naturalLabel);
  return { labels: best.map((p) => p.label), more: fits.length > limit };
}
