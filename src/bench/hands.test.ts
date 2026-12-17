// Hands on the bench (R215): every control is found where its part stands,
// however the maker moved or turned it; a drag reads in the part's own frame;
// each control's pieces move the way the Picture view draws them.

import { Euler, Matrix4, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { addPart } from "../design/commands";
import { newDesign } from "../design/schema";
import { CATALOG, getPart } from "../parts/catalog";
import { shapeOf } from "../parts/shapeData";
import type { Feature } from "../parts/shapes";
import { controlsOf, controlState, DETENT_DEG, POT_TRAVEL } from "../picture/controls";
import type { SimVisual } from "../sim/types";
import {
  benchControls, controlAt, LEVER_REST, controlPose, controlRig, controlStates, deskToShape, handPoint, PRESS_MM, pressedNow, screensNow, shapeToDesk, STICK_LEAN, visualWords,
} from "./hands";
import { benchLayout } from "./layout";

const WITH_CONTROLS = CATALOG.filter((p) => controlsOf(p.id, shapeOf(p.id)).length > 0).map((p) => p.id);

/** The part alone on the bench. */
function itemOf(type: string) {
  const r = addPart(newDesign("Bench"), type, { x: 40, y: 40 });
  return benchLayout(r.design)[0];
}

const PLACES = [
  { x: 0, y: 0, turn: 0 },
  { x: 12.5, y: -30, turn: 1 },
  { x: -80, y: 4, turn: 2 },
  { x: 3, y: 55, turn: 3 },
];

describe("the bench's controls", () => {
  it("are the Picture view's: every part with a control has one on the bench, and something of it moves", () => {
    expect(WITH_CONTROLS).toEqual(expect.arrayContaining(["push-button-6mm", "limit-switch", "joystick-ky023", "potentiometer-10k", "rotary-encoder-ky040", "arduino-uno-r3", "esp32-devkitc"]));
    for (const type of WITH_CONTROLS) {
      const item = itemOf(type);
      const shape = item.shape!;
      for (const c of benchControls(item)) {
        const rig = controlRig(shape, c);
        expect(rig, `${type} ${c.id}`).not.toBeNull();
        expect(rig!.pieces.length, `${type} ${c.id}`).toBeGreaterThan(0);
        for (const i of rig!.pieces) expect(shape.features[i], `${type} ${c.id} piece ${i}`).toBeDefined();
      }
    }
  });

  it("are found under the pointer wherever the part was moved and however it was turned", () => {
    for (const type of WITH_CONTROLS) {
      const item = itemOf(type);
      for (const place of PLACES) {
        for (const c of benchControls(item)) {
          const desk = shapeToDesk(item, place, [c.centre.x, c.centre.y]);
          expect(controlAt(item, place, desk)?.id, `${type} ${c.id} turned ${place.turn}`).toBe(c.id);
          // And back again.
          const [sx, sy] = deskToShape(item, place, desk);
          expect(sx).toBeCloseTo(c.centre.x, 6);
          expect(sy).toBeCloseTo(c.centre.y, 6);
        }
        // A point well off the part is no control.
        expect(controlAt(item, place, shapeToDesk(item, place, [-50, -50]))).toBeNull();
      }
    }
  });

  it("a drag reads in the part's own frame: right is right and up is up, however the part is turned", () => {
    const item = itemOf("joystick-ky023");
    const c = benchControls(item)[0];
    for (const place of PLACES) {
      const right = handPoint(item, place, c, shapeToDesk(item, place, [c.centre.x + 5, c.centre.y]));
      expect(right.x).toBeGreaterThan(0);
      expect(right.y).toBeCloseTo(0, 6);
      // Up the part's frame is up the screen, which counts down: negative.
      const up = handPoint(item, place, c, shapeToDesk(item, place, [c.centre.x, c.centre.y + 5]));
      expect(up.x).toBeCloseTo(0, 6);
      expect(up.y).toBeLessThan(0);
    }
  });
});

describe("what moves", () => {
  const state = (s: Partial<ReturnType<typeof controlState>> = {}) => ({ pressed: false, stick: { x: 0, y: 0 }, turn: 50, position: 0, ...s });
  const rigOf = (type: string, i = 0) => {
    const item = itemOf(type);
    return controlRig(item.shape!, benchControls(item)[i])!;
  };

  it("a button's plunger and a board's reset go down while pressed", () => {
    const button = rigOf("push-button-6mm");
    expect(controlPose(button, state({ pressed: true })).dz).toBe(-PRESS_MM);
    expect(controlPose(button, state()).dz).toBe(0);
    const reset = rigOf("arduino-uno-r3");
    expect(reset.kind).toBe("reset");
    // The same 0.4 mm as a button's (R215): every board's reset button is taller than twice that.
    expect(controlPose(reset, state({ pressed: true })).dz).toBe(-PRESS_MM);
    const boards = WITH_CONTROLS.filter((t) => getPart(t)?.category === "Boards");
    expect(boards.length).toBeGreaterThan(5);
    for (const type of boards) {
      const item = itemOf(type);
      for (const c of benchControls(item)) expect(controlRig(item.shape!, c)!.travel, `${type} ${c.id}`).toBe(PRESS_MM);
    }
  });

  it("a limit switch's lever comes down at its roller's end", () => {
    const rig = rigOf("limit-switch");
    const pose = controlPose(rig, state({ pressed: true }));
    const shape = itemOf("limit-switch").shape!;
    const roller = shape.features.find((f): f is Extract<Feature, { kind: "cylinder" }> => f.kind === "cylinder")!;
    // The roller's place turned about the hinge, about y: z falls.
    const dx = roller.x - rig.pivot[0];
    const a = pose.ry;
    expect(rig.axis).toBe("y");
    expect(-dx * Math.sin(a)).toBeLessThan(0);
    // At rest it stands up off the case: the roller's end higher than it lies.
    expect(-dx * Math.sin(controlPose(rig, state()).ry)).toBeGreaterThan(0);
    expect(controlPose(rig, state()).ry).toBeCloseTo(-LEVER_REST, 6);
  });

  it("a pot turns from one end of its travel to the other, clockwise as it rises; an encoder a detent a step", () => {
    const pot = rigOf("potentiometer-10k");
    const deg = (r: number) => (r * 180) / Math.PI;
    expect(deg(controlPose(pot, state({ turn: 0 })).rz)).toBeCloseTo(POT_TRAVEL / 2, 6);
    expect(deg(controlPose(pot, state({ turn: 100 })).rz)).toBeCloseTo(-POT_TRAVEL / 2, 6);
    expect(controlPose(pot, state({ turn: 50 })).rz).toBe(0);
    const enc = rigOf("rotary-encoder-ky040");
    expect(deg(controlPose(enc, state({ position: 2 })).rz)).toBeCloseTo(-2 * DETENT_DEG, 6);
    expect(controlPose(enc, state({ pressed: true })).dz).toBeLessThan(0);
    // The encoder's mark turns with its shaft.
    expect(enc.pieces.length).toBe(2);
  });

  it("a stick leans the way it is pushed", () => {
    const rig = rigOf("joystick-ky023");
    const right = controlPose(rig, state({ stick: { x: 100, y: 0 } }));
    expect(right.ry).toBeCloseTo(STICK_LEAN, 6);
    expect(right.rx).toBe(0);
    // Up is +y: a turn about x that is negative takes the top towards +y.
    expect(controlPose(rig, state({ stick: { x: 0, y: 100 } })).rx).toBeCloseTo(-STICK_LEAN, 6);
    expect(controlPose(rig, state({ pressed: true })).dz).toBeLessThan(0);
    // A corner leans as far as a side, no further.
    const corner = controlPose(rig, state({ stick: { x: 100, y: 100 } }));
    expect(Math.hypot(corner.rx, corner.ry)).toBeCloseTo(STICK_LEAN, 6);
  });

  it("a stick leant all the way, any way, keeps its cap clear of everything round it", () => {
    const item = itemOf("joystick-ky023");
    const shape = item.shape!;
    const rig = controlRig(shape, benchControls(item)[0])!;
    const housing = shape.features.find((f) => f.kind === "box" && f.finish === "metal") as Extract<Feature, { kind: "box" }>;
    // Round the edges of what moves, top and bottom.
    const rim: Vector3[] = [];
    for (const i of rig.pieces) {
      const f = shape.features[i] as { x: number; y: number; z: number; h: number; diameter: number };
      for (let a = 0; a < 360; a += 15) {
        const r = (a * Math.PI) / 180;
        for (const z of [f.z, f.z + f.h]) rim.push(new Vector3(f.x + (Math.cos(r) * f.diameter) / 2, f.y + (Math.sin(r) * f.diameter) / 2, z));
      }
    }
    const others = shape.features.filter((f): f is Extract<Feature, { kind: "box" }> => f.kind === "box" && f !== housing);
    for (let a = 0; a < 360; a += 45) {
      const pose = controlPose(rig, state({ stick: { x: Math.round(100 * Math.cos((a * Math.PI) / 180)), y: Math.round(100 * Math.sin((a * Math.PI) / 180)) } }));
      const turn = new Matrix4().makeRotationFromEuler(new Euler(pose.rx, pose.ry, pose.rz));
      const pivot = new Vector3(...rig.pivot);
      for (const p of rim) {
        const q = p.clone().sub(pivot).applyMatrix4(turn).add(pivot);
        for (const b of others) {
          const over = q.x > b.x && q.x < b.x + b.w && q.y > b.y && q.y < b.y + b.d;
          if (over) expect(q.z, `lean ${a}° over a ${b.finish} box`).toBeGreaterThan(b.z + b.h);
        }
        // Nothing of the cap goes into the housing's sides: above its top wherever it is outside its footprint's middle.
        if (q.z < housing.z + housing.h) expect(q.x > housing.x && q.x < housing.x + housing.w && q.y > housing.y && q.y < housing.y + housing.d, `lean ${a}°`).toBe(true);
      }
    }
  });

  it("each control reads the console, or a hand that holds it; and what is pressed is listed", () => {
    const r = addPart(newDesign("Bench"), "push-button-6mm", { x: 0, y: 0 });
    const r2 = addPart(r.design, "potentiometer-10k", { x: 200, y: 0 });
    const items = benchLayout(r2.design);
    const visuals = new Map<string, SimVisual>([[r.partId!, { kind: "button", pressed: true }], [r2.partId!, { kind: "knob", turn: 30 }]]);
    const states = controlStates(items, visuals, new Map());
    expect(states.get(`${r.partId}:button`)?.pressed).toBe(true);
    expect(states.get(`${r2.partId}:knob`)?.turn).toBe(30);
    expect(pressedNow(states)).toBe(`${r.partId}:button`);
    const held = controlStates(items, visuals, new Map([[r2.partId!, new Map([["knob", { turn: 80 }]])]]));
    expect(held.get(`${r2.partId}:knob`)?.turn).toBe(80);
  });
});

describe("what the screens show (data-screens)", () => {
  it("says each kind in a few words, and nothing for a part without a screen", () => {
    expect(visualWords({ kind: "oled", lines: ["Hello", " 42 ", ""] })).toBe("oled:Hello / 42");
    expect(visualWords({ kind: "matrix", rows: [0xff, 1, 0, 0, 0, 0, 0, 0] })).toBe("matrix:9");
    expect(visualWords({ kind: "digits", cells: [0x3f, 0x06], segments: 7, level: 0.5 })).toBe("digits:3f,6:50");
    expect(visualWords({ kind: "epaper", busy: true, cols: 2, ink: [0, 1], refreshes: 3 })).toBe("epaper:3:busy");
    expect(visualWords({ kind: "screen", width: 2, height: 2, round: false, light: 1, pixels: new Uint16Array(4), version: 7 })).toBe("screen:7:100");
    expect(visualWords({ kind: "led", brightness: 1 })).toBeNull();
    const r = addPart(newDesign("Bench"), "ssd1306-oled-i2c", { x: 0, y: 0 });
    const r2 = addPart(r.design, "led-5mm", { x: 200, y: 0 });
    const items = benchLayout(r2.design);
    const visuals = new Map<string, SimVisual>([[r.partId!, { kind: "oled", lines: ["Hi"] }], [r2.partId!, { kind: "led", brightness: 1 }]]);
    expect(screensNow(items, visuals)).toBe(`${r.partId}=oled:Hi`);
    expect(screensNow(items, null)).toBe("");
  });
});
