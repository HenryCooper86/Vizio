import { assembly } from "./builder";
import { block, cylinder } from "../primitives";
import { shell, ellipsoid, taperedLink } from "../surfaces";
import type { Vec3 } from "../types";
export function humanoid() {
  const r = assembly("humanoid", 0.64, 1.65),
    p = (x: number, y: number, z = 0): Vec3 => [x, y - 0.825, z];
  r.part("torso", "Torso", null, p(0, 0.95), [
    ellipsoid("shell", [0.32, 0.38, 0.24], p(0, 1.05), "shell"),
    shell("chest", [0.25, 0.145, 0.018], p(0, 1.13, -0.121), "accent", 0.8),
    shell("abdomen", [0.23, 0.13, 0.21], p(0, 0.81), "dark", 0.85),
    cylinder("neck-seat", 0.047, 0.11, p(0, 1.275), "dark"),
    shell("collar", [0.13, 0.075, 0.14], p(0, 1.265), "shell", 0.9),
    shell("chest-seat", [0.24, 0.14, 0.07], p(0, 1.13, -0.093), "shell", 0.8),
    ...[-1, 1].flatMap((s) => [
      taperedLink(
        "shoulder-yoke" + s,
        p(s * 0.135, 1.2),
        p(s * 0.22, 1.2),
        0.06,
        0.05,
        "metal",
      ),
      ellipsoid(
        "shoulder-socket" + s,
        [0.1, 0.105, 0.105],
        p(s * 0.22, 1.2),
        "dark",
      ),
    ]),
    ...Array.from({ length: 3 }, (_, n) =>
      block(
        "vent" + n,
        [0.13, 0.012, 0.012],
        p(0, 0.98 - n * 0.025, -0.126),
        "dark",
      ),
    ),
  ]);
  r.part("pelvis", "Pelvis", "torso", p(0, 0.75), [
    shell("pelvis", [0.26, 0.13, 0.22], p(0, 0.75), "metal", 0.86),
  ]);
  r.part("head", "Head", "torso", p(0, 1.32), [
    cylinder("neck", 0.045, 0.09, p(0, 1.33)),
    ellipsoid("head", [0.21, 0.22, 0.19], p(0, 1.465), "shell"),
    shell("visor", [0.178, 0.075, 0.018], p(0, 1.49, -0.098), "dark"),
    cylinder(
      "left-eye",
      0.016,
      0.02,
      p(-0.05, 1.49, -0.108),
      "glass",
      [0, 0, 1],
    ),
    cylinder(
      "right-eye",
      0.016,
      0.02,
      p(0.05, 1.49, -0.108),
      "glass",
      [0, 0, 1],
    ),
  ]);
  r.control("head", "neck.yaw", "Neck yaw", [0, 1, 0], -70, 70);
  r.control("head", "neck.pitch", "Neck pitch", [1, 0, 0], -35, 45);
  for (const [side, s] of [
    ["left", -1],
    ["right", 1],
  ] as const) {
    const title = side === "left" ? "Left" : "Right";
    r.part(
      side + "-upper-arm",
      title + " upper arm",
      "torso",
      p(s * 0.22, 1.2),
      [
        cylinder("shoulder", 0.065, 0.08, p(s * 0.22, 1.2), "dark", [1, 0, 0]),
        taperedLink(
          "upper-arm",
          p(s * 0.22, 1.2),
          p(s * 0.275, 0.93),
          0.047,
          0.034,
        ),
        ellipsoid("deltoid", [0.086, 0.13, 0.12], p(s * 0.22, 1.185)),
        ellipsoid(
          "elbow-socket",
          [0.081, 0.077, 0.08],
          p(s * 0.275, 0.93),
          "dark",
        ),
        cylinder(
          "shoulder-cap",
          0.045,
          0.085,
          p(s * 0.22, 1.2),
          "accent",
          [1, 0, 0],
        ),
      ],
    );
    r.control(
      side + "-upper-arm",
      side + "-shoulder.pitch",
      "Shoulder pitch",
      [1, 0, 0],
      -120,
      120,
    );
    r.control(
      side + "-upper-arm",
      side + "-shoulder.roll",
      "Shoulder roll",
      [0, 0, s],
      -90,
      90,
    );
    r.part(
      side + "-forearm",
      title + " forearm",
      side + "-upper-arm",
      p(s * 0.275, 0.93),
      [
        cylinder("elbow", 0.042, 0.07, p(s * 0.275, 0.93), "dark", [1, 0, 0]),
        taperedLink(
          "forearm",
          p(s * 0.275, 0.93),
          p(s * 0.283, 0.72, -0.035),
          0.036,
          0.028,
        ),
        ellipsoid(
          "wrist-cuff",
          [0.06, 0.064, 0.065],
          p(s * 0.283, 0.72, -0.035),
          "dark",
        ),
      ],
    );
    r.control(
      side + "-forearm",
      side + "-elbow.flexion",
      "Elbow flexion",
      [-1, 0, 0],
      0,
      140,
    );
    r.part(
      side + "-hand",
      title + " hand",
      side + "-forearm",
      p(s * 0.283, 0.72, -0.035),
      [
        ellipsoid(
          "wrist",
          [0.059, 0.066, 0.057],
          p(s * 0.283, 0.72, -0.035),
          "metal",
        ),
        shell(
          "palm",
          [0.068, 0.1, 0.06],
          p(s * 0.283, 0.66, -0.035),
          "shell",
          0.84,
        ),
        ...Array.from({ length: 3 }, (_, n) =>
          shell(
            "finger" + n,
            [0.012, 0.033, 0.06],
            p(s * 0.283 - 0.022 + n * 0.022, 0.6, -0.035),
            "dark",
          ),
        ),
      ],
    );
    r.control(
      side + "-hand",
      side + "-wrist.pitch",
      "Wrist pitch",
      [1, 0, 0],
      -60,
      60,
    );
    r.part(side + "-thigh", title + " thigh", "pelvis", p(s * 0.085, 0.72), [
      cylinder("hip", 0.058, 0.065, p(s * 0.085, 0.72), "dark", [1, 0, 0]),
      taperedLink(
        "thigh",
        p(s * 0.085, 0.72),
        p(s * 0.09, 0.4, -0.02),
        0.06,
        0.043,
      ),
      ellipsoid(
        "knee-socket",
        [0.093, 0.091, 0.091],
        p(s * 0.09, 0.4, -0.02),
        "dark",
      ),
    ]);
    r.control(
      side + "-thigh",
      side + "-hip.pitch",
      "Hip pitch",
      [-1, 0, 0],
      -90,
      90,
    );
    r.control(
      side + "-thigh",
      side + "-hip.roll",
      "Hip roll",
      [0, 0, s],
      -35,
      35,
    );
    r.part(
      side + "-shin",
      title + " shin",
      side + "-thigh",
      p(s * 0.09, 0.4, -0.02),
      [
        cylinder(
          "knee",
          0.047,
          0.07,
          p(s * 0.09, 0.4, -0.02),
          "dark",
          [1, 0, 0],
        ),
        taperedLink(
          "shin",
          p(s * 0.09, 0.4, -0.02),
          p(s * 0.09, 0.1),
          0.044,
          0.029,
        ),
        ellipsoid(
          "ankle-socket",
          [0.066, 0.067, 0.07],
          p(s * 0.09, 0.1),
          "dark",
        ),
      ],
    );
    r.control(
      side + "-shin",
      side + "-knee.flexion",
      "Knee flexion",
      [1, 0, 0],
      0,
      135,
    );
    r.part(side + "-foot", title + " foot", side + "-shin", p(s * 0.09, 0.1), [
      ellipsoid("ankle", [0.063, 0.07, 0.072], p(s * 0.09, 0.1), "metal"),
      cylinder("ankle-stem", 0.028, 0.078, p(s * 0.09, 0.075), "dark"),
      shell("foot", [0.11, 0.055, 0.22], p(s * 0.09, 0.0425, -0.055)),
      shell("sole", [0.11, 0.018, 0.23], p(s * 0.09, 0.009, -0.055), "rubber"),
    ]);
    r.control(
      side + "-foot",
      side + "-ankle.pitch",
      "Ankle pitch",
      [1, 0, 0],
      -35,
      35,
    );
  }
  return r.finish();
}
