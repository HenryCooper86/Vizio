// Version-1 designs covering every version-1 part must open exactly as they did
// before ports: same warnings (ids, text, estimates) and the same box widths
// and pin positions. v1Designs.fixture.json holds the designs and what the
// code at 46bbffa (the last commit before ports) gave for them; regenerate it
// only from that commit.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { partBox } from "../ui/layout";
import { parseDesign } from "./schema";
import saved from "./v1Designs.fixture.json";

type Fixture = {
  generatedFrom: string;
  cases: {
    design: { id: string; parts: { id: string; type: string }[] };
    warnings: unknown[];
    boxes: Record<string, { width: number; pins: unknown[] }>;
  }[];
};

const fixture = saved as unknown as Fixture;

describe("version-1 designs with every version-1 part", () => {
  it("cover all 16 version-1 parts", () => {
    const types = new Set(
      fixture.cases.flatMap((c) => c.design.parts.map((p) => p.type)),
    );
    expect(types.size).toBe(16);
  });

  for (const c of fixture.cases) {
    it(`${c.design.id} opens with the same warnings and pin positions`, () => {
      const d = parseDesign(JSON.parse(JSON.stringify(c.design)));
      expect(d.cables).toEqual([]);
      expect(runChecks(d)).toEqual(c.warnings);
      for (const p of d.parts) {
        const box = partBox(p);
        expect(
          {
            width: box.width,
            pins: box.pins.map((q) => [q.pin, q.side, q.x, q.y]),
          },
          p.id,
        ).toEqual(c.boxes[p.id]);
      }
    });
  }
});
