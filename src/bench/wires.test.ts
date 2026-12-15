import { Group, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { builder } from "../checks/testing";
import { EXAMPLES } from "../examples";
import { obstacleCar } from "../examples/obstacleCar";
import { getPart } from "../parts/catalog";
import { shapeOf, SHAPES } from "../parts/shapeData";
import { pinSpots } from "../parts/shapes";
import { resolvePins } from "../parts/types";
import { pinLabelText } from "../i18n/partText";
import { pictureModel } from "../picture/model";
import { wireNets } from "../picture/nets";
import { benchLayout } from "./layout";
import { PLATE, plateRows } from "./plates";
import { benchWires, blocks, CLEAR, endOnDesk, pinEnds, plateLabels, PLUG, toDesk, wireLook, wirePath, type End } from "./wires";

describe("pinEnds (R194)", () => {
  it("puts every end on the spot pinSpots gives the pin, and nowhere else", () => {
    for (const [type, shape] of Object.entries(SHAPES)) {
      const spots = pinSpots(shape);
      const ends = pinEnds(shape);
      expect([...ends.keys()].sort(), type).toEqual([...spots.keys()].sort());
      for (const [id, s] of spots) {
        const e = ends.get(id)!;
        // A right-angle pin's plug sits along the pin, half a pitch out from its spot; every other end is on the spot.
        const along = Math.abs(e.dir[0]) + Math.abs(e.dir[1]);
        expect(Math.hypot(e.x - s.x, e.y - s.y), `${type} ${id}`).toBeCloseTo(along ? 1.27 : 0, 5);
        expect(e.z, `${type} ${id}`).toBeGreaterThan(0);
      }
    }
  });

  it("stands a plug on a socket's mouth, over a pin standing up, and on a plated hole's pad", () => {
    const uno = pinEnds(SHAPES["arduino-uno-r3"]);
    // The Uno's sockets are 8.5 mm tall on its 1.6 mm board.
    for (const e of uno.values()) expect(e).toMatchObject({ dir: [0, 0, 1] });
    expect(Math.max(...[...uno.values()].map((e) => e.z))).toBeGreaterThan(8.5);
    const pico = pinEnds(SHAPES["pi-pico-2"]);
    const pcb = SHAPES["pi-pico-2"].features.find((f) => f.kind === "pcb")!;
    for (const e of pico.values()) expect(e.z).toBe(pcb.kind === "pcb" ? pcb.t : NaN);
  });
});

describe("benchWires (R194)", () => {
  it("ends every wire of every example on its pin's documented spot, or else on its part's plate", () => {
    for (const ex of EXAMPLES) {
      const design = ex.build("en");
      const items = benchLayout(design);
      const wires = benchWires(design, items);
      expect(wires.length, ex.id).toBe(design.wires.length + design.cables.length);
      for (const w of wires)
        for (const end of [w.a, w.b]) {
          const item = items.find((i) => i.part.id === end.part)!;
          const spot = w.kind === "wire" && item.shape ? pinSpots(item.shape).get(end.pin) : undefined;
          if (spot) {
            // On the part: its spot, moved where the layout put the part's frame.
            expect(end.onPlate, `${ex.id} ${item.part.name} ${end.pin}`).toBe(false);
            const own = pinEnds(item.shape!).get(end.pin)!;
            expect(end.at.x).toBeCloseTo(own.x + item.origin[0], 6);
            expect(end.at.y).toBeCloseTo(own.y + item.origin[1], 6);
            expect(end.at.z).toBeCloseTo(own.z + item.lift, 6);
            if (own.dir[2] === 1) {
              expect(end.at.x).toBeCloseTo(spot.x + item.origin[0], 6);
              expect(end.at.y).toBeCloseTo(spot.y + item.origin[1], 6);
            }
          } else {
            // No documented spot: a pad of its plate, never a guessed place on the part.
            expect(end.onPlate, `${ex.id} ${item.part.name} ${end.pin}`).toBe(true);
            const pad = item.plate!.pads.find((p) => p.id === end.pin && p.kind === (w.kind === "wire" ? "pin" : "port"))!;
            expect(pad).toBeDefined();
            expect(end.at).toEqual({ x: item.plate!.x + pad.x, y: item.plate!.y + pad.y, z: PLATE.t, dir: [0, 0, 1] });
          }
        }
    }
  });

  it("puts the car's L298N screw terminals and the motors' leads on plates, and the Uno's header pins on the Uno", () => {
    const design = obstacleCar("en");
    const items = benchLayout(design);
    const wires = benchWires(design, items);
    const of = (type: string) => items.find((i) => i.part.type === type)!;
    const uno = of("arduino-uno-r3");
    expect(uno.plate).toBeNull();
    for (const w of wires) for (const e of [w.a, w.b]) if (e.part === uno.part.id) expect(e.onPlate).toBe(false);
    const driver = of("l298n");
    const spots = pinSpots(shapeOf("l298n")!);
    expect(driver.plate!.pads.map((p) => p.id).every((id) => !spots.has(id))).toBe(true);
    expect(of("tt-gear-motor").plate!.pads.map((p) => p.id).sort()).toEqual(
      resolvePins(getPart("tt-gear-motor")!, {}).filter((p) => design.wires.some((w) => [w.a, w.b].some((e) => e.part === of("tt-gear-motor").part.id && e.pin === p.id))).map((p) => p.id).sort(),
    );
  });

  it("labels each plate's pads with the pins' printed labels, in the maker's language", () => {
    const design = obstacleCar("en");
    for (const item of benchLayout(design)) {
      if (!item.plate) continue;
      const pins = resolvePins(getPart(item.part.type)!, item.part.settings);
      expect(plateLabels(design, item, "zh")).toEqual(item.plate.pads.map((p) => pinLabelText("zh", pins.find((x) => x.id === p.id)!.label)));
    }
  });

  it("colours a wire by the Picture view's own nets", () => {
    for (const ex of EXAMPLES) {
      const design = ex.build("en");
      const nets = wireNets(design);
      for (const w of pictureModel(design, "en", { simple: true }).wires) expect(nets.get(w.id), ex.id).toEqual({ type: w.type, net: w.net });
      for (const w of benchWires(design, benchLayout(design))) if (w.kind === "wire") expect(w.net).toEqual(nets.get(w.id));
    }
  });

  it("fans wires between the same two parts out side by side", () => {
    const design = obstacleCar("en");
    const wires = benchWires(design, benchLayout(design));
    const pair = (w: (typeof wires)[number]) => [w.a.part, w.b.part].sort().join();
    for (const w of wires) {
      const group = wires.filter((x) => pair(x) === pair(w)).map((x) => x.spread);
      expect(group.reduce((a, b) => a + b, 0)).toBeCloseTo(0, 9);
      expect(new Set(group).size).toBe(group.length);
    }
  });

  it("gives a plate to a wired part with no shape (an own part) and none to an unwired one", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const led = b.add("led-5mm");
    const loose = b.add("led-5mm");
    b.wire([uno, "d9"], [led, "anode"]);
    const items = benchLayout(b.design);
    expect(items.find((i) => i.part.id === loose)!.plate).toBeNull();
    const plate = items.find((i) => i.part.id === led)!.plate!;
    expect(plate.pads.map((p) => p.id)).toEqual(plateRows(b.design, b.design.parts.find((p) => p.id === led)!).map((r) => r.id));
    expect(plate.pads.map((p) => p.id)).toEqual(["anode"]);
  });
});

describe("where the maker put the parts (R173, R194)", () => {
  it("moves and turns an end exactly as the stage's outer and inner groups do", () => {
    const design = obstacleCar("en");
    const items = benchLayout(design);
    for (const item of items) {
      for (const turn of [0, 1, 2, 3]) {
        const place = { x: 12.5, y: -30, turn };
        const cx = item.x + item.size[0] / 2, cy = item.y + item.size[1] / 2;
        const outer = new Group(), inner = new Group();
        outer.add(inner);
        inner.position.set(-cx, -cy, 0);
        outer.position.set(cx + place.x, cy + place.y, 0);
        outer.rotation.z = (turn * Math.PI) / 2;
        outer.updateMatrixWorld(true);
        const p = new Vector3(item.x + 3, item.y + 7, 5);
        const want = inner.localToWorld(p.clone());
        const got = toDesk(item, place, [p.x, p.y, p.z]);
        expect(got[0]).toBeCloseTo(want.x, 9);
        expect(got[1]).toBeCloseTo(want.y, 9);
        expect(got[2]).toBeCloseTo(want.z, 9);
      }
    }
  });

  it("turns an end's direction with its part", () => {
    const item = benchLayout(obstacleCar("en"))[0];
    const e: End = { x: item.x, y: item.y, z: 3, dir: [1, 0, 0] };
    expect(endOnDesk(item, { x: 0, y: 0, turn: 1 }, e).dir).toEqual([0, 1, 0]);
    expect(endOnDesk(item, { x: 0, y: 0, turn: 2 }, e).dir).toEqual([-1, 0, 0]);
    expect(endOnDesk(item, undefined, e)).toEqual(e);
  });

  it("turns a footprint with its part", () => {
    const item = benchLayout(obstacleCar("en"))[0];
    const [flat] = blocks([item], new Map());
    const [turned] = blocks([item], new Map([[item.part.id, { x: 0, y: 0, turn: 1 }]]));
    expect(turned.x1 - turned.x0).toBeCloseTo(flat.y1 - flat.y0, 9);
    expect(turned.y1 - turned.y0).toBeCloseTo(flat.x1 - flat.x0, 9);
    expect((turned.x0 + turned.x1) / 2).toBeCloseTo((flat.x0 + flat.x1) / 2, 9);
  });
});

describe("wirePath (R194)", () => {
  const up = (x: number, y: number, z: number): End => ({ x, y, z, dir: [0, 0, 1] });

  it("starts and ends at the tops of the two plugs", () => {
    const pts = wirePath(up(0, 0, 10), up(80, 20, 3), []);
    expect(pts[0]).toEqual([0, 0, 10 + PLUG.length]);
    expect(pts[pts.length - 1]).toEqual([80, 20, 3 + PLUG.length]);
  });

  it("leaves a sideways plug sideways before it climbs", () => {
    const pts = wirePath({ x: 0, y: 0, z: 2, dir: [1, 0, 0] }, up(60, 0, 2), []);
    expect(pts[0]).toEqual([PLUG.length, 0, 2]);
    expect(pts[1][0]).toBeGreaterThan(pts[0][0]);
  });

  it("arcs over a tall part it crosses, by the clearance", () => {
    const tall = { x0: 30, y0: -20, x1: 50, y1: 20, h: 60 };
    const pts = wirePath(up(0, 0, 2), up(80, 0, 2), [tall]);
    const middle = pts.slice(2, -2);
    for (const p of middle) expect(p[2]).toBeGreaterThanOrEqual(tall.h + CLEAR);
    // A part off to one side doesn't raise it.
    const aside = wirePath(up(0, 0, 2), up(80, 0, 2), [{ ...tall, y0: 40, y1: 60 }]);
    expect(Math.max(...aside.map((p) => p[2]))).toBeLessThan(tall.h);
  });

  it("fans a wire out sideways by its spread, and never lower", () => {
    const flat = wirePath(up(0, 0, 2), up(80, 0, 2), [], 0);
    const fanned = wirePath(up(0, 0, 2), up(80, 0, 2), [], -2);
    const mid = Math.floor(flat.length / 2);
    expect(fanned[mid][1]).not.toBeCloseTo(flat[mid][1], 3);
    expect(fanned[mid][2]).toBeGreaterThanOrEqual(flat[mid][2]);
  });
});

describe("wireLook (R194)", () => {
  it("tints a supply, glows a high, and leaves low, floating and ground dark", () => {
    expect(wireLook({ state: "power" }, undefined, false)).toMatchObject({ pattern: "steady", speed: 0 });
    expect(wireLook({ state: "high" }, undefined, false)).toMatchObject({ pattern: "steady", speed: 0 });
    for (const state of ["low", "float", "ground"] as const) expect(wireLook({ state }, "forward", false).pattern).toBe("none");
    expect(wireLook(undefined, "forward", false).pattern).toBe("none");
  });

  it("moves a pulse only along a wire whose way is known, the way it runs, faster for a larger duty", () => {
    expect(wireLook({ state: "pwm", amount: 0.5 }, undefined, false)).toMatchObject({ pattern: "steady", speed: 0 });
    const slow = wireLook({ state: "pwm", amount: 0.2 }, "forward", false);
    const fast = wireLook({ state: "pwm", amount: 0.9 }, "forward", false);
    expect(slow.pattern).toBe("pulse");
    expect(fast.speed).toBeGreaterThan(slow.speed);
    expect(wireLook({ state: "pwm", amount: 0.9 }, "backward", false).speed).toBe(-fast.speed);
    expect(wireLook({ state: "high" }, "forward", false)).toMatchObject({ pattern: "pulse" });
  });

  it("leaves a stopped motor's wire dark and runs a driven one's current its own way (R195)", () => {
    expect(wireLook({ state: "high", idle: true }, "forward", false).pattern).toBe("none");
    const slow = wireLook({ state: "low", drive: 0.2, flow: "backward" }, undefined, false);
    const fast = wireLook({ state: "high", drive: 0.9, flow: "forward" }, undefined, false);
    expect(slow.pattern).toBe("pulse");
    expect(slow.speed).toBeLessThan(0);
    expect(fast.speed).toBeGreaterThan(-slow.speed);
    expect(wireLook({ state: "high", drive: 0.9 }, undefined, false)).toMatchObject({ pattern: "steady", speed: 0 });
    expect(wireLook({ state: "high", drive: 0.9, flow: "forward" }, undefined, true)).toMatchObject({ pattern: "steady", speed: 0 });
    expect(wireLook({ state: "bus" }, "forward", false)).toMatchObject({ pattern: "dots", speed: 0 });
  });

  it("dots a bus, and holds every pattern still with reduced motion", () => {
    expect(wireLook({ state: "bus" }, undefined, false)).toMatchObject({ pattern: "dots", speed: 0 });
    for (const live of [{ state: "pwm", amount: 0.7 }, { state: "high" }, { state: "bus" }] as const) {
      const look = wireLook(live, "forward", true);
      expect(look.speed).toBe(0);
      expect(look.pattern).toBe("steady");
    }
  });

  it("glows an analog level as strongly as it is", () => {
    expect(wireLook({ state: "analog", amount: 0.8 }, undefined, false).glow).toBeGreaterThan(wireLook({ state: "analog", amount: 0.2 }, undefined, false).glow);
    expect(wireLook({ state: "analog", amount: 0 }, undefined, false).pattern).toBe("none");
  });
});
