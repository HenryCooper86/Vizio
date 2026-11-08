import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { powerWrongPlaceMessages } from "./checks/powerWrongPlace";

const dir = __dirname;
const sources = (d: string): string[] =>
  readdirSync(d).flatMap((f) => {
    const p = join(d, f);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.ts$/.test(f) && !/\.test\.ts$/.test(f) && f !== "fixtures.ts" ? [p] : [];
  });

describe("Chinese wording house rules", () => {
  it("no Chinese module uses the old wording", () => {
    for (const file of sources(dir)) {
      const text = readFileSync(file, "utf8");
      for (const bad of ["根导线", "主板重启", "去掉这"]) {
        expect(text.includes(bad), `${file} contains ${bad}`).toBe(false);
      }
    }
  });

  it("GLOSSARY.md has rows for 复位, 条 and the UI ellipsis rule", () => {
    const g = readFileSync(join(dir, "GLOSSARY.md"), "utf8");
    expect(g).toMatch(/\|[^|\n]*reset[^|\n]*\|\s*复位\s*\|/);
    expect(g).toMatch(/\|[^|\n]*wire[^|\n]*measure[^|\n]*\|[^|\n]*条[^|\n]*\|/);
    expect(g).toContain("UI ellipsis: …");
  });

  it("powerWrongPlace.highWhat says 它 for one victim with no limit, 它们 for several", () => {
    const one = powerWrongPlaceMessages.zh.highWhat("5 V 电源", false, { value: 12 }, ["A"], undefined);
    expect(one).toContain("它承受不了这么高的电压");
    expect(one).not.toContain("它们");
    const two = powerWrongPlaceMessages.zh.highWhat("5 V 电源", false, { value: 12 }, ["A", "B"], undefined);
    expect(two).toContain("它们承受不了这么高的电压");
  });
});
