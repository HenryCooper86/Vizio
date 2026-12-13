// The twelve challenges, held to one bar: the faulty robot raises its own
// check and no other, the reference fix leaves nothing and every part ready,
// nothing overlaps and no wire runs behind a part, and every id has its text
// in both languages.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { readyParts } from "../checks/ready";
import { RULE_ORDER } from "../checks/types";
import { parseDesign } from "../design/schema";
import type { Design } from "../design/types";
import { GUIDE } from "../i18n/guide";
import { CHALLENGE_TEXT } from "../i18n/challenges";
import { getPart } from "../parts/catalog";
import { partBox } from "../ui/layout";
import { routeWires } from "../ui/routing";
import { CHALLENGES, challengeDef } from "./defs";
import { CHALLENGE_IDS } from "./ids";

const MARGIN = 60;

const overlaps = (d: Design): string[] => {
  const out: string[] = [];
  for (const a of d.parts)
    for (const b of d.parts) {
      if (a.id >= b.id) continue;
      const sa = partBox(a);
      const sb = partBox(b);
      const apart =
        a.x + sa.width + MARGIN <= b.x || b.x + sb.width + MARGIN <= a.x || a.y + sa.height + MARGIN <= b.y || b.y + sb.height + MARGIN <= a.y;
      if (!apart) out.push(`${a.name} / ${b.name}`);
    }
  return out;
};

/** Wires whose route runs through the inside of a part's box. */
const behindParts = (d: Design): string[] => {
  const routes = routeWires(d);
  const out: string[] = [];
  for (const w of d.wires) {
    const pts = routes.get(w.id);
    if (!pts) continue;
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1];
      const q = pts[i];
      for (const part of d.parts) {
        const { width, height } = partBox(part);
        const horizontal = p.y === q.y;
        const [a0, a1, b0, b1] = horizontal ? [part.y, part.y + height, part.x, part.x + width] : [part.x, part.x + width, part.y, part.y + height];
        const at = horizontal ? p.y : p.x;
        const lo = horizontal ? Math.min(p.x, q.x) : Math.min(p.y, q.y);
        const hi = horizontal ? Math.max(p.x, q.x) : Math.max(p.y, q.y);
        if (at > a0 + 0.5 && at < a1 - 0.5 && Math.min(hi, b1) - Math.max(lo, b0) > 0.5) out.push(`${w.id} behind ${part.name}`);
      }
    }
  }
  return out;
};

describe("the challenges", () => {
  it("are twelve, one per check, in the ids' order, each id once", () => {
    expect(CHALLENGES.map((c) => c.id)).toEqual([...CHALLENGE_IDS]);
    expect(CHALLENGES.map((c) => c.rule).sort()).toEqual([...RULE_ORDER].sort());
    expect(new Set(CHALLENGE_IDS).size).toBe(12);
  });

  it("have a title and a one-line brief in both languages, and the brief never names a check or the fault", () => {
    for (const lang of ["en", "zh"] as const)
      for (const id of CHALLENGE_IDS) {
        const t = CHALLENGE_TEXT[lang].challenges[id];
        expect(t.title.length).toBeGreaterThan(0);
        expect(t.brief.length).toBeGreaterThan(15);
        expect(t.brief).not.toMatch(/\n/);
        for (const name of Object.values(CHALLENGE_TEXT[lang].checks)) expect(t.brief).not.toContain(name);
      }
  });

  it("name the checks as the user guide does", () => {
    for (const lang of ["en", "zh"] as const)
      for (const rule of RULE_ORDER) expect(CHALLENGE_TEXT[lang].checks[rule], `${lang} ${rule}`).toBe(GUIDE[lang].warnings.rules[rule].name);
  });

  for (const c of CHALLENGES) {
    describe(c.id, () => {
      it("raises its own check and no other", () => {
        const rules = [...new Set(runChecks(c.build("en")).map((w) => w.rule))];
        expect(rules).toEqual([c.rule]);
      });

      it("is quiet after the reference fix, with every part ready", () => {
        const fixed = c.fix(c.build("en"));
        const warnings = runChecks(fixed);
        expect(warnings.map((w) => `${w.rule}: ${w.what}`)).toEqual([]);
        const ready = readyParts(fixed, warnings);
        expect(fixed.parts.filter((p) => !ready.has(p.id)).map((p) => p.name)).toEqual([]);
      });

      it("is a small robot of catalog parts with a wire or cable, fresh ids on every build, and round-trips", () => {
        const d = c.build("en");
        expect(d.parts.length).toBeGreaterThanOrEqual(2);
        expect(d.parts.length).toBeLessThanOrEqual(6);
        for (const p of d.parts) expect(getPart(p.type), p.type).toBeDefined();
        expect(d.wires.length + d.cables.length).toBeGreaterThan(0);
        expect(c.build("en").id).not.toBe(d.id);
        expect(parseDesign(JSON.parse(JSON.stringify(d)))).toEqual(d);
        expect(d.name).toBe(CHALLENGE_TEXT.en.challenges[c.id].title);
        expect(c.build("zh").name).toBe(CHALLENGE_TEXT.zh.challenges[c.id].title);
      });

      it("keeps its parts apart with room for wires, and no wire behind a part, before and after the fix", () => {
        const d = c.build("en");
        const fixed = c.fix(d);
        for (const x of [d, fixed]) {
          expect(overlaps(x)).toEqual([]);
          expect(behindParts(x)).toEqual([]);
        }
      });

      it("is mended by edits that keep every part", () => {
        const d = c.build("en");
        const fixed = c.fix(d);
        for (const p of d.parts) expect(fixed.parts.some((q) => q.id === p.id)).toBe(true);
      });
    });
  }

  it("challengeDef finds each by id", () => {
    for (const id of CHALLENGE_IDS) expect(challengeDef(id).id).toBe(id);
  });
});
