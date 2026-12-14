// How a part that "Connect it for me" adds is named, on the card and on a
// wiring guide (R185). Apart from the card, so the guides' build loads no CSS.

import type { Design } from "../design/types";
import { CONNECT } from "../i18n/connect";
import type { Lang } from "../i18n/lang";
import { partText } from "../i18n/partText";
import { getPart } from "../parts/catalog";
import { defaultSettings } from "../parts/types";

/** An added part by name, with any setting the plan chose for it: "4×AA battery pack (Rechargeable NiMH)". */
export function addedText(d: Design, partId: string, lang: Lang): string {
  const part = d.parts.find((p) => p.id === partId);
  const def = part && getPart(part.type);
  if (!part || !def) return partId;
  const usual = defaultSettings(def);
  const text = partText(lang, def.id);
  const chosen = (def.settings ?? [])
    .filter((s) => part.settings[s.id] !== usual[s.id])
    .map((s) => text.option(s.id, String(part.settings[s.id])).replace(/\s*[(（][^()（）]*[)）]$/, ""));
  return chosen.length ? CONNECT[lang].withSettings(part.name, chosen) : part.name;
}
