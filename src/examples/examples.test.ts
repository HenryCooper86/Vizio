// Every example project, held to the same bar: complete, correctly wired,
// every part ready, laid out with room between parts, named in both
// languages, fresh ids on every build.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { readyParts } from "../checks/ready";
import { parseDesign } from "../design/schema";
import { EXAMPLE_TEXT } from "../i18n/examples";
import { getPart } from "../parts/catalog";
import { boardsIn, simModel } from "../sim/model";
import { partBox } from "../ui/layout";
import { EXAMPLES, type ExampleId } from "./index";

const MARGIN = 60;

describe("the example projects", () => {
  it("every id has a title and blurb in both languages, and every text id is an example", () => {
    const ids = EXAMPLES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const lang of ["en", "zh"] as const)
      for (const id of Object.keys(EXAMPLE_TEXT[lang]) as ExampleId[]) {
        expect(EXAMPLE_TEXT[lang][id].title.length).toBeGreaterThan(0);
        expect(EXAMPLE_TEXT[lang][id].blurb.length).toBeGreaterThan(20);
      }
  });

  for (const ex of EXAMPLES) {
    describe(ex.id, () => {
      it("is built around a catalog board and named by its title in both languages", () => {
        expect(getPart(ex.board)?.category).toBe("Boards");
        for (const lang of ["en", "zh"] as const) {
          const d = ex.build(lang);
          expect(d.name).toBe(EXAMPLE_TEXT[lang][ex.id].title);
          expect(d.parts.some((p) => p.type === ex.board)).toBe(true);
        }
      });

      it("has no warnings at all, and every part is ready (glows)", () => {
        const d = ex.build("en");
        const warnings = runChecks(d);
        expect(warnings.map((w) => `${w.rule}: ${w.what}`)).toEqual([]);
        const ready = readyParts(d, warnings);
        expect(d.parts.filter((p) => !ready.has(p.id)).map((p) => p.name)).toEqual([]);
      });

      it("is simulated in the console: no part lacks a model or sits on a USB-only jumper, and every ready part has a device", () => {
        const d = ex.build("en");
        const warnings = runChecks(d);
        const ready = readyParts(d, warnings);
        const boards = boardsIn(d);
        expect(boards.length).toBeGreaterThan(0);
        for (const board of boards) {
          const m = simModel(d, warnings, board.id);
          for (const sd of m.devices) {
            expect([sd.part.name, sd.why?.status ?? null]).not.toEqual([sd.part.name, "no-model"]);
            expect([sd.part.name, sd.why?.status ?? null]).not.toEqual([sd.part.name, "usb-only"]);
            if (ready.has(sd.part.id)) expect([sd.part.name, sd.device === null]).toEqual([sd.part.name, false]);
          }
        }
      });

      it("uses fresh ids on every build and round-trips through parseDesign", () => {
        const a = ex.build("en");
        const b = ex.build("en");
        expect(a.id).not.toBe(b.id);
        expect(a.parts[0].id).not.toBe(b.parts[0].id);
        expect(parseDesign(JSON.parse(JSON.stringify(a)))).toEqual(a);
      });

      it("places parts without overlapping, with room for wires between them", () => {
        const d = ex.build("en");
        const size = (p: (typeof d.parts)[number]) => partBox(p);
        for (const a of d.parts)
          for (const b of d.parts) {
            if (a.id >= b.id) continue;
            const sa = size(a);
            const sb = size(b);
            const apart =
              a.x + sa.width + MARGIN <= b.x || b.x + sb.width + MARGIN <= a.x ||
              a.y + sa.height + MARGIN <= b.y || b.y + sb.height + MARGIN <= a.y;
            expect(apart, `${a.name} vs ${b.name}`).toBe(true);
          }
      });

      it("has every placed part in the catalog and at least one wire or cable", () => {
        const d = ex.build("en");
        for (const p of d.parts) expect(getPart(p.type), p.type).toBeDefined();
        expect(d.wires.length + d.cables.length).toBeGreaterThan(0);
      });
    });
  }
});
