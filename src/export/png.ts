// Rasterizes the diagram SVG to a PNG in the browser. Not testable in jsdom.

import { CodedError } from "../design/errors";
import type { Design } from "../design/types";
import type { Lang } from "../i18n/lang";
import type { Credit } from "./creditFooter";
import { diagramSvg } from "./diagramSvg";

const FAIL = "Couldn't make the PNG. Try the SVG export instead.";
const MAX_SIDE = 8000;

/** Fails with a CodedError ("png-failed") that keeps the English message. */
export async function diagramPng(d: Design, lang: Lang = "en", scale = 2, credit?: Credit): Promise<Blob> {
  const fail = () => new CodedError("png-failed", FAIL);
  const svg = diagramSvg(d, lang, credit);
  const m = /viewBox="[-\d.]+ [-\d.]+ (\d+) (\d+)"/.exec(svg);
  const w = Number(m?.[1] ?? 0);
  const h = Number(m?.[2] ?? 0);
  if (!w || !h) throw fail();
  const k = Math.min(scale, MAX_SIDE / w, MAX_SIDE / h);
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
    canvas.height = Math.round(h * k);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw fail();
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(fail())), "image/png"),
    );
  } catch {
    throw fail();
  } finally {
    URL.revokeObjectURL(url);
  }
}
