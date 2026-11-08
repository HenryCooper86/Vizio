// Safety net for refactors of the part files: every catalog part's pins (for
// every combination of its settings), ports and ties, compared against a
// snapshot. A change that is meant to change part data updates the snapshot
// on purpose; a refactor never does.
import { describe, expect, it } from "vitest";
import { CATALOG } from "./catalog";
import {
  resolvePins,
  type PartDef,
  type SettingDef,
  type SettingValues,
} from "./types";

/** The values a setting is snapshotted at: every choice, or a number's range ends and default. */
function settingValues(s: SettingDef): (boolean | number | string)[] {
  switch (s.type) {
    case "boolean":
      return [false, true];
    case "choice":
      return s.options.map((o) => o.value);
    case "number":
      return [...new Set([s.min, s.default, s.max])];
  }
}

/** Every combination of the part's setting values. */
function settingCombos(part: PartDef): SettingValues[] {
  let combos: SettingValues[] = [{}];
  for (const s of part.settings ?? [])
    combos = combos.flatMap((c) =>
      settingValues(s).map((v) => ({ ...c, [s.id]: v })),
    );
  return combos;
}

/** A key for a settings combination, e.g. "usb=true,cells=nimh". */
function comboKey(c: SettingValues): string {
  const key = Object.entries(c)
    .map(([k, v]) => `${k}=${String(v)}`)
    .join(",");
  return key || "(no settings)";
}

/** A value with `undefined` and function values written as markers, since JSON would drop them. */
function mark(value: unknown): unknown {
  if (value === undefined) return "<undefined>";
  if (typeof value === "function") return "<function>";
  if (Array.isArray(value)) return value.map(mark);
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mark(v)]));
  return value;
}

/** JSON with object keys sorted, so the snapshot compares data, not key order. */
function stableJson(value: unknown): string {
  return JSON.stringify(
    value,
    (_k, v: unknown) =>
      v && typeof v === "object" && !Array.isArray(v)
        ? Object.fromEntries(
            Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
          )
        : v,
    2,
  );
}

/**
 * What the snapshot records of a part: its pins for every combination of its
 * settings, its ports and its ties, with the ties' names and its switches when
 * it has any. A key whose value is `undefined` shows as
 * "<undefined>" and a function as "<function>", so a refactor that drops or
 * adds one is seen.
 */
export function snapshotOf(def: PartDef): unknown {
  return mark({
    pins: Object.fromEntries(
      settingCombos(def).map((c) => [comboKey(c), resolvePins(def, c)]),
    ),
    ports: def.ports ?? null,
    ties: def.ties ?? null,
    ...(def.tieNames ? { tieNames: def.tieNames } : {}),
    ...(def.switches ? { switches: def.switches } : {}),
  });
}

describe("catalog snapshot", () => {
  it("every part's pins, ports and ties match the snapshot", async () => {
    const snapshot = Object.fromEntries(CATALOG.map((part) => [part.id, snapshotOf(part)]));
    await expect(stableJson(snapshot) + "\n").toMatchFileSnapshot(
      "./__snapshots__/catalog.pins.json",
    );
  });
});
