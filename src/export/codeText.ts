// Text that goes into generated code, for every export that writes some (the
// pin setup code, the starter program, the console's sketch): one line for a
// comment, a string literal, a wired pin's partners in words, and the file
// name. A part's and a design's name are the maker's own text, so nothing
// here may let one end a comment or a literal.

import type { Design } from "../design/types";
import { pinSetupMessages } from "../i18n/export";
import type { Lang } from "../i18n/lang";
import { pinLabelText } from "../i18n/partText";
import { getPart } from "../parts/catalog";
import { defaultSettings, resolvePins } from "../parts/types";
import type { PinDef } from "../parts/types";
import { boardLanguage } from "./pinSetupModel";
import { slugOf } from "./slug";

/**
 * One line of text for a comment. A line break (any kind: \r, U+2028, NEL) or
 * another control character could end the comment or upset a compiler, and a
 * trailing backslash (or its trigraph ??/) would join the next line to a C++
 * `//` comment, so those go.
 */
export const oneLine = (s: string): string =>
  s
    .replace(/[\s\x00-\x1f\x7f-\x9f]+/g, " ")
    .trim()
    .replace(/(?:\\|\?\?\/|\s)+$/, "");

/** A C string literal: backslashes, quotes, trigraphs and control characters made safe. */
export const cString = (s: string): string =>
  `"${s.replace(/[\x00-\x1f\x7f]+/g, " ").replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\?\?/g, '?\\?')}"`;

/** A Python string literal, double-quoted: backslashes, quotes and anything that could end the line made safe. */
export const pyString = (s: string): string => `"${s.replace(/[\s\x00-\x1f\x7f-\x9f]+/g, " ").replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

export type PinRefLike = { part: string; pin: string };

/** A design's parts and pins in words, for the comments beside the code. */
export function pinTexts(d: Design, lang: Lang) {
  const t = pinSetupMessages[lang];
  const partName = (id: string) => d.parts.find((p) => p.id === id)?.name ?? "";
  const pinDef = (partId: string, pinId: string): PinDef | undefined => {
    const part = d.parts.find((p) => p.id === partId);
    const def = part && getPart(part.type);
    return part && def ? resolvePins(def, { ...defaultSettings(def), ...part.settings }).find((x) => x.id === pinId) : undefined;
  };
  const pinLabel = (partId: string, pinId: string): string => {
    const pin = pinDef(partId, pinId);
    return pin ? pinLabelText(lang, pin.label) : pinId;
  };
  const connectsText = (r: PinRefLike) => oneLine(t.connects(partName(r.part), pinLabel(r.part, r.pin)));
  // Tied pins of one part (a button's two legs) read as one part: "Button · 1/2".
  const partnersText = (partners: PinRefLike[]): string => {
    const byPart = new Map<string, string[]>();
    for (const r of partners) byPart.set(r.part, [...(byPart.get(r.part) ?? []), pinLabel(r.part, r.pin)]);
    return t.list([...byPart].map(([part, labels]) => oneLine(t.connects(partName(part), labels.join("/")))));
  };
  return { partName, pinDef, pinLabel, connectsText, partnersText };
}

/**
 * The board's part of the filename: the placed board's name ("arduino-uno-r3",
 * "arduino-uno-r3-2" for the app's second copy), or its type when the name has
 * no ASCII to use. Two boards that would still share one get -2, -3 in design
 * order, so each board's file has its own name.
 */
export function boardStem(d: Design, boardPartId: string): string {
  const own = (p: Design["parts"][number]) =>
    /[A-Za-z0-9]/.test(p.name.normalize("NFKD")) ? slugOf(p.name) : slugOf(p.type);
  const boards = d.parts.filter((p) => boardLanguage(p.type) !== null);
  const seen = new Map<string, number>();
  for (const p of boards) {
    const stem = own(p);
    const n = (seen.get(stem) ?? 0) + 1;
    seen.set(stem, n);
    if (p.id === boardPartId) return n === 1 ? stem : `${stem}-${n}`;
  }
  return slugOf(d.parts.find((p) => p.id === boardPartId)?.type ?? "");
}
