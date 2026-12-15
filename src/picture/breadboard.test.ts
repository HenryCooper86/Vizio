// The breadboard of the Picture view (R187): its holes and strips, which parts
// go in and how, and what the model makes of every example on it.
import { describe, expect, it } from "vitest";
import { placeInPicture, tidyPicture } from "../design/commands";
import { addPart, addWire } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { EXAMPLES } from "../examples";
import { getPart } from "../parts/catalog";
import { resolvePins } from "../parts/types";
import { BOARD, COLUMNS, HOLES, holeAt, holeName, holeNear, PITCH, PLUGS, railHoles, rowsOf, snapToHoles, straddleRows, stripHoles, stripOf } from "./breadboard";
import { overlaps, pictureModel, pictureParts, pictureSpots } from "./model";

const P = PITCH;

describe("the breadboard's holes", () => {
  it("has 630 in its field and 200 on its rails, each hole its own", () => {
    expect(HOLES).toHaveLength(COLUMNS * 10);
    expect(railHoles()).toHaveLength(200);
    for (const h of HOLES) expect(holeNear(holeAt(h))).toEqual(h);
    expect(new Set(HOLES.map(holeName)).size).toBe(630);
  });

  it("joins a–e of a column, and f–j, never across the gap or to the next column", () => {
    const strips = new Map<string, number>();
    for (const h of HOLES) strips.set(stripOf(h), (strips.get(stripOf(h)) ?? 0) + 1);
    expect(strips.size).toBe(126);
    expect([...strips.values()].every((n) => n === 5)).toBe(true);
    expect(stripOf({ col: 7, row: 4 })).not.toBe(stripOf({ col: 7, row: 5 }));
    expect(stripOf({ col: 7, row: 0 })).not.toBe(stripOf({ col: 8, row: 0 }));
    expect(stripHoles("12f").map(holeName)).toEqual(["f12", "g12", "h12", "i12", "j12"]);
    expect(stripHoles("3a").map(holeName)).toEqual(["e3", "d3", "c3", "b3", "a3"]);
  });

  it("takes a pin within half a millimetre of a hole, and nothing in the gap or off the board", () => {
    expect(holeNear({ x: 2.54 * 4 + 0.3, y: 0.3 })).toEqual({ col: 5, row: 0 });
    expect(holeNear({ x: 2.54 * 4 + 0.6, y: 0 })).toBeNull();
    expect(holeNear({ x: 0, y: 5 * P })).toBeNull();
    expect(holeNear({ x: -P, y: 0 })).toBeNull();
    expect(holeNear({ x: 63 * P, y: 0 })).toBeNull();
  });
});

describe("what goes into it", () => {
  it("reads one or two level rows on the 2.54 mm grid, and nothing else", () => {
    const row = (y: number, n: number, x0 = 0) => Array.from({ length: n }, (_, i) => ({ x: x0 + i * P, y }));
    expect(rowsOf(row(1, 4))).toEqual([1]);
    expect(rowsOf([...row(0, 3), ...row(7 * P, 3)])).toEqual([0, 7 * P]);
    expect(rowsOf([...row(0, 3), ...row(7 * P + 1, 3)])).toBeNull();
    expect(rowsOf([...row(0, 2), ...row(2 * P, 2)])).toBeNull();
    expect(rowsOf([...row(0, 2), { x: 1.2, y: 0 }])).toBeNull();
    expect(rowsOf([...row(0, 1), ...row(P, 1), ...row(2 * P, 1)])).toBeNull();
    expect(rowsOf([])).toBeNull();
  });

  it("puts a part across the gap with as many free holes outside it on each side as can be", () => {
    expect(straddleRows(7)).toEqual([2, 7]); // the Picos: c and h, two free on each side
    expect(straddleRows(6)).toEqual([2, 7].map((r, i) => (i ? 6 : r)));
    expect(straddleRows(9)).toEqual([1, 8]); // the S3 and C3: b and i, one each
    expect(straddleRows(10)).toEqual([0, 8]); // the DevKitC: a and i, none above
    expect(straddleRows(3)).toEqual([4, 5]); // e and f
    expect(straddleRows(12)).toBeNull();
  });

  it("only takes parts whose every pin's place a maker's document gives, in rows it can hold", () => {
    for (const type of PLUGS) {
      let d = newDesign();
      d = addPart(d, type, { x: 0, y: 0 }).design;
      const def = getPart(type)!;
      const pins = resolvePins(def, d.parts[0].settings).filter((p) => !p.port).map((p) => p.id);
      const laid = pictureParts(d, "en", undefined, "breadboard")[0];
      expect(laid.list?.pads.filter((x) => x.kind === "pin") ?? [], type).toEqual([]);
      expect(laid.pins.map((p) => p.pin).sort(), type).toEqual([...pins].sort());
      // Alone on the board, it is in.
      expect(pictureModel(d, "en", { view: "breadboard" }).breadboard!.plugged, type).toEqual([d.parts[0].id]);
    }
  });

  it("drops a dragged part into the holes when its pins come near them", () => {
    const pins = [{ x: -1.27, y: 0 }, { x: 1.27, y: 0 }];
    expect(snapToHoles({ x: 10 * P + 1.27 + 0.8, y: 0.6 }, pins)).toEqual({ x: 10 * P + 1.27, y: 0 });
    expect(snapToHoles({ x: 10 * P, y: 5 * P }, pins)).toEqual({ x: 10 * P, y: 5 * P });
  });
});

const bread = (d: Design) => pictureModel(d, "en", { view: "breadboard" });

describe("every example on a breadboard", () => {
  for (const ex of EXAMPLES) {
    it(`${ex.id}: plugged parts in holes, nothing on top of anything, a jumper per wire from a free hole of its pin's strip`, () => {
      const d = ex.build("en");
      const pic = bread(d);
      const b = pic.breadboard!;
      // Vizio's own layout never joins what the design keeps apart.
      expect(b.joins).toEqual([]);
      const plugged = pic.parts.filter((p) => b.plugged.includes(p.id));
      for (const p of plugged) for (const q of p.pins) expect(holeNear(q.at), `${p.name} ${q.pin}`).not.toBeNull();
      const loose = pic.parts.filter((p) => !b.plugged.includes(p.id));
      const taken = [BOARD, ...plugged.map((p) => p.block)];
      for (const [i, p] of loose.entries()) {
        for (const r of taken) expect(overlaps(p.block, r), p.name).toBe(false);
        for (const q of loose.slice(i + 1)) expect(overlaps(p.block, q.block), `${p.name} / ${q.name}`).toBe(false);
      }
      for (const [i, p] of plugged.entries()) for (const q of plugged.slice(i + 1)) expect(overlaps(p.body, q.body), `${p.name} / ${q.name}`).toBe(false);
      const holes: string[] = [];
      const pinHoles = new Set(plugged.flatMap((p) => p.pins.map((q) => holeName(holeNear(q.at)!))));
      for (const w of pic.wires) {
        expect(w.points[0]).toEqual(w.a.at);
        for (const e of [w.a, w.b]) {
          if (!b.plugged.includes(e.part) || w.strip) continue;
          const pin = holeNear(pic.parts.find((p) => p.id === e.part)!.pins.find((q) => q.pin === e.pin)!.at)!;
          if (!e.hole) {
            expect(b.crowded).toContainEqual({ part: e.part, pin: e.pin });
            continue;
          }
          const hole = holeNear(e.at)!;
          expect(stripOf(hole), `${e.pin}`).toBe(stripOf(pin));
          expect(pinHoles.has(e.hole)).toBe(false);
          for (const p of pic.parts) expect(e.at.x > p.body.x + 0.3 && e.at.x < p.body.x + p.body.w - 0.3 && e.at.y > p.body.y + 0.3 && e.at.y < p.body.y + p.body.h - 0.3, `${e.hole} under ${p.name}`).toBe(false);
          holes.push(e.hole);
        }
        if (w.strip) expect(stripOf(holeNear(w.a.at)!)).toBe(stripOf(holeNear(w.b.at)!));
      }
      expect(new Set(holes).size).toBe(holes.length);
      expect(pic.wires).toHaveLength(d.wires.length);
    });
  }

  it("plugs in the boards that fit, and says the DevKitC covers one side's holes", () => {
    const of = (id: string) => bread(EXAMPLES.find((e) => e.id === id)!.build("en")).breadboard!;
    expect(of("nano-turntable").plugged).toHaveLength(1);
    expect(of("nano-turntable").crowded).toEqual([]);
    expect(of("esp32-radar").crowded.length).toBeGreaterThan(0);
    expect(of("obstacle-car").plugged).toHaveLength(1); // the HC-SR04; the Uno has sockets
  });
});

describe("the breadboard's own places", () => {
  const turntable = () => EXAMPLES.find((e) => e.id === "nano-turntable")!.build("en");

  it("flags a strip that joins pins the design keeps apart, and a module turned along a strip", () => {
    const d = turntable();
    const nano = d.parts.find((p) => p.type === "arduino-nano")!;
    let x = addPart(d, "bme280", { x: 0, y: 0 }).design;
    const bme = x.parts.at(-1)!;
    const spots = pictureSpots(x, "en", "breadboard");
    // The sensor's first pin into the strip of one of the Nano's pins.
    const nanoPin = pictureParts(x, "en", undefined, "breadboard").find((p) => p.id === nano.id)!.pins[3].at;
    const sensor = pictureParts(x, "en", undefined, "breadboard").find((p) => p.id === bme.id)!;
    const first = sensor.pins[0].at;
    const strip = stripOf(holeNear(nanoPin)!);
    const free = stripHoles(strip).map(holeAt).find((h) => Math.abs(h.y - nanoPin.y) > 1)!;
    spots.set(bme.id, { x: sensor.centre.x + free.x - first.x, y: sensor.centre.y + free.y - first.y, turn: sensor.turn || undefined });
    x = placeInPicture(x, spots, "breadboard");
    const pic = bread(x);
    expect(pic.breadboard!.plugged).toContain(bme.id);
    expect(pic.breadboard!.joins.map((j) => j.strip)).toContain(strip);
    // Wired to each other, the two pins are one net, and the strip only does what the design says.
    const joined = pic.breadboard!.joins.find((j) => j.strip === strip)!.pins;
    const wired = addWire(x, joined[0], joined[1]).design;
    expect(bread(wired).breadboard!.joins.map((j) => j.strip)).not.toContain(strip);
    expect(bread(wired).wires.at(-1)!.strip).toBe(true);
  });

  it("keeps its places apart from the picture's, and tidies only its own", () => {
    const d = turntable();
    const bb = placeInPicture(d, pictureSpots(d, "en", "breadboard"), "breadboard");
    expect(bb.parts.every((p) => p.breadboard && !p.picture)).toBe(true);
    const both = placeInPicture(bb, pictureSpots(bb, "en"));
    expect(tidyPicture(both, "breadboard").parts.every((p) => p.picture && !p.breadboard)).toBe(true);
    const at = (x: Design) => bread(x).parts.map((p) => [Math.round(p.centre.x * 100) / 100, Math.round(p.centre.y * 100) / 100]);
    expect(at(bb)).toEqual(at(d));
    expect(bread(bb).breadboard!.plugged).toEqual(bread(d).breadboard!.plugged);
  });
});
