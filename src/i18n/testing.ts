// Test helper: finds English words left in text that should be Chinese.
// Part names, pin labels, port and cable names, units and a few standard
// acronyms stay as printed, so they are allowed.

import { allParts } from "../parts/catalog";
import { CABLE_TYPES, PORT_TYPE_LABEL } from "../parts/ports";
import { defaultSettings, resolvePins, type PartDef, type SettingValues } from "../parts/types";

const FIXED = [
  "V", "mA", "A", "mAh", "W", "Hz", "kHz", "MHz", "ms", "mm",
  "JD", "USB", "CSV", "PNG", "SVG", "JSON", "GND", "Vizio", "EN", "PWM", "I2C", "SPI", "UART",
  "GPIO", "MIPI", "CSI", "GMSL", "PoE", "RDK", "LiPo", "NiMH",
];

const WORD = /[A-Za-z]+/g;

function addWords(into: Set<string>, text: string) {
  for (const w of text.match(WORD) ?? []) into.add(w);
}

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

let fromData: Set<string> | null = null;
function dataWords(): Set<string> {
  if (fromData) return fromData;
  const set = new Set<string>(FIXED);
  for (const part of allParts()) {
    addWords(set, part.name);
    for (const v of settingVariants(part)) for (const pin of resolvePins(part, v)) addWords(set, pin.label);
  }
  for (const label of Object.values(PORT_TYPE_LABEL)) addWords(set, label);
  for (const c of CABLE_TYPES) addWords(set, c.name);
  fromData = set;
  return set;
}

/** ASCII words of 3+ letters in `text` that are not allowed, in order of appearance. */
export function strayEnglish(text: string, extra: string[] = []): string[] {
  const allowed = dataWords();
  const more = new Set<string>();
  for (const e of extra) addWords(more, e);
  return (text.match(WORD) ?? []).filter((w) => w.length >= 3 && !allowed.has(w) && !more.has(w));
}
