// The Picture view's note (R182): which wire ends are on the parts' own pins
// and which are on pin lists, and the board artwork's credit wherever
// that artwork is drawn.

import type { Lang } from "../i18n/lang";
import { PICTURE } from "../i18n/picture";
import { textWidth } from "../ui/layout";
import type { Picture } from "./model";

/** The note's sentences for this picture, in `lang`. */
export function pictureNote(p: Picture, lang: Lang): string[] {
  const t = PICTURE[lang];
  if (!p.parts.length) return [t.empty];
  if (p.breadboard) {
    const b = p.breadboard;
    return [
      t.breadNote.board,
      t.breadNote.plug,
      ...(p.wires.length ? [t.breadNote.jumpers, t.note.wires] : []),
      ...(b.joins.length ? [t.breadNote.joins] : []),
      ...(b.crowded.length ? [t.breadNote.crowded] : []),
      ...(p.onList ? [t.note.list] : []),
      ...(p.cards ? [t.note.cards] : []),
      ...(p.art.length ? [t.artCredit(p.art)] : []),
    ];
  }
  return [
    t.note.scale,
    ...(p.real ? [t.note.real] : []),
    ...(p.onList ? [t.note.list] : []),
    ...(p.wires.length ? [t.note.wires] : []),
    ...(p.cards ? [t.note.cards] : []),
    ...(p.art.length ? [t.artCredit(p.art)] : []),
  ];
}

/** Sentences broken into lines no wider than `width` at `size` (the exports' note under the picture). */
export function wrapLines(sentences: string[], width: number, size: number): string[] {
  const out: string[] = [];
  for (const s of sentences) {
    // Chinese breaks between any two characters; other text between words.
    const tokens = /[　-鿿]/.test(s) ? [...s] : s.split(/(?<= )/);
    let line = "";
    for (const tok of tokens) {
      if (line && textWidth(line + tok, size) > width) {
        out.push(line.trimEnd());
        line = tok.trimStart();
      } else line += tok;
    }
    if (line) out.push(line.trimEnd());
  }
  return out;
}
