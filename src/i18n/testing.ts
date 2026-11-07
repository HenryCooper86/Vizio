// Test helper: finds English words left in text that should be Chinese.
// Part names, pin labels, port and cable names, units and a few standard
// acronyms stay as printed, so they are allowed.

import { allParts } from "../parts/catalog";
import { CABLE_TYPES, PORT_TYPE_LABEL } from "../parts/ports";
import { defaultSettings, resolvePins, type PartDef, type SettingValues } from "../parts/types";

// Short standard tokens that may stand alone (anything under 3 letters is never flagged).
const FIXED = new Set([
  "mAh", "kHz", "MHz",
  "USB", "CSV", "PNG", "SVG", "JSON", "GND", "Vizio", "PWM", "I2C", "SPI", "UART",
  "GPIO", "MIPI", "CSI", "GMSL", "PoE", "RDK", "LiPo", "NiMH",
]);

const WORD = /[A-Za-z]+/g;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The pin settings worth checking: the defaults and each single setting changed. */
function settingVariants(part: PartDef): SettingValues[] {
  const base = defaultSettings(part);
  const out: SettingValues[] = [base];
  for (const s of part.settings ?? []) {
    if (s.type === "boolean") out.push({ ...base, [s.id]: !s.default });
    else if (s.type === "choice") for (const o of s.options) out.push({ ...base, [s.id]: o.value });
    else out.push({ ...base, [s.id]: s.min }, { ...base, [s.id]: s.max });
  }
  return out;
}

let fromData: string[] | null = null;
/** Every catalog phrase that stays as printed, longest first. */
function protectedPhrases(): string[] {
  if (fromData) return fromData;
  const set = new Set<string>();
  for (const part of allParts()) {
    set.add(part.name);
    for (const v of settingVariants(part)) for (const pin of resolvePins(part, v)) set.add(pin.label);
  }
  for (const label of Object.values(PORT_TYPE_LABEL)) set.add(label);
  for (const c of CABLE_TYPES) set.add(c.name);
  fromData = [...set].filter((x) => x.trim()).sort((x, y) => y.length - x.length);
  return fromData;
}

/** Remove each phrase wherever it stands as a whole phrase (Chinese, spaces and punctuation are boundaries). */
function strip(text: string, phrases: string[]): string {
  for (const ph of phrases) {
    text = text.replace(new RegExp(`(?<![A-Za-z0-9])${escape(ph)}(?![A-Za-z0-9])`, "g"), " ");
  }
  return text;
}

/** ASCII words of 3+ letters in `text` that are not allowed, in order of appearance. */
export function strayEnglish(text: string, extra: string[] = []): string[] {
  const phrases = [...new Set([...protectedPhrases(), ...extra])].sort((x, y) => y.length - x.length);
  const left = strip(text, phrases);
  return (left.match(WORD) ?? []).filter((w) => w.length >= 3 && !FIXED.has(w) && !extra.includes(w));
}
