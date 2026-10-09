import { describe, expect, it } from "vitest";
import type { PresentationView } from "../model/types";
import { PresentationTransition } from "./presentationTransition";

const from: PresentationView = {
  camera: { position: [0, 2, 4], target: [0, 0, 0] },
  explosion: { amount: 0.2, mode: "materials" },
  grid: true,
  orbit: false,
};
const to: PresentationView = {
  camera: { position: [10, 4, 8], target: [2, 2, 2] },
  explosion: { amount: 1, mode: "materials" },
  grid: false,
  orbit: true,
};
describe("presentation transition", () => {
  it("arcs around the target for opposite camera directions without crossing the model", () => {
    const transition = new PresentationTransition();
    const front = {
      ...from,
      camera: {
        position: [0, 0, 10] as [number, number, number],
        target: [0, 0, 0] as [number, number, number],
      },
    };
    const back = {
      ...front,
      camera: {
        ...front.camera,
        position: [0, 0, -10] as [number, number, number],
      },
    };
    transition.start(front, back, 0, 1000);
    expect(Math.hypot(...transition.sample(500)!.camera.position)).toBeCloseTo(
      10,
    );
    expect(transition.sample(1000)).toEqual(back);
  });
  it("interpolates camera, target and explosion and lands exactly at the saved view", () => {
    const transition = new PresentationTransition();
    transition.start(from, to, 100, 700);
    const halfway = transition.sample(450)!;
    expect(halfway.camera.target).toEqual([1, 1, 1]);
    expect(halfway.explosion).toEqual({ amount: 0.6, mode: "materials" });
    expect(
      Math.hypot(
        ...halfway.camera.position.map((n, i) => n - halfway.camera.target[i]),
      ),
    ).toBeCloseTo((Math.sqrt(20) + Math.sqrt(104)) / 2);
    expect(transition.sample(900)).toEqual(to);
    expect(transition.active).toBe(false);
    expect(transition.sample(1000)).toBeUndefined();
    expect(from.camera.position).toEqual([0, 2, 4]);
  });
  it("folds before changing explosion modes then expands smoothly", () => {
    const transition = new PresentationTransition();
    transition.start(
      from,
      { ...to, explosion: { amount: 1, mode: "assembly" } },
      0,
      1000,
    );
    expect(transition.sample(250)?.explosion).toEqual({
      amount: 0.1,
      mode: "materials",
    });
    expect(transition.sample(500)?.explosion).toEqual({
      amount: 0,
      mode: "assembly",
    });
    expect(transition.sample(750)?.explosion).toEqual({
      amount: 0.5,
      mode: "assembly",
    });
  });
  it("cancels without later overwriting manual navigation and can replace an active move", () => {
    const transition = new PresentationTransition();
    transition.start(from, to, 0);
    transition.cancel();
    expect(transition.sample(900)).toBeUndefined();
    expect(transition.active).toBe(false);
    transition.start(from, to, 1000);
    const middle = transition.sample(1350)!;
    transition.start(middle, from, 1350, 100);
    expect(transition.sample(1450)).toEqual(from);
  });
  it("copies view inputs and supports immediate application", () => {
    const transition = new PresentationTransition();
    const destination = structuredClone(to);
    transition.start(from, destination, 0, 0);
    destination.camera.position[0] = 999;
    expect(transition.sample(0)).toEqual(to);
    expect(transition.active).toBe(false);
  });
});
