import { shell as block } from "../surfaces";
import { assembly } from "./builder";
import { cylinder } from "../primitives";
export function fixed(asset: string) {
  const sizes: Record<string, [number, number]> = {
      motorcontroller: [0.13, 0.06],
      forcetorquesensor: [0.085, 0.05],
      robotbattery: [0.2, 0.13],
      chargingdock: [0.65, 0.4],
    },
    [w, h] = sizes[asset],
    r = assembly(asset, w, h);
  if (asset === "motorcontroller") {
    r.part(
      "housing",
      "Controller housing",
      null,
      [0, 0, 0],
      [
        block("housing", [0.13, 0.028, 0.09], [0, 0, 0], "metal"),
        ...Array.from({ length: 7 }, (_, n) =>
          block(
            "fin" + n,
            [0.005, 0.019, 0.065],
            [-0.045 + n * 0.015, 0.023, 0],
            "accent",
          ),
        ),
      ],
    );
    r.part(
      "terminals",
      "Terminal block",
      "housing",
      [0, 0.005, -0.05],
      [
        block("terminals", [0.112, 0.023, 0.02], [0, 0.005, -0.05], "dark"),
        ...Array.from({ length: 4 }, (_, n) =>
          cylinder(
            "terminal" + n,
            0.004,
            0.004,
            [-0.042 + n * 0.028, 0.019, -0.05],
            "metal",
          ),
        ),
      ],
    );
  } else if (asset === "forcetorquesensor") {
    r.part(
      "housing",
      "Sensor housing",
      null,
      [0, 0, 0],
      [
        cylinder("shell", 0.041, 0.025, [0, -0.005, 0], "accent"),
        block("connector", [0.018, 0.012, 0.016], [0, -0.005, 0.043], "dark"),
      ],
    );
    r.part(
      "flange",
      "Tool flange",
      "housing",
      [0, 0.012, 0],
      [
        cylinder("flange", 0.04, 0.012, [0, 0.014, 0], "metal"),
        ...Array.from({ length: 6 }, (_, n) =>
          cylinder(
            "bolt" + n,
            0.003,
            0.003,
            [
              Math.cos((n * Math.PI) / 3) * 0.03,
              0.022,
              Math.sin((n * Math.PI) / 3) * 0.03,
            ],
            "dark",
          ),
        ),
      ],
    );
  } else if (asset === "robotbattery") {
    r.part(
      "housing",
      "Battery housing",
      null,
      [0, 0, 0],
      [
        block("pack", [0.2, 0.09, 0.14], [0, -0.018, 0], "accent"),
        ...Array.from({ length: 5 }, (_, n) =>
          block(
            "vent" + n,
            [0.018, 0.004, 0.003],
            [-0.06 + n * 0.03, -0.032, -0.071],
            "dark",
          ),
        ),
      ],
    );
    r.part(
      "lid",
      "Lid and handle",
      "housing",
      [0, 0.032, 0],
      [
        block("lid", [0.195, 0.012, 0.135], [0, 0.032, 0], "metal"),
        block("handle", [0.07, 0.025, 0.012], [0, 0.05, 0], "dark"),
      ],
    );
    r.part(
      "connector",
      "Power connector",
      "housing",
      [0, 0, -0.077],
      [block("socket", [0.042, 0.028, 0.016], [0, 0, -0.077], "dark")],
    );
  } else {
    r.part(
      "base",
      "Dock base",
      null,
      [0, -0.17, 0],
      [
        block("base", [0.6, 0.055, 0.5], [0, -0.17, 0], "rubber"),
        ...[-1, 1].map((s) =>
          block(
            "guide" + s,
            [0.02, 0.015, 0.23],
            [s * 0.2, -0.132, -0.05],
            "shell",
          ),
        ),
      ],
    );
    r.part(
      "tower",
      "Charging tower",
      "base",
      [0, 0.005, 0.18],
      [
        block("tower", [0.48, 0.32, 0.1], [0, 0.005, 0.18]),
        block("panel", [0.4, 0.26, 0.016], [0, 0.005, 0.12], "accent"),
        block("display", [0.14, 0.055, 0.024], [0, 0.08, 0.108], "glass"),
        block("status-light", [0.07, 0.008, 0.004], [0, 0.025, 0.109], "metal"),
      ],
    );
    r.part(
      "contacts",
      "Charging contacts",
      "base",
      [0, -0.1, 0.12],
      [-1, 1].map((s) =>
        block(
          "contact" + s,
          [0.05, 0.08, 0.028],
          [s * 0.13, -0.1, 0.12],
          "metal",
        ),
      ),
    );
  }
  return r.finish();
}
