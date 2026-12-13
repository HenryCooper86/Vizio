// The Picture view's layout (R182), held on every example project: no two
// parts (with their names, labels and strips) overlap, every wire has both
// ends, each on its pin's real spot or on its part's strip, and the layout is
// the same every time for the same design.
import { describe, expect, it } from "vitest";
import { addPart, addWire } from "../design/commands";
import { newDesign as emptyDesign } from "../design/schema";
import { EXAMPLES } from "../examples";
import { obstacleCar } from "../examples/obstacleCar";
import { SHAPES } from "../parts/shapeData";
import { pinSpots } from "../parts/shapes";
import { overlaps, pictureModel, toPicture } from "./model";

describe("the picture's layout (R182)", () => {
  it("has the examples to hold it to", () => expect(EXAMPLES.length).toBeGreaterThanOrEqual(24));

  for (const ex of EXAMPLES) {
    it(`${ex.id}: no two parts overlap, and every wire has both ends`, () => {
      for (const lang of ["en", "zh"] as const) {
        const d = ex.build(lang);
        const pic = pictureModel(d, lang);
        expect(pic.parts).toHaveLength(d.parts.length);
        for (let i = 0; i < pic.parts.length; i++)
          for (let j = i + 1; j < pic.parts.length; j++)
            expect(overlaps(pic.parts[i].block, pic.parts[j].block), `${pic.parts[i].name} / ${pic.parts[j].name}`).toBe(false);
        expect(pic.wires.map((w) => w.id).sort()).toEqual(d.wires.map((w) => w.id).sort());
        for (const w of pic.wires) {
          const wire = d.wires.find((x) => x.id === w.id)!;
          expect([w.a.part, w.a.pin, w.b.part, w.b.pin]).toEqual([wire.a.part, wire.a.pin, wire.b.part, wire.b.pin]);
          for (const end of [w.a, w.b]) {
            const p = pic.parts.find((x) => x.id === end.part)!;
            // An end sits inside its own part's block, on the part or on its strip.
            const r = p.block;
            expect(end.at.x >= r.x - 0.01 && end.at.x <= r.x + r.w + 0.01 && end.at.y >= r.y - 0.01 && end.at.y <= r.y + r.h + 0.01, `${ex.id} ${end.pin}`).toBe(true);
            if (end.onStrip) expect(p.strip?.pads.some((pad) => pad.pin === end.pin), end.pin).toBe(true);
          }
        }
        expect(pic.real + pic.onStrip).toBe(2 * d.wires.length);
        // The whole picture is inside its own size.
        for (const p of pic.parts) expect(p.block.x >= 0 && p.block.y >= 0 && p.block.x + p.block.w <= pic.width && p.block.y + p.block.h <= pic.height, p.name).toBe(true);
        // Cables go between parts that exist.
        expect(pic.cables.length).toBe(d.cables.length);
      }
    });
  }

  it("lands a wire on the pin's real spot where the shape's data gives one", () => {
    const d = obstacleCar("en");
    const pic = pictureModel(d);
    const uno = d.parts.find((p) => p.type === "arduino-uno-r3")!;
    const part = pic.parts.find((p) => p.id === uno.id)!;
    const spots = pinSpots(SHAPES["arduino-uno-r3"]);
    let checked = 0;
    for (const w of pic.wires)
      for (const end of [w.a, w.b]) {
        if (end.part !== uno.id) continue;
        const s = spots.get(end.pin);
        expect(s, end.pin).toBeTruthy();
        expect(end.onStrip).toBe(false);
        const at = toPicture(part, s!.x, s!.y);
        expect(end.at.x).toBeCloseTo(at.x, 6);
        expect(end.at.y).toBeCloseTo(at.y, 6);
        checked++;
      }
    expect(checked).toBeGreaterThan(4);
  });

  it("gives an unmapped pin a pad on its part's strip, and a part with no drawing a card", () => {
    let d = emptyDesign();
    const a = addPart(d, "a4988", { x: 0, y: 0 });
    const b = addPart(a.design, "arduino-uno-r3", { x: 400, y: 0 });
    d = addWire(b.design, { part: a.partId!, pin: "step" }, { part: b.partId!, pin: "d3" }).design;
    const pic = pictureModel(d);
    const driver = pic.parts.find((p) => p.id === a.partId)!;
    expect(driver.strip?.pads.map((x) => x.pin)).toEqual(["step"]);
    expect(pic.wires[0].a.onStrip).toBe(true);
    expect(pic.wires[0].b.onStrip).toBe(false);
    expect(pic.onStrip).toBe(1);
    expect(pic.real).toBe(1);
    // The strip is under the part, clear of its body.
    expect(driver.strip!.rect.y).toBeGreaterThan(driver.body.y + driver.body.h);
  });

  it("is the same for the same design", () => {
    const d = EXAMPLES[5].build("en");
    expect(JSON.stringify(pictureModel(d))).toBe(JSON.stringify(pictureModel(d)));
  });

  it("keeps the diagram's arrangement: a part left of another stays left of it", () => {
    const d = obstacleCar("en");
    const pic = pictureModel(d);
    const byId = new Map(pic.parts.map((p) => [p.id, p]));
    const [l, r] = [...d.parts].sort((a, b) => a.x - b.x);
    expect(byId.get(l.id)!.block.x).toBeLessThan(byId.get(r.id)!.block.x);
  });

  it("draws nothing for an empty design but a small page", () => {
    const pic = pictureModel(emptyDesign());
    expect(pic.parts).toEqual([]);
    expect(pic.width).toBeGreaterThan(0);
  });
});
