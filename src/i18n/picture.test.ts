import { describe, expect, it } from "vitest";
import { PICTURE } from "./picture";
import { strayEnglish } from "./testing";

// Every message, with its parameters filled, in one string.
function texts(m: Record<string, unknown>): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(m)) {
    if (typeof v === "string") out.push(v);
    else if (k === "artCredit") out.push((v as (w: unknown[]) => string)([{ work: "Arduino UNO R3", by: "Arduino", licence: "CC BY-SA 4.0" }]));
    else if (k === "label") out.push((v as (a: number, b: number) => string)(1, 1), (v as (a: number, b: number) => string)(4, 9));
    else if (v && typeof v === "object") out.push(...texts(v as Record<string, unknown>));
  }
  return out;
}

describe("the Picture view's text (R182)", () => {
  it("has every English message in Chinese, and no English left in it", () => {
    expect(Object.keys(PICTURE.zh).sort()).toEqual(Object.keys(PICTURE.en).sort());
    expect(Object.keys(PICTURE.zh.note).sort()).toEqual(Object.keys(PICTURE.en.note).sort());
    for (const t of texts(PICTURE.zh as unknown as Record<string, unknown>))
      expect(strayEnglish(t, ["Vizio", "SVG", "PNG", "Arduino", "UNO", "CC", "BY-SA"]), t).toEqual([]);
  });

  it("counts in English", () => {
    expect(PICTURE.en.label(1, 1)).toContain("1 part and 1 wire");
    expect(PICTURE.en.label(2, 3)).toContain("2 parts and 3 wires");
  });
});
