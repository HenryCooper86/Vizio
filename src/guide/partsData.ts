// What the parts reference says about a pin, a source and a setting, worked out
// from the catalog and worded with the app's own messages (UI.pin) where the app
// has the words. Pure: no React. Every number here is a catalog Figure and keeps
// its source; nothing is added.

import type { Lang } from "../i18n/lang";
import { PARTS_REF } from "../i18n/partsRef";
import { pinLabelText } from "../i18n/partText";
import { UI } from "../i18n/ui";
import type { Figure, PartDef, PinDef } from "../parts/types";

/** One number in a pin's figures column. */
export type FigureItem = {
  /** What the number is; empty when `value` says it all ("logic level follows 5V"). */
  label: string;
  value: string;
  estimate: boolean;
  /** The part's source URLs the number came from (each Figure's `source`). */
  sources: string[];
};

const num = (n: number) => String(Math.round(n * 100) / 100);

/** A source URL as a reader can recognise it: the host and enough of the path, not a title (the catalog has none). */
export function sourceLabel(url: string, max = 64): string {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return url;
  }
  const host = u.hostname.replace(/^www\./, "");
  let path = u.pathname.replace(/\/+$/, "");
  try {
    path = decodeURIComponent(path);
  } catch {
    /* keep the path as written */
  }
  if (!path && u.search) path = u.search;
  const full = `${host}${path}`;
  if (full.length <= max) return full;
  // Keep the host and the end of the path, whole segments, which name the document.
  const budget = Math.max(16, max - host.length - 3);
  const kept: string[] = [];
  let used = 0;
  for (const seg of path.split("/").filter(Boolean).reverse()) {
    if (used + seg.length + 1 > budget) {
      if (!kept.length) kept.push(`…${seg.slice(-(budget - 2))}`);
      break;
    }
    kept.unshift(seg);
    used += seg.length + 1;
  }
  return `${host}/…/${kept.join("/")}`;
}

/** Serial the pin can be set to by routing, beyond what its caps already say. */
function routableWords(pin: PinDef, m: (typeof UI)["en"]["pin"]): string | null {
  const extra = (pin.routable ?? []).filter((c) => !pin.caps?.includes(c));
  const tx = extra.includes("uart-tx");
  const rx = extra.includes("uart-rx");
  if (tx && rx) return m.serialAny.both;
  if (tx) return m.serialAny.tx;
  if (rx) return m.serialAny.rx;
  return null;
}

/** What kind of pin it is, in the words of the app's pin card: "digital, PWM, analog", "power input", "switch contact". */
export function pinKindWords(pin: PinDef, lang: Lang): string {
  const m = UI[lang].pin;
  const words: (string | null)[] = [];
  switch (pin.kind) {
    case "ground":
      words.push(m.ground);
      break;
    case "power-out":
    case "power-rail":
      words.push(m.power);
      break;
    case "power-in":
      words.push(m.powerInput);
      break;
    case "io":
      words.push(pin.caps?.includes("out") ? m.digital : m.digitalInputOnly);
      for (const c of pin.caps ?? []) words.push(m.caps[c]);
      words.push(routableWords(pin, m));
      break;
    case "input":
      words.push(m.signalInput);
      break;
    case "output":
      words.push(m.signalOutput);
      break;
    case "shifted":
      words.push(m.shifted);
      break;
    case "motor-out":
      words.push(m.motorOutput);
      break;
    case "motor-in":
      words.push(m.motorTerminal);
      break;
    case "contact":
      words.push(m.switchContact);
      break;
    case "reserved":
      words.push(m.reserved);
      break;
  }
  return words.filter(Boolean).join(m.sep);
}

/** The pin's numbers, each with the source it was taken from. A pin with none has an empty list. */
export function pinFigures(pin: PinDef, pins: PinDef[], lang: Lang, { channelMaxMa, motorMaxVolts }: Pick<PartDef, "channelMaxMa" | "motorMaxVolts"> = {}): FigureItem[] {
  const t = PARTS_REF[lang];
  const m = UI[lang].pin;
  const items: FigureItem[] = [];
  const about = (f: Figure) => (f.estimate ? m.about : "");
  const one = (label: string, f: Figure | undefined, unit: string, scale = 1) => {
    if (f) items.push({ label, value: `${about(f)}${num(f.value * scale)}${unit}`, estimate: Boolean(f.estimate), sources: [f.source] });
  };
  const V = " V";
  const mA = " mA";

  const logic = pin.logic;
  if (logic && "followsPin" in logic) {
    const rail = pins.find((p) => p.id === logic.followsPin);
    items.push({
      label: "",
      value: m.follows(rail ? pinLabelText(lang, rail.label) : logic.followsPin),
      estimate: false,
      sources: [],
    });
  } else {
    one(t.figure.logic, logic, V);
  }
  if (pin.tolerant5V) items.push({ label: "", value: m.tolerant5V, estimate: false, sources: [] });
  one(t.figure.maxSignal, pin.maxSignalVolts, V);
  const high = pin.minHigh;
  if (high && "ofLevel" in high) {
    items.push({
      label: t.figure.readsHigh,
      value: `${about(high.ofLevel)}${t.ofLevel(num(high.ofLevel.value))}`,
      estimate: Boolean(high.ofLevel.estimate),
      sources: [high.ofLevel.source],
    });
  } else {
    one(t.figure.readsHigh, high, V);
  }

  one(t.figure.supplies, pin.volts, V);
  one(t.figure.suppliesMax, pin.maxVolts, V);
  const supply = pin.kind === "power-out" || pin.kind === "power-rail";
  one(supply ? t.figure.supplyLimit : t.figure.pinLimit, pin.maxCurrentMa, mA);
  if (pin.kind === "motor-out") one(t.figure.channelLimit, channelMaxMa, mA);
  if (pin.kind === "motor-in") one(t.figure.motorRated, motorMaxVolts, V);

  const { minInVolts: lo, maxInVolts: hi } = pin;
  if (lo || hi) {
    const a = t.accepts;
    const fmt = (f: Figure) => `${num(f.value)}${V}`;
    const estimate = Boolean(lo?.estimate || hi?.estimate);
    const value = lo && hi ? a.range(num(lo.value), fmt(hi)) : lo ? a.from(fmt(lo)) : a.upTo(fmt(hi!));
    items.push({
      label: a.label,
      value: `${estimate ? m.about : ""}${value}`,
      estimate,
      sources: [...new Set([lo?.source, hi?.source].filter((s): s is string => Boolean(s)))],
    });
  }

  const { drawMa: peak, typicalMa: typical } = pin;
  if (peak && typical && peak.value === typical.value && Boolean(peak.estimate) === Boolean(typical.estimate)) {
    items.push({
      label: t.figure.draw,
      value: `${about(peak)}${num(peak.value)}${mA}`,
      estimate: Boolean(peak.estimate),
      sources: [...new Set([peak.source, typical.source])],
    });
  } else {
    one(t.figure.drawTypical, typical, mA);
    one(t.figure.drawPeak, peak, mA);
  }
  one(t.figure.efficiency, pin.drawsFrom?.efficiency, "%", 100);
  one(t.figure.usable, pin.usableFraction, "%", 100);
  one(t.figure.lineLimit, pin.lineMaxMa, mA);
  return items;
}
