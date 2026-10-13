import { assembly } from "./builder";
import { block, cylinder, beam } from "../primitives";
import type { Vec3 } from "../types";
export function quadruped() {
  const r = assembly("robotdog", 0.95, 0.58, true),
    p = (x: number, y: number, z = 0): Vec3 => [x, y - 0.29, z];
  r.part("body", "Body", null, p(0, 0.44), [
    block("shell", [0.3, 0.2, 0.63], p(0, 0.44)),
    block("deck", [0.26, 0.02, 0.48], p(0, 0.55), "accent"),
    ...[-1, 1].flatMap((s) =>
      Array.from({ length: 4 }, (_, n) =>
        block(
          "vent" + s + n,
          [0.012, 0.052, 0.014],
          p(s * 0.153, 0.43, -0.15 + n * 0.09),
          "dark",
        ),
      ),
    ),
  ]);
  r.part("head", "Sensor head", "body", p(0, 0.46, -0.37), [
    block("head", [0.28, 0.13, 0.15], p(0, 0.46, -0.37), "metal"),
    ...[-1, 1].map((s) =>
      cylinder(
        "eye" + s,
        0.028,
        0.02,
        p(s * 0.075, 0.48, -0.453),
        "glass",
        [0, 0, 1],
      ),
    ),
  ]);
  for (const [end, z] of [
    ["front", -0.24],
    ["rear", 0.24],
  ] as const)
    for (const [side, s] of [
      ["left", -1],
      ["right", 1],
    ] as const) {
      const id = end + "-" + side,
        title = end[0].toUpperCase() + end.slice(1) + " " + side,
        x = s * 0.195;
      r.part(id + "-upper", title + " upper leg", "body", p(x, 0.43, z), [
        cylinder("hip", 0.049, 0.055, p(x, 0.43, z), "dark", [1, 0, 0]),
        beam("upper", p(x, 0.41, z), p(x, 0.24, z + 0.09), 0.031),
      ]);
      r.control(
        id + "-upper",
        id + "-hip.pitch",
        "Hip pitch",
        [1, 0, 0],
        -60,
        60,
      );
      r.control(
        id + "-upper",
        id + "-hip.roll",
        "Hip roll",
        [0, 0, s],
        -35,
        35,
      );
      r.part(
        id + "-lower",
        title + " lower leg",
        id + "-upper",
        p(x, 0.24, z + 0.09),
        [
          cylinder(
            "knee",
            0.035,
            0.055,
            p(x, 0.24, z + 0.09),
            "dark",
            [1, 0, 0],
          ),
          beam(
            "lower",
            p(x, 0.22, z + 0.09),
            p(x, 0.05, z - 0.025),
            0.022,
            "metal",
          ),
        ],
      );
      r.control(
        id + "-lower",
        id + "-knee.flexion",
        "Knee flexion",
        [1, 0, 0],
        0,
        120,
      );
      r.part(
        id + "-foot",
        title + " foot",
        id + "-lower",
        p(x, 0.04, z - 0.025),
        [block("foot", [0.07, 0.04, 0.095], p(x, 0.02, z - 0.025), "rubber")],
      );
    }
  return r.finish();
}
