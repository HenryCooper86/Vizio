import { shell as block, taperedLink } from "../surfaces";
import { assembly } from "./builder";
import { cylinder } from "../primitives";
import type { Vec3 } from "../types";
export function hand() {
  const r = assembly("robotichand", 0.14, 0.22),
    p = (x: number, y: number, z = 0): Vec3 => [x, y - 0.11, z];
  r.part("palm", "Palm", null, p(0, 0.075), [
    block("palm", [0.085, 0.082, 0.04], p(0, 0.075), "metal"),
    block("cover", [0.073, 0.063, 0.008], p(0, 0.075, -0.024), "accent"),
    cylinder("wrist", 0.028, 0.032, p(0, 0.02), "dark"),
    taperedLink(
      "thumb-seat",
      p(-0.032, 0.078),
      p(-0.06, 0.078),
      0.014,
      0.01,
      "metal",
    ),
    ...[-0.03, -0.01, 0.01, 0.03].map((x, n) =>
      cylinder("finger-seat" + n, 0.012, 0.018, p(x, 0.117), "dark", [1, 0, 0]),
    ),
  ]);
  for (const [n, name] of [
    "index",
    "middle",
    "ring",
    "little",
    "thumb",
  ].entries()) {
    const x = name === "thumb" ? -0.06 : -0.03 + n * 0.02,
      y = name === "thumb" ? 0.078 : 0.117,
      base = name + "-base",
      curl = name + ".curl",
      title = name[0].toUpperCase() + name.slice(1);
    r.part(base, title + " finger", "palm", p(x, y), [
      block("proximal", [0.015, 0.03, 0.024], p(x, y + 0.014), "metal"),
      cylinder("knuckle", 0.011, 0.018, p(x, y), "dark", [1, 0, 0]),
      cylinder("middle-seat", 0.009, 0.014, p(x, y + 0.033), "dark", [1, 0, 0]),
    ]);
    if (name === "thumb")
      r.control(base, "thumb.opposition", "Thumb opposition", [0, 0, 1], 0, 60);
    r.control(base, curl, title + " curl", [1, 0, 0], 0, 90);
    r.part(name + "-middle", title + " middle segment", base, p(x, y + 0.033), [
      block("middle", [0.014, 0.026, 0.022], p(x, y + 0.045), "metal"),
      cylinder("knuckle", 0.009, 0.014, p(x, y + 0.033), "dark", [1, 0, 0]),
      cylinder("tip-seat", 0.008, 0.013, p(x, y + 0.062), "dark", [1, 0, 0]),
    ]);
    r.drive(name + "-middle", curl, [1, 0, 0], 0.8);
    r.part(
      name + "-tip",
      title + " fingertip",
      name + "-middle",
      p(x, y + 0.062),
      [
        block("tip", [0.013, 0.027, 0.02], p(x, y + 0.074), "shell"),
        cylinder("knuckle", 0.008, 0.013, p(x, y + 0.062), "dark", [1, 0, 0]),
      ],
    );
    r.drive(name + "-tip", curl, [1, 0, 0], 0.6);
  }
  return r.finish();
}
export function gripper() {
  const r = assembly("robotgripper", 0.14, 0.12);
  r.part(
    "body",
    "Gripper body",
    null,
    [0, -0.032, 0],
    [
      block("body", [0.135, 0.036, 0.07], [0, -0.032, 0], "metal"),
      cylinder("flange", 0.025, 0.017, [0, -0.058, 0], "dark"),
      block("rail", [0.13, 0.012, 0.04], [0, -0.008, 0], "dark"),
    ],
  );
  for (const [side, s] of [
    ["left", -1],
    ["right", 1],
  ] as const) {
    const id = side + "-jaw";
    r.part(
      id,
      side === "left" ? "Left jaw" : "Right jaw",
      "body",
      [s * 0.009, -0.005, 0],
      [
        block("jaw", [0.018, 0.057, 0.055], [s * 0.009, 0.023, 0], "metal"),
        block("pad", [0.006, 0.034, 0.058], [s * 0.003, 0.035, 0], "rubber"),
      ],
    );
    if (side === "left")
      r.control(
        id,
        "gripper.opening",
        "Jaw opening",
        [1, 0, 0],
        0,
        80,
        "mm",
        40,
        -0.5,
      );
    else r.drive(id, "gripper.opening", [1, 0, 0], 0.5);
  }
  return r.finish();
}
export function rotary(encoder = false) {
  const r = assembly(
      encoder ? "rotaryencoder" : "jointactuator",
      encoder ? 0.05 : 0.11,
      encoder ? 0.05 : 0.11,
    ),
    k = encoder ? 0.45 : 1;
  r.part(
    "housing",
    "Housing",
    null,
    [0, 0, 0],
    [
      cylinder("housing", 0.051 * k, 0.048 * k, [0, -0.01 * k, 0], "accent"),
      cylinder("ring", 0.055 * k, 0.01 * k, [0, 0.02 * k, 0], "metal"),
      block(
        "connector",
        [0.026 * k, 0.019 * k, 0.02 * k],
        [0, -0.01 * k, 0.055 * k],
        "dark",
      ),
    ],
  );
  r.part(
    "shaft",
    "Output shaft",
    "housing",
    [0, 0.026 * k, 0],
    [
      cylinder("shaft", 0.018 * k, 0.034 * k, [0, 0.04 * k, 0], "metal"),
      block(
        "key",
        [0.011 * k, 0.025 * k, 0.011 * k],
        [0.017 * k, 0.04 * k, 0],
        "dark",
      ),
    ],
  );
  r.control("shaft", "shaft.rotation", "Shaft rotation", [0, 1, 0], -180, 180);
  return r.finish();
}
