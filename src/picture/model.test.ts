// The Picture view's layout (R182, R186), held on every example project: no two
// parts (with their names, labels and lists) overlap, every wire has both ends,
// each on its pin's real spot or on its part's list, no wire runs over a part,
// and the layout is the same every time for the same design.
import { describe, expect, it } from "vitest";
import { addPart, addWire, deleteWire, placeInPicture, tidyPicture } from "../design/commands";
import { newDesign as emptyDesign } from "../design/schema";
import type { Design } from "../design/types";
import { EXAMPLES } from "../examples";
import { obstacleCar } from "../examples/obstacleCar";
import { getPart } from "../parts/catalog";
import { SHAPES } from "../parts/shapeData";
import { pinSpots } from "../parts/shapes";
import { resolvePins } from "../parts/types";
import { LIST_MAX, overlaps, pictureModel, pictureParts, pictureSpots, toPicture, type PicPart, type Point, type Rect } from "./model";

/** How far the run p→q is inside `r`. */
function inside(p: Point, q: Point, r: Rect): number {
  const x0 = Math.max(Math.min(p.x, q.x), r.x), x1 = Math.min(Math.max(p.x, q.x), r.x + r.w);
  const y0 = Math.max(Math.min(p.y, q.y), r.y), y1 = Math.min(Math.max(p.y, q.y), r.y + r.h);
  return x1 < x0 || y1 < y0 ? 0 : x1 - x0 + y1 - y0;
}
const byType = (d: Design, parts: PicPart[], type: string) => parts.find((p) => p.id === d.parts.find((x) => x.type === type)!.id)!;

describe("the picture's layout", () => {
  it("has the examples to hold it to", () => expect(EXAMPLES.length).toBeGreaterThanOrEqual(24));

  for (const ex of EXAMPLES) {
    it(`${ex.id}: no two parts overlap, every wire has both ends, and none runs over a part`, () => {
      for (const lang of ["en", "zh"] as const) {
        const d = ex.build(lang);
        const pic = pictureModel(d, lang);
        expect(pic.parts).toHaveLength(d.parts.length);
        for (let i = 0; i < pic.parts.length; i++)
          for (let j = i + 1; j < pic.parts.length; j++)
            expect(overlaps(pic.parts[i].block, pic.parts[j].block), `${pic.parts[i].name} / ${pic.parts[j].name}`).toBe(false);
        expect(pic.wires.map((w) => w.id)).toEqual(d.wires.map((w) => w.id));
        for (const w of pic.wires) {
          const wire = d.wires.find((x) => x.id === w.id)!;
          expect([w.a.part, w.a.pin, w.b.part, w.b.pin]).toEqual([wire.a.part, wire.a.pin, wire.b.part, wire.b.pin]);
          expect(w.points[0]).toEqual(w.a.at);
          expect(w.points.at(-1)).toEqual(w.b.at);
          for (const end of [w.a, w.b]) {
            const p = pic.parts.find((x) => x.id === end.part)!;
            if (end.onList) expect(p.list?.pads.some((pad) => pad.kind === "pin" && pad.pin === end.pin), end.pin).toBe(true);
            else expect(p.pins.some((x) => x.pin === end.pin), end.pin).toBe(true);
          }
          // Past another part's body a wire goes round, never over.
          for (const p of pic.parts) {
            if (p.id === w.a.part || p.id === w.b.part) continue;
            const over = w.points.slice(1).reduce((n, q, i) => n + inside(w.points[i], q, p.body), 0);
            expect(over, `${ex.id}: ${w.a.pin} to ${w.b.pin} over ${p.name}`).toBeLessThan(0.5);
          }
        }
        expect(pic.real + pic.onList).toBe(2 * d.wires.length);
        const b = pic.bounds;
        for (const p of pic.parts) expect(p.block.x >= b.x && p.block.y >= b.y && p.block.x + p.block.w <= b.x + b.w && p.block.y + p.block.h <= b.y + b.h, p.name).toBe(true);
        expect(pic.cables.length).toBe(d.cables.length);
      }
    });
  }

  it("shows every pin of a part, on the part or on its list", () => {
    for (const ex of EXAMPLES) {
      const d = ex.build("en");
      for (const p of pictureParts(d, "en", new Set(d.parts.map((x) => x.id)))) {
        const part = d.parts.find((x) => x.id === p.id)!;
        const def = getPart(part.type)!;
        const pins = resolvePins(def, part.settings).filter((x) => !x.port).map((x) => x.id);
        const pads = p.list?.pads ?? [];
        expect([...p.pins.map((x) => x.pin), ...pads.filter((x) => x.kind === "pin").map((x) => x.pin)].sort(), part.type).toEqual([...pins].sort());
        expect(pads.filter((x) => x.kind === "port").map((x) => x.pin).sort(), part.type).toEqual((def.ports ?? []).map((x) => x.id).sort());
      }
    }
  });

  it("lands a wire on the pin's real spot where the shape's data gives one, however the part is turned", () => {
    const spots = pinSpots(SHAPES["arduino-uno-r3"]);
    for (const turn of [0, 1, 2, 3] as const) {
      let d = obstacleCar("en");
      const uno = d.parts.find((p) => p.type === "arduino-uno-r3")!;
      if (turn) d = placeInPicture(d, pictureSpots(d, "en").set(uno.id, { x: 0, y: 0, turn }));
      const pic = pictureModel(d);
      const part = pic.parts.find((p) => p.id === uno.id)!;
      expect(part.turn).toBe(turn);
      let checked = 0;
      for (const w of pic.wires)
        for (const end of [w.a, w.b]) {
          if (end.part !== uno.id) continue;
          const s = spots.get(end.pin)!;
          expect(end.onList).toBe(false);
          const at = toPicture(part, s.x, s.y);
          expect(end.at.x).toBeCloseTo(at.x, 6);
          expect(end.at.y).toBeCloseTo(at.y, 6);
          checked++;
        }
      expect(checked).toBeGreaterThan(4);
    }
  });

  it("turns a part clockwise about its middle", () => {
    const d = obstacleCar("en");
    const uno = d.parts.find((p) => p.type === "arduino-uno-r3")!;
    const level = pictureParts(d, "en").find((p) => p.id === uno.id)!;
    const turned = pictureParts(placeInPicture(d, pictureSpots(d, "en").set(uno.id, { ...level.centre, turn: 1 })), "en").find((p) => p.id === uno.id)!;
    const rel = (p: PicPart, pin: string) => {
      const at = p.pins.find((x) => x.pin === pin)!.at;
      return { x: at.x - p.centre.x, y: at.y - p.centre.y };
    };
    // What was at the top is at the right; what was at the left is at the top.
    const [was, now] = [rel(level, "d13"), rel(turned, "d13")];
    expect(was.y).toBeLessThan(0);
    expect(now.x).toBeCloseTo(-was.y, 6);
    expect(now.y).toBeCloseTo(was.x, 6);
    expect(turned.pins.find((x) => x.pin === "d13")!.out).toEqual([1, 0]);
  });

  it("gives a pin no document places a pad on its part's list, named, clear of the part", () => {
    let d = emptyDesign();
    const a = addPart(d, "a4988", { x: 0, y: 0 });
    const b = addPart(a.design, "arduino-uno-r3", { x: 400, y: 0 });
    d = addWire(b.design, { part: a.partId!, pin: "step" }, { part: b.partId!, pin: "d3" }).design;
    const pic = pictureModel(d);
    const driver = pic.parts.find((p) => p.id === a.partId)!;
    expect(driver.pins).toEqual([]);
    expect(driver.list!.pads).toHaveLength(LIST_MAX);
    expect(driver.list!.more).toBeNull();
    expect(driver.list!.pads.filter((x) => x.wired).map((x) => x.pin)).toEqual(["step"]);
    expect([pic.wires[0].a.onList, pic.wires[0].b.onList, pic.onList, pic.real]).toEqual([true, false, 1, 1]);
    expect(driver.list!.rect.y).toBeGreaterThan(driver.body.y + driver.body.h);
  });

  it("folds a long list to the pins in use, and unfolds it without moving anything", () => {
    const ex = EXAMPLES.find((e) => e.id === "rdk-x5-vision")!;
    const d = ex.build("en");
    const board = d.parts.find((p) => p.type === "rdk-x5")!.id;
    const shut = pictureParts(d, "en"), open = pictureParts(d, "en", new Set([board]));
    const of = (ps: PicPart[]) => ps.find((p) => p.id === board)!;
    const { pads, more } = of(shut).list!;
    expect(pads.every((x) => x.wired)).toBe(true);
    expect(more).toMatchObject({ open: false, count: of(open).list!.pads.length - pads.length });
    expect(of(open).list!.more).toMatchObject({ open: true });
    expect(open.map((p) => p.centre)).toEqual(shut.map((p) => p.centre));
  });

  it("is the same for the same design", () => {
    expect(pictureModel(EXAMPLES[5].build("en")).parts.map((p) => p.centre)).toEqual(pictureModel(EXAMPLES[5].build("en")).parts.map((p) => p.centre));
  });

  it("doesn't move a part when a wire is drawn or taken away", () => {
    const d = obstacleCar("en");
    const uno = d.parts.find((p) => p.type === "arduino-uno-r3")!.id, motor = d.parts.find((p) => p.type === "l298n")!.id;
    const more = addWire(d, { part: uno, pin: "d3" }, { part: motor, pin: "5v" }).design;
    expect(more.wires).toHaveLength(d.wires.length + 1);
    // Vizio's own layout weighs the wires, so it is held once the maker has placed something.
    const kept = placeInPicture(d, pictureSpots(d, "en"));
    const centres = (x: Design) => pictureParts(x, "en").map((p) => p.centre);
    expect(centres(kept)).toEqual(centres(d));
    expect(centres(addWire(kept, { part: uno, pin: "d3" }, { part: motor, pin: "5v" }).design)).toEqual(centres(kept));
    expect(centres(deleteWire(kept, kept.wires[0].id))).toEqual(centres(kept));
  });

  it("puts a part added later beside the others, and gives the layout back on request", () => {
    const d = obstacleCar("en");
    const spots = pictureSpots(d, "en");
    const placed = placeInPicture(d, spots.set(d.parts[0].id, { x: -300, y: 40 }));
    const added = addPart(placed, "bme280", { x: 900, y: 700 }).design;
    const parts = pictureParts(added, "en");
    expect(parts.slice(0, -1).map((p) => p.centre)).toEqual(pictureParts(placed, "en").map((p) => p.centre));
    for (const p of parts.slice(0, -1)) expect(overlaps(p.block, parts.at(-1)!.block), p.name).toBe(false);
    expect(pictureParts(tidyPicture(placed), "en").map((p) => p.centre)).toEqual(pictureParts(d, "en").map((p) => p.centre));
  });

  it("gives each signal net its own number, and wires that meet the same one", () => {
    const d = EXAMPLES.find((e) => e.id === "mega-gps-rover")!.build("en");
    const signals = pictureModel(d).wires.filter((w) => w.type === "signal");
    const nets = new Map<string, number>();
    for (const w of signals)
      for (const e of [w.a, w.b]) {
        const k = `${e.part}:${e.pin}`;
        expect(nets.get(k) ?? w.net).toBe(w.net);
        nets.set(k, w.net);
      }
    expect(new Set(signals.map((w) => w.net)).size).toBeGreaterThan(5);
  });

  it("keeps a wire's label and a name plate off each other's pins on the Uno", () => {
    const d = obstacleCar("en");
    const uno = byType(d, pictureModel(d).parts, "arduino-uno-r3");
    const ups = uno.pins.filter((p) => p.wired && p.out[1] < 0);
    expect(ups.length).toBeGreaterThan(2);
    for (const p of ups) expect(p.at.x < uno.plate.x || p.at.x > uno.plate.x + uno.plate.w, p.pin).toBe(true);
  });

  it("draws nothing for an empty design but a small page", () => {
    const pic = pictureModel(emptyDesign());
    expect(pic.parts).toEqual([]);
    expect(pic.bounds.w).toBeGreaterThan(0);
  });
});
