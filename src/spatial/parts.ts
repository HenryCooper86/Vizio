import * as T from "three";
import type { ComponentAsset } from "../model/types";
import { extendedComponentModel } from "./extendedParts";
import { horizonComponentModel } from "./horizonParts";
import {
  C,
  group,
  box,
  sphere,
  cyl,
  torus,
  beam,
  wheel,
  finishModel,
  type RenderStyle,
} from "./modeling";
function forwardCylinder(
  g: T.Group,
  r: number,
  h: number,
  color: string,
  x = 0,
  y = 0,
  z = 0,
  finish: Parameters<typeof cyl>[7] = "metal",
) {
  const m = cyl(g, r, h, color, x, y, z, finish);
  m.rotation.x = Math.PI / 2;
  return m;
}
function screws(g: T.Group, w: number, h: number, z: number) {
  for (const x of [-w, w])
    for (const y of [-h, h]) {
      forwardCylinder(g, 0.014, 0.01, C.metal, x, y, z);
      box(g, 0.016, 0.002, 0.003, C.dark, x, y, z - 0.006, "dark", 0.001);
    }
}
function mount(g: T.Group, w: number, d: number, y: number) {
  box(g, w, 0.025, d, C.dark, 0, y, 0, "dark", 0.02);
  for (const x of [-w * 0.39, w * 0.39])
    cyl(g, 0.016, 0.008, C.metal, x, y + 0.018, 0);
}
function socket(g: T.Group, x: number, y: number, z: number, w = 0.13) {
  box(g, w, 0.085, 0.095, C.dark, x, y, z, "dark", 0.014);
  box(g, w * 0.76, 0.052, 0.012, "#141b22", x, y, z - 0.052, "dark", 0.006);
  for (let i = 0; i < 4; i++)
    forwardCylinder(
      g,
      0.006,
      0.012,
      C.metal,
      x - w * 0.25 + (i * w) / 6,
      y,
      z - 0.062,
    );
}
export function componentModel(
  asset: ComponentAsset,
  color: string,
  style: RenderStyle = "realistic",
) {
  const horizon = horizonComponentModel(asset, color, style);
  if (horizon) return horizon;
  const extended = extendedComponentModel(asset, color, style);
  if (extended) return extended;
  const g = group(style);
  g.name = `${asset}-${style}`;
  if (asset === "custom") {
    // Neutral stand-in until an uploaded GLB loads (or after it is deleted).
    box(g, 0.34, 0.25, 0.26, color, 0, 0, 0, "paint", 0.03);
    box(g, 0.3, 0.055, 0.22, C.dark, 0, 0.125, 0, "dark", 0.015);
    box(g, 0.24, 0.02, 0.16, C.metal, 0, 0.16, 0, "metal", 0.01);
  } else if (asset === "lidar") {
    cyl(g, 0.24, 0.025, C.dark, 0, -0.15, 0, "rubber");
    cyl(g, 0.216, 0.065, color, 0, -0.11, 0, "paint");
    cyl(g, 0.208, 0.155, C.glass, 0, 0.005, 0, "glass");
    cyl(g, 0.22, 0.04, color, 0, 0.103, 0, "paint");
    cyl(g, 0.205, 0.015, C.metal, 0, 0.134, 0);
    cyl(g, 0.16, 0.008, color, 0, 0.146, 0, "paint");
    for (let n = 0; n < 12; n++) {
      const a = (n * Math.PI) / 6;
      box(
        g,
        0.009,
        0.055,
        0.008,
        "#3e6278",
        Math.sin(a) * 0.209,
        0.009,
        Math.cos(a) * 0.209,
        "glass",
        0.002,
      );
    }
    for (const x of [-0.15, 0.15])
      cyl(g, 0.012, 0.006, C.dark, x, 0.144, 0, "dark");
    socket(g, 0, -0.1, 0.21, 0.1);
  } else if (asset === "camera" || asset === "thermal") {
    box(g, 0.35, 0.255, 0.3, color, 0, 0, 0, "paint", 0.035);
    box(g, 0.31, 0.225, 0.028, C.dark, 0, 0, -0.16, "dark", 0.022);
    forwardCylinder(g, 0.109, 0.125, C.dark, 0, 0, -0.22, "dark");
    for (const z of [-0.19, -0.215, -0.24]) {
      const ring = torus(g, 0.106, 0.007, C.metal, 0, 0, z);
      ring.rotation.z = 0;
    }
    forwardCylinder(
      g,
      0.08,
      0.012,
      asset === "thermal" ? "#634f47" : C.glass,
      0,
      0,
      -0.284,
      "glass",
    );
    torus(
      g,
      0.078,
      0.004,
      asset === "thermal" ? "#b08d51" : "#568ba1",
      0,
      0,
      -0.293,
    );
    const highlight = sphere(
      g,
      0.021,
      "#aac5d7",
      -0.024,
      0.026,
      -0.296,
      "glass",
    );
    highlight.scale.z = 0.13;
    screws(g, 0.138, 0.093, -0.178);
    for (let i = 0; i < 5; i++)
      box(
        g,
        0.018,
        0.19,
        0.014,
        C.dark,
        0.184,
        0,
        -0.08 + i * 0.046,
        "dark",
        0.003,
      );
    socket(g, 0, 0, 0.2);
    mount(g, 0.25, 0.25, -0.17);
    beam(g, [0, -0.12, 0], [0, -0.18, 0], 0.05, C.metal);
  } else if (asset === "radar") {
    box(g, 0.43, 0.31, 0.14, C.metal, 0, 0, 0, "metal", 0.035);
    box(g, 0.355, 0.245, 0.018, color, 0, 0, -0.08, "paint", 0.025);
    box(g, 0.29, 0.184, 0.008, "#45515f", 0, 0, -0.092, "dark", 0.018);
    screws(g, 0.182, 0.121, -0.09);
    mount(g, 0.52, 0.115, -0.178);
    socket(g, 0, 0, 0.102, 0.16);
  } else if (asset === "ultrasonic") {
    forwardCylinder(g, 0.13, 0.035, color, 0, 0, -0.085, "paint");
    forwardCylinder(g, 0.094, 0.15, C.dark, 0, 0, 0, "dark");
    forwardCylinder(g, 0.087, 0.011, C.metal, 0, 0, -0.11);
    torus(g, 0.072, 0.008, "#5c6771", 0, 0, -0.121);
    forwardCylinder(g, 0.062, 0.008, "#73828d", 0, 0, -0.126);
    socket(g, 0, 0, 0.116, 0.11);
  } else if (asset === "gnss") {
    cyl(g, 0.224, 0.03, C.dark, 0, -0.073, 0, "rubber");
    const dome = sphere(g, 0.213, color, 0, -0.055, 0);
    dome.scale.y = 0.55;
    cyl(g, 0.08, 0.025, C.metal, 0, -0.095, 0);
    beam(g, [0.13, -0.07, 0.14], [0.2, -0.07, 0.21], 0.018, C.dark, "rubber");
  } else if (asset === "wheel") wheel(g, 0, 0, 0, 0.3, 0.2);
  else if (asset === "mirror") {
    const shell = sphere(g, 0.23, color);
    shell.scale.set(1, 0.56, 0.44);
    box(g, 0.375, 0.18, 0.021, C.glass, 0, 0, -0.088, "glass", 0.055);
    beam(g, [0.15, -0.06, 0.02], [0.29, -0.16, 0.09], 0.025, C.dark, "dark");
    box(g, 0.115, 0.05, 0.08, C.dark, 0.31, -0.17, 0.1, "dark");
    box(g, 0.24, 0.016, 0.012, C.lamp, 0, -0.055, 0.092, "lamp");
  } else if (asset === "ivi") {
    box(g, 0.69, 0.405, 0.048, C.dark, 0, 0, 0, "dark", 0.027);
    box(g, 0.635, 0.35, 0.006, "#112a3b", 0, 0, -0.027, "glass", 0.013);
    // Quiet, legible map and instrument surface, with an integrated bezel.
    box(g, 0.365, 0.29, 0.005, "#203e4c", -0.12, 0.0, -0.032, "glass", 0.008);
    for (let n = 0; n < 4; n++)
      box(
        g,
        0.31,
        0.002,
        0.004,
        "#759595",
        -0.12,
        -0.1 + n * 0.064,
        -0.036,
        "glass",
        0.001,
      );
    const route = box(
      g,
      0.009,
      0.19,
      0.004,
      "#a0cace",
      -0.1,
      0,
      -0.04,
      "lamp",
      0.002,
    );
    route.rotation.z = -0.35;
    for (let n = 0; n < 3; n++)
      box(
        g,
        0.125,
        0.027,
        0.004,
        n === 0 ? color : "#58717e",
        0.21,
        0.09 - n * 0.085,
        -0.035,
        "paint",
        0.01,
      );
    mount(g, 0.3, 0.17, -0.23);
  } else if (asset === "headlamp") {
    box(g, 0.53, 0.205, 0.19, color, 0, 0, 0, "paint", 0.05);
    box(g, 0.465, 0.16, 0.02, C.dark, 0, 0, -0.105, "dark", 0.055);
    for (const x of [-0.135, 0, 0.135]) {
      forwardCylinder(g, 0.059, 0.035, C.metal, x, 0, -0.127);
      forwardCylinder(g, 0.045, 0.012, C.lamp, x, 0, -0.153, "glass");
    }
    box(g, 0.405, 0.016, 0.014, C.lamp, 0, 0.068, -0.132, "lamp", 0.006);
  } else if (asset === "chargeport") {
    box(g, 0.28, 0.36, 0.06, color, 0, 0, 0, "paint", 0.045);
    box(g, 0.235, 0.305, 0.026, C.dark, 0, 0, -0.04, "dark", 0.05);
    forwardCylinder(g, 0.094, 0.014, "#111b25", 0, 0.049, -0.065, "rubber");
    for (const [x, y] of [
      [-0.033, 0.086],
      [0.033, 0.086],
      [0, 0.027],
      [-0.055, 0.042],
      [0.055, 0.042],
    ]) {
      forwardCylinder(g, 0.012, 0.012, C.metal, x, y, -0.078);
      forwardCylinder(g, 0.006, 0.013, C.dark, x, y, -0.083, "dark");
    }
    for (const x of [-0.04, 0.04]) {
      forwardCylinder(g, 0.027, 0.02, "#111b25", x, -0.085, -0.065, "dark");
      forwardCylinder(g, 0.015, 0.022, C.metal, x, -0.085, -0.07);
    }
    box(
      g,
      0.25,
      0.325,
      0.025,
      color,
      -0.21,
      0,
      0.03,
      "paint",
      0.04,
    ).rotation.y = -0.6;
  } else if (asset === "motor") {
    const housing = cyl(g, 0.23, 0.44, C.metal, 0, 0, 0);
    housing.rotation.z = Math.PI / 2;
    for (let n = 0; n < 12; n++) {
      const a = (n * Math.PI) / 6;
      const fin = box(
        g,
        0.39,
        0.027,
        0.048,
        color,
        0,
        Math.sin(a) * 0.235,
        Math.cos(a) * 0.235,
        "paint",
        0.008,
      );
      fin.rotation.x = -a;
    }
    for (const x of [-0.23, 0.23]) {
      const cap = cyl(g, 0.247, 0.035, color, x, 0, 0, "paint");
      cap.rotation.z = Math.PI / 2;
    }
    const axle = cyl(g, 0.055, 0.72, C.metal, 0, 0, 0);
    axle.rotation.z = Math.PI / 2;
    box(g, 0.16, 0.09, 0.17, color, 0, 0.265, 0, "paint");
    socket(g, 0, 0.265, -0.12, 0.14);
    mount(g, 0.44, 0.34, -0.265);
  } else {
    const battery = asset === "battery",
      inverter = asset === "inverter",
      w = battery ? 0.8 : 0.54,
      d = battery ? 0.52 : 0.42;
    box(g, w, 0.2, d, C.metal, 0, 0, 0, "metal", 0.035);
    box(g, w - 0.035, 0.026, d - 0.035, color, 0, 0.107, 0, "paint", 0.018);
    if (battery) {
      for (let n = 0; n < 6; n++)
        box(
          g,
          0.014,
          0.012,
          d - 0.09,
          C.dark,
          -w * 0.38 + n * w * 0.15,
          0.129,
          0,
          "dark",
          0.004,
        );
    } else
      for (let n = 0; n < 9; n++)
        box(
          g,
          0.012,
          0.038,
          d - 0.08,
          C.metal,
          -w * 0.4 + n * w * 0.1,
          0.136,
          0,
          "metal",
          0.003,
        );
    for (const x of [-w * 0.4, w * 0.4])
      for (const z of [-d * 0.39, d * 0.39])
        cyl(g, 0.013, 0.009, C.dark, x, 0.151, z, "dark");
    for (const x of [-w * 0.54, w * 0.54]) {
      box(g, 0.075, 0.02, 0.12, C.metal, x, -0.045, 0, "metal", 0.02);
      cyl(g, 0.017, 0.025, C.dark, x, -0.031, 0, "dark");
    }
    socket(g, -w * 0.24, 0, -d / 2 - 0.04, inverter ? 0.17 : 0.13);
    socket(g, w * 0.22, 0, -d / 2 - 0.04, inverter ? 0.17 : 0.13);
    if (battery || inverter)
      for (const x of [-w * 0.24, w * 0.22])
        box(
          g,
          0.12,
          0.022,
          0.032,
          C.orange,
          x,
          0.052,
          -d / 2 - 0.05,
          "paint",
          0.006,
        );
    box(g, 0.12, 0.002, 0.07, "#e1e8ed", 0, 0.16, 0.04, "paint", 0.003);
  }
  return finishModel(g);
}
