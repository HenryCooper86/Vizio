import type * as T from "three";
import { box, cyl, beam, C, type Finish } from "./modeling";

/** Original, static concept geometry; +Y is up and −Z is forward. */
export function buildRobotics(g: T.Group, asset: string, color: string) {
  const shell = "#DCE6EC";
  const block = (
    w: number,
    h: number,
    d: number,
    c: string,
    x = 0,
    y = 0,
    z = 0,
    f: Finish = "paint",
  ) => box(g, w, h, d, c, x, y, z, f, Math.min(w, h, d) * 0.12);
  const joint = (x: number, y: number, z: number, r = 0.06) => {
    const m = cyl(g, r, r * 0.85, C.dark, x, y, z, "dark");
    m.rotation.z = Math.PI / 2;
    const cap = cyl(g, r * 0.72, r * 0.95, C.metal, x, y, z);
    cap.rotation.z = Math.PI / 2;
  };
  const eye = (x: number, y: number, z: number, r = 0.025) => {
    const barrel = cyl(g, r * 1.25, 0.018, C.dark, x, y, z, "dark");
    barrel.rotation.x = Math.PI / 2;
    const glass = cyl(g, r, 0.021, C.glass, x, y, z - 0.003, "glass");
    glass.rotation.x = Math.PI / 2;
  };
  const fasteners = (w: number, d: number, y: number) => {
    for (const x of [-w, w])
      for (const z of [-d, d]) cyl(g, 0.009, 0.005, C.metal, x, y, z);
  };
  const wheel = (x: number, y: number, z: number, r = 0.11) => {
    const tire = cyl(g, r, 0.075, C.rubber, x, y, z, "rubber");
    tire.rotation.z = Math.PI / 2;
    const hub = cyl(g, r * 0.58, 0.082, C.metal, x, y, z);
    hub.rotation.z = Math.PI / 2;
    const cap = cyl(g, r * 0.22, 0.085, color, x, y, z, "paint");
    cap.rotation.z = Math.PI / 2;
  };
  if (asset === "humanoid") {
    block(0.34, 0.42, 0.24, shell, 0, 1.04, 0);
    block(0.29, 0.15, 0.022, color, 0, 1.15, -0.13);
    block(0.26, 0.14, 0.2, C.dark, 0, 0.79, 0, "dark");
    cyl(g, 0.055, 0.09, C.metal, 0, 1.31, 0);
    block(0.21, 0.2, 0.19, shell, 0, 1.455, -0.005);
    block(0.175, 0.07, 0.025, C.glass, 0, 1.47, -0.11, "glass");
    eye(-0.05, 1.47, -0.13, 0.016);
    eye(0.05, 1.47, -0.13, 0.016);
    for (const s of [-1, 1]) {
      const x = s * 0.1;
      joint(x, 0.74, 0, 0.065);
      beam(g, [x, 0.72, 0], [x, 0.43, -0.02], 0.062, shell, "paint");
      joint(x, 0.4, -0.02, 0.058);
      beam(g, [x, 0.38, -0.02], [x, 0.12, 0], 0.045, shell, "paint");
      block(0.115, 0.07, 0.23, C.dark, x, 0.055, -0.055, "rubber");
      joint(s * 0.23, 1.2, 0, 0.075);
      beam(g, [s * 0.23, 1.17, 0], [s * 0.29, 0.94, 0], 0.045, shell, "paint");
      joint(s * 0.29, 0.93, 0, 0.043);
      beam(
        g,
        [s * 0.29, 0.91, 0],
        [s * 0.32, 0.72, -0.04],
        0.039,
        shell,
        "paint",
      );
      block(0.075, 0.12, 0.06, C.metal, s * 0.32, 0.66, -0.04, "metal");
      for (let n = 0; n < 3; n++)
        block(
          0.012,
          0.04,
          0.064,
          C.dark,
          s * 0.32 - 0.024 + n * 0.024,
          0.615,
          -0.04,
          "dark",
        );
    }
    for (let n = 0; n < 3; n++)
      block(0.16, 0.012, 0.01, C.dark, 0, 0.99 - n * 0.03, -0.126, "dark");
  } else if (asset === "robotdog") {
    block(0.32, 0.22, 0.68, shell, 0, 0.45, 0);
    block(0.25, 0.025, 0.5, color, 0, 0.57, 0);
    block(0.28, 0.13, 0.15, C.metal, 0, 0.46, -0.4);
    eye(-0.075, 0.48, -0.484);
    eye(0.075, 0.48, -0.484);
    fasteners(0.09, 0.18, 0.588);
    for (const s of [-1, 1])
      for (const end of [-1, 1]) {
        const x = s * 0.2,
          z = end * 0.25;
        joint(x, 0.43, z, 0.058);
        beam(g, [x, 0.42, z], [x, 0.24, z + 0.11], 0.035, shell, "paint");
        joint(x, 0.24, z + 0.11, 0.04);
        beam(g, [x, 0.23, z + 0.11], [x, 0.05, z - 0.025], 0.025, C.metal);
        block(0.08, 0.045, 0.1, C.rubber, x, 0.023, z - 0.025, "rubber");
      }
    for (const x of [-0.163, 0.163])
      for (let n = 0; n < 5; n++)
        block(0.008, 0.065, 0.016, C.dark, x, 0.45, -0.12 + n * 0.06, "dark");
  } else if (asset === "deliveryrobot" || asset === "trackedrover") {
    const tracked = asset === "trackedrover";
    block(0.5, tracked ? 0.16 : 0.43, 0.68, shell, 0, tracked ? 0.3 : 0.43, 0);
    block(0.46, 0.035, 0.61, color, 0, tracked ? 0.4 : 0.665, 0);
    block(0.44, 0.06, 0.72, C.dark, 0, tracked ? 0.2 : 0.21, 0, "rubber");
    if (tracked) {
      for (const s of [-1, 1]) {
        block(0.12, 0.19, 0.73, C.rubber, s * 0.31, 0.13, 0, "rubber");
        for (const z of [-0.31, -0.1, 0.1, 0.31])
          wheel(s * 0.32, 0.13, z, 0.105);
        for (let n = 0; n < 12; n++)
          for (const y of [0.035, 0.225])
            block(
              0.13,
              0.012,
              0.035,
              C.metal,
              s * 0.31,
              y,
              -0.33 + n * 0.06,
              "metal",
            );
      }
      block(0.19, 0.09, 0.12, C.dark, 0, 0.455, -0.19, "dark");
      eye(-0.05, 0.455, -0.256, 0.019);
      eye(0.05, 0.455, -0.256, 0.019);
    } else {
      for (const s of [-1, 1])
        for (const z of [-0.24, 0.24]) wheel(s * 0.28, 0.12, z);
      block(0.43, 0.32, 0.02, C.metal, 0, 0.44, -0.351, "metal");
      block(0.13, 0.025, 0.028, C.dark, 0, 0.56, -0.371, "dark");
      cyl(g, 0.017, 0.13, C.dark, 0, 0.73, 0, "dark");
      block(0.23, 0.07, 0.09, color, 0, 0.81, 0);
      eye(-0.065, 0.81, -0.052, 0.02);
      eye(0.065, 0.81, -0.052, 0.02);
    }
    fasteners(0.18, 0.24, tracked ? 0.423 : 0.687);
  } else if (asset === "robotarm") {
    cyl(g, 0.2, 0.07, C.dark, 0, 0.035, 0, "dark");
    cyl(g, 0.155, 0.11, color, 0, 0.12, 0, "paint");
    joint(0, 0.24, 0, 0.11);
    beam(g, [0, 0.24, 0], [0, 0.65, 0.13], 0.078, shell, "paint");
    joint(0, 0.65, 0.13, 0.085);
    beam(g, [0, 0.65, 0.13], [0, 0.9, -0.27], 0.06, shell, "paint");
    joint(0, 0.9, -0.27, 0.075);
    beam(g, [0, 0.9, -0.27], [0, 0.75, -0.42], 0.048, color, "paint");
    const flange = cyl(g, 0.065, 0.04, C.metal, 0, 0.73, -0.43);
    flange.rotation.x = Math.PI / 4;
    for (const s of [-1, 1])
      block(0.025, 0.09, 0.07, C.dark, s * 0.045, 0.66, -0.47, "dark");
    fasteners(0.115, 0.115, 0.075);
  } else if (asset === "robotichand") {
    block(0.095, 0.095, 0.035, shell, 0, 0.025, 0);
    block(0.07, 0.065, 0.01, color, 0, 0.025, -0.025);
    cyl(g, 0.03, 0.035, C.metal, 0, -0.04, 0);
    for (let n = 0; n < 4; n++) {
      const x = -0.037 + n * 0.024,
        h = [0.064, 0.08, 0.073, 0.052][n];
      for (let j = 0; j < 3; j++) {
        block(0.018, h / 3 - 0.003, 0.026, shell, x, 0.077 + (j * h) / 3, 0);
        joint(x, 0.075 + (j * h) / 3, 0, 0.008);
      }
    }
    beam(g, [-0.047, 0.018, 0], [-0.075, 0.046, -0.002], 0.012, shell, "paint");
    beam(g, [-0.075, 0.046, -0.002], [-0.078, 0.074, -0.01], 0.011, C.metal);
    joint(-0.071, 0.04, 0, 0.012);
    fasteners(0.033, 0.012, 0.073);
  } else if (asset === "robotgripper") {
    block(0.12, 0.045, 0.065, shell, 0, 0, 0);
    block(0.11, 0.012, 0.02, C.dark, 0, 0.028, 0, "dark");
    cyl(g, 0.025, 0.026, color, 0, -0.037, 0, "paint");
    for (const s of [-1, 1]) {
      block(0.02, 0.07, 0.035, C.metal, s * 0.045, 0.06, 0, "metal");
      block(0.014, 0.026, 0.04, C.rubber, s * 0.03, 0.081, 0, "rubber");
      joint(s * 0.047, 0.007, -0.037, 0.009);
    }
    fasteners(0.045, 0.022, 0.023);
  } else if (
    ["jointactuator", "rotaryencoder", "forcetorquesensor"].includes(asset)
  ) {
    const encoder = asset === "rotaryencoder",
      force = asset === "forcetorquesensor";
    cyl(g, 0.05, force ? 0.027 : 0.05, color, 0, 0, 0, "paint");
    cyl(g, 0.052, 0.007, C.metal, 0, force ? 0.018 : 0.03, 0);
    cyl(g, 0.04, 0.009, C.dark, 0, force ? 0.023 : 0.035, 0, "dark");
    cyl(
      g,
      encoder ? 0.017 : 0.033,
      0.012,
      shell,
      0,
      force ? 0.03 : 0.043,
      0,
      "paint",
    );
    if (encoder) cyl(g, 0.008, 0.036, C.metal, 0, 0.065, 0);
    else
      for (let n = 0; n < 6; n++) {
        const angle = (n * Math.PI) / 3;
        cyl(
          g,
          0.003,
          0.004,
          C.metal,
          Math.cos(angle) * 0.043,
          0.036,
          Math.sin(angle) * 0.043,
        );
      }
    block(0.025, 0.016, 0.03, C.dark, 0, 0, 0.057, "dark");
    beam(g, [0, 0, 0.06], [0.02, -0.015, 0.09], 0.005, C.dark, "rubber");
    if (!encoder) cyl(g, 0.051, 0.006, C.dark, 0, -0.014, 0, "dark");
  } else if (asset === "motorcontroller") {
    block(0.13, 0.028, 0.09, C.metal, 0, 0, 0, "metal");
    block(0.12, 0.004, 0.08, color, 0, 0.017, 0);
    for (let n = 0; n < 7; n++)
      block(0.005, 0.019, 0.065, C.dark, -0.045 + n * 0.015, 0.027, 0, "dark");
    for (let n = 0; n < 4; n++) {
      block(
        0.021,
        0.017,
        0.02,
        C.dark,
        -0.042 + n * 0.028,
        0.012,
        -0.05,
        "dark",
      );
      cyl(g, 0.003, 0.004, C.metal, -0.042 + n * 0.028, 0.022, -0.05);
    }
    fasteners(0.055, 0.035, 0.018);
  } else if (asset === "robotbattery") {
    block(0.2, 0.09, 0.14, color);
    block(0.195, 0.012, 0.135, C.metal, 0, 0.05, 0, "metal");
    block(0.07, 0.032, 0.009, C.dark, 0, 0.071, 0, "dark");
    block(0.049, 0.018, 0.012, shell, 0, 0.072, 0);
    block(0.04, 0.028, 0.02, C.dark, 0, 0.025, -0.076, "dark");
    for (let n = 0; n < 4; n++)
      block(
        0.014,
        0.006,
        0.012,
        C.metal,
        -0.031 + n * 0.021,
        0.06,
        -0.051,
        "metal",
      );
    fasteners(0.081, 0.053, 0.058);
  } else if (asset === "chargingdock") {
    block(0.6, 0.055, 0.5, C.dark, 0, 0.027, 0, "rubber");
    block(0.48, 0.32, 0.1, shell, 0, 0.21, 0.18);
    block(0.4, 0.26, 0.018, color, 0, 0.21, 0.119);
    block(0.14, 0.055, 0.024, C.dark, 0, 0.285, 0.105, "dark");
    for (const s of [-1, 1]) {
      block(0.05, 0.08, 0.028, C.metal, s * 0.13, 0.11, 0.105, "metal");
      block(0.02, 0.012, 0.23, shell, s * 0.2, 0.063, -0.05);
    }
    fasteners(0.21, 0.18, 0.057);
  }
}
