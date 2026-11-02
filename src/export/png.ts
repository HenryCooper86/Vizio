// Rasterizes the diagram SVG to a PNG in the browser. Not testable in jsdom.

import type { Design } from "../design/types";
import { diagramSvg } from "./diagramSvg";

const FAIL = "Couldn't make the PNG. Try the SVG export instead.";
const MAX_SIDE = 8000;

export async function diagramPng(d: Design, scale = 2): Promise<Blob> {
  const svg = diagramSvg(d);
  const m = /viewBox="[-\d.]+ [-\d.]+ (\d+) (\d+)"/.exec(svg);
  const w = Number(m?.[1] ?? 0);
  const h = Number(m?.[2] ?? 0);
  if (!w || !h) throw new Error(FAIL);
  const k = Math.min(scale, MAX_SIDE / w, MAX_SIDE / h);
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error(FAIL));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * k);
    canvas.height = Math.round(h * k);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error(FAIL);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(FAIL))), "image/png"),
    );
  } catch {
    throw new Error(FAIL);
  } finally {
    URL.revokeObjectURL(url);
  }
}
