// The KY-040 rotary encoder: quadrature outputs and a push switch.

import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import type { DeviceContext } from "../types";
import { ENCODER_PHASE_MS, rotaryEncoder } from "./rotaryEncoder";
import { QUADRATURE_REST, QUADRATURE_STEPS, QUADRATURE_TABLE } from "./quadratureMath";

const make = (type: string, volts: number | null = 5): DeviceContext => ({
  partId: "x",
  part: { id: "x", type, name: "", x: 0, y: 0, settings: {} },
  def: getPart(type)!,
  random: () => 0,
  fixedLevel: () => null,
  neighbour: () => null,
  netVolts: () => volts,
});

describe("KY-040 rotary encoder", () => {
  const states = (d: ReturnType<typeof rotaryEncoder>, t: number) => [d.read("clk", t), d.read("dt", t)];

  it("rests with both lines high, and the switch floats until pressed", () => {
    const d = rotaryEncoder(make("rotary-encoder-ky040"));
    expect(states(d, 0)).toEqual([1, 1]);
    expect(d.read("sw", 0)).toBeNull();
    d.setScene("pressed", true);
    expect(d.read("sw", 0)).toBe(0);
    expect(d.encoderCount!()).toBe(0);
    expect(d.scene.map((k) => k.id)).toEqual(["position", "pressed"]);
  });

  it("a clockwise detent walks CLK first through one full cycle, then rests high again", () => {
    const d = rotaryEncoder(make("rotary-encoder-ky040"));
    d.tick(0, 100);
    d.setScene("position", 1);
    const seen = [0, 1, 2, 3].map((i) => states(d, 100 + i * ENCODER_PHASE_MS));
    expect(seen).toEqual([[0, 1], [0, 0], [1, 0], [1, 1]]); // CLK falls first
    expect(states(d, 100 + 4 * ENCODER_PHASE_MS)).toEqual([1, 1]);
    expect(states(d, 100000)).toEqual([1, 1]);
    expect(d.encoderCount!()).toBe(1);
    expect(d.visual(0)).toEqual({ kind: "encoder", position: 1, pressed: false });
  });

  it("a counter-clockwise detent walks DT first", () => {
    const d = rotaryEncoder(make("rotary-encoder-ky040"));
    d.tick(0, 10);
    d.setScene("position", -1);
    expect([0, 1, 2, 3].map((i) => states(d, 10 + i * ENCODER_PHASE_MS))).toEqual([[1, 0], [0, 0], [0, 1], [1, 1]]);
    expect(d.encoderCount!()).toBe(-1);
  });

  it("a jump of several detents counts all of them while the pins show the last transition", () => {
    const d = rotaryEncoder(make("rotary-encoder-ky040"));
    d.tick(0, 50);
    d.setScene("position", 7);
    expect(d.encoderCount!()).toBe(7);
    expect(states(d, 50)).toEqual([0, 1]);
    d.setScene("position", 7); // no change, no new cycle
    d.setScene("position", 2);
    expect(d.encoderCount!()).toBe(2);
    expect(states(d, 50)).toEqual([1, 0]); // counter-clockwise now
    d.setScene("position", 2.4); // a detent is whole
    expect(d.encoderCount!()).toBe(2);
  });

  it("a polling decoder using the shared table counts the detents the pins walk through", () => {
    const d = rotaryEncoder(make("rotary-encoder-ky040"));
    let state = 3;
    let steps = 0;
    let position = 0;
    let t = 0;
    const poll = () => {
      const s = (d.read("clk", t)! << 1) | d.read("dt", t)!;
      steps += QUADRATURE_TABLE[(state << 2) | s];
      state = s;
      if (steps >= 4) (position++, (steps -= 4));
      else if (steps <= -4) (position--, (steps += 4));
    };
    for (const target of [1, 2, 3, 2, 1, 0, -1]) {
      d.tick(0, t);
      d.setScene("position", target);
      for (let i = 0; i < 12; i++) {
        poll();
        t += 1;
      }
    }
    expect(position).toBe(-1);
  });

  it("the table is +1 along the clockwise steps, -1 along the counter-clockwise ones and 0 for anything else", () => {
    expect(QUADRATURE_TABLE).toHaveLength(16);
    expect(QUADRATURE_TABLE.filter((x) => x === 1)).toHaveLength(4);
    expect(QUADRATURE_TABLE.filter((x) => x === -1)).toHaveLength(4);
    expect(QUADRATURE_TABLE.filter((x) => x === 0)).toHaveLength(8);
    const code = (q: { clk: number; dt: number }) => (q.clk << 1) | q.dt;
    let prev = code(QUADRATURE_REST);
    for (const q of QUADRATURE_STEPS[1]) {
      expect(QUADRATURE_TABLE[(prev << 2) | code(q)]).toBe(1);
      prev = code(q);
    }
    expect(QUADRATURE_TABLE[(3 << 2) | 3]).toBe(0);
    expect(QUADRATURE_TABLE[(3 << 2) | 0]).toBe(0); // a skipped state has no direction
  });
});
