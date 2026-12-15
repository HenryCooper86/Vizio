// The Picture view's exports (R182): an SVG and a PNG of the design drawn as
// its real parts. Always light, like every export: the LIGHT palette on white
// paper, whatever the app's theme; the parts' finishes are fixed colours. The
// note under the picture says which wire ends are on the parts' own pins and
// which are on pin lists, and credits the board artwork drawn.

import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CodedError } from "../design/errors";
import type { Design } from "../design/types";
import type { Lang } from "../i18n/lang";
import { PICTURE } from "../i18n/picture";
import { LIGHT } from "../ui/palette";
import { pictureModel, SIZES, type PictureView } from "./model";
import { pictureNote, wrapLines } from "./note";
import { PictureSvg } from "./PictureSvg";

const PAPER = "#FFFFFF";
const NOTE_SIZE = 2.5;

/** The picture as an SVG document, its words in `lang`: the real parts, or on the breadboard (R187). */
export function pictureSvg(d: Design, lang: Lang = "en", view: PictureView = "picture"): string {
  const picture = pictureModel(d, lang, { view });
  const width = Math.max(picture.bounds.w, 60) - 2 * SIZES.margin;
  const note = wrapLines(pictureNote(picture, lang), Math.max(width, 120), NOTE_SIZE);
  return renderToStaticMarkup(
    h(PictureSvg, {
      picture,
      design: d,
      lang,
      palette: LIGHT,
      paper: PAPER,
      note,
      label: PICTURE[lang].label(d.parts.length, d.wires.length),
    }),
  );
}

const FAIL = "Couldn't make the PNG. Try the SVG export instead.";
const MAX_SIDE = 8000;

/** The picture as a PNG, `scale` device pixels to each of the SVG's. Not testable in jsdom. */
export async function picturePng(d: Design, lang: Lang = "en", scale = 2, view: PictureView = "picture"): Promise<Blob> {
  const fail = () => new CodedError("png-failed", FAIL);
  const svg = pictureSvg(d, lang, view);
  const m = /width="(\d+)" height="(\d+)"/.exec(svg);
  const w = Number(m?.[1] ?? 0);
  const ht = Number(m?.[2] ?? 0);
  if (!w || !ht) throw fail();
  const k = Math.min(scale, MAX_SIDE / w, MAX_SIDE / ht);
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(fail());
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * k);
    canvas.height = Math.round(ht * k);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw fail();
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(fail())), "image/png"));
  } catch {
    throw fail();
  } finally {
    URL.revokeObjectURL(url);
  }
}

