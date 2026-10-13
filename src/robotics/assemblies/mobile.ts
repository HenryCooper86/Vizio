import { assembly } from "./builder";
import { block, cylinder } from "../primitives";
import { shell, trackBelt } from "../surfaces";
import type { Vec3 } from "../types";
export function mobile(tracked = false) {
  const h = tracked ? 0.48 : 0.75,
    r = assembly(
      tracked ? "trackedrover" : "deliveryrobot",
      tracked ? 0.96 : 0.8,
      h,
      true,
    ),
    p = (x: number, y: number, z = 0): Vec3 => [x, y - h / 2, z];
  r.part("chassis", "Chassis", null, p(0, 0.22), [
    block(
      "frame",
      tracked ? [0.44, 0.14, 0.74] : [0.49, 0.12, 0.62],
      p(0, 0.22),
      "dark",
    ),
  ]);
  r.part(
    "cargo",
    tracked ? "Payload enclosure" : "Cargo enclosure",
    "chassis",
    p(0, 0.35),
    [
      shell(
        "shell",
        tracked ? [0.4, 0.16, 0.56] : [0.5, 0.38, 0.6],
        p(0, tracked ? 0.35 : 0.44),
      ),
      shell(
        "lid",
        tracked ? [0.38, 0.015, 0.52] : [0.48, 0.015, 0.58],
        p(0, tracked ? 0.435 : 0.636),
        "accent",
      ),
      block(
        "handle",
        [0.16, 0.028, 0.015],
        p(0, tracked ? 0.34 : 0.49, tracked ? -0.284 : -0.303),
        "dark",
      ),
    ],
  );
  r.part("mast", "Sensor mast", "chassis", p(0, tracked ? 0.46 : 0.7, -0.15), [
    cylinder(
      "mast-stem",
      0.026,
      tracked ? 0.07 : 0.105,
      p(0, tracked ? 0.425 : 0.6475, -0.15),
      "dark",
    ),
    shell(
      "sensor",
      [0.12, 0.06, 0.09],
      p(0, tracked ? 0.46 : 0.7, -0.15),
      "metal",
    ),
    cylinder(
      "camera",
      0.022,
      0.016,
      p(0, tracked ? 0.46 : 0.7, -0.2),
      "glass",
      [0, 0, 1],
    ),
  ]);
  for (const [side, s] of [
    ["left", -1],
    ["right", 1],
  ] as const) {
    if (tracked) {
      r.part(
        side + "-track",
        side === "left" ? "Left track" : "Right track",
        "chassis",
        p(s * 0.28, 0.14),
        [
          trackBelt("belt", [0.13, 0.22, 0.87], p(s * 0.28, 0.14), "rubber"),
          ...[-0.3, -0.1, 0.1, 0.3].map((z, n) =>
            cylinder(
              "roller" + n,
              0.072,
              0.135,
              p(s * 0.28, 0.14, z),
              "metal",
              [1, 0, 0],
            ),
          ),
          ...Array.from({ length: 10 }, (_, n) =>
            block(
              "tread" + n,
              [0.14, 0.025, 0.036],
              p(s * 0.28, 0.252, -0.31 + n * 0.069),
              "dark",
            ),
          ),
        ],
      );
    } else
      for (const [end, z] of [
        ["front", -0.24],
        ["rear", 0.24],
      ] as const) {
        const id = end + "-" + side + "-wheel";
        r.part(
          id,
          end[0].toUpperCase() + end.slice(1) + " " + side + " wheel",
          "chassis",
          p(s * 0.275, 0.12, z),
          [
            cylinder(
              "tire",
              0.115,
              0.08,
              p(s * 0.275, 0.12, z),
              "rubber",
              [1, 0, 0],
            ),
            cylinder(
              "hub",
              0.064,
              0.084,
              p(s * 0.275, 0.12, z),
              "metal",
              [1, 0, 0],
            ),
            block(
              "spoke",
              [0.088, 0.018, 0.075],
              p(s * 0.275, 0.12, z),
              "accent",
            ),
          ],
        );
        r.control(id, id + ".rotation", "Wheel rotation", [1, 0, 0], -180, 180);
      }
  }
  return r.finish();
}
