import * as T from "three";
import { buildRobotics } from "./roboticsParts";
import { EXTENDED_ASSETS } from "../assets/extendedCatalog";
import {
  C,
  group,
  mesh,
  cyl,
  torus,
  beam,
  finishModel,
  type Finish,
  type RenderStyle,
} from "./modeling";

// Work in a normalized design space. The inner group receives the physical
// dimensions; stage pose updates must remain free to replace the root scale.
const PCB = "#26433e";
const GOLD = "#c4a66a";
const CHIP = "#202630";
function block(
  g: T.Group,
  w: number,
  h: number,
  d: number,
  color: string,
  x = 0,
  y = 0,
  z = 0,
  finish: Finish = "paint",
) {
  return mesh(g, new T.BoxGeometry(w, h, d), color, x, y, z, finish);
}
function lens(
  g: T.Group,
  x: number,
  y: number,
  z: number,
  r = 0.19,
  thermal = false,
) {
  const barrel = cyl(g, r, 0.22, CHIP, x, y, z, "dark");
  barrel.rotation.x = Math.PI / 2;
  const rim = torus(
    g,
    r * 0.88,
    r * 0.065,
    thermal ? GOLD : C.metal,
    x,
    y,
    z - 0.12,
  );
  rim.name = "lens-bezel";
  const glass = cyl(
    g,
    r * 0.78,
    0.018,
    thermal ? "#8c6748" : "#163e53",
    x,
    y,
    z - 0.13,
    "glass",
  );
  glass.name = "optical-surface";
  glass.rotation.x = Math.PI / 2;
  const reflection = cyl(
    g,
    r * 0.14,
    0.02,
    "#83b9cd",
    x - r * 0.22,
    y + r * 0.22,
    z - 0.142,
    "glass",
  );
  reflection.rotation.x = Math.PI / 2;
}
function fasteners(g: T.Group, w: number, d: number, y: number) {
  for (const x of [-w / 2, w / 2])
    for (const z of [-d / 2, d / 2]) {
      cyl(g, 0.027, 0.014, GOLD, x, y, z);
      cyl(g, 0.012, 0.016, CHIP, x, y + 0.002, z, "dark");
    }
}
function chips(g: T.Group, count: number, z: number, x = -0.3) {
  for (let i = 0; i < count; i++) {
    block(g, 0.12, 0.038, 0.1, CHIP, x + i * 0.17, 0.055, z, "dark");
    for (const dz of [-0.065, 0.065]) {
      block(g, 0.1, 0.018, 0.025, C.metal, x + i * 0.17, 0.04, z + dz, "metal");
    }
  }
}
function header(g: T.Group, x: number, z: number, count = 12) {
  block(g, count * 0.04 + 0.035, 0.07, 0.105, CHIP, x, 0.065, z, "dark");
  for (let n = 0; n < count; n++)
    for (const row of [-1, 1])
      block(
        g,
        0.013,
        0.095,
        0.013,
        GOLD,
        x + (n - (count - 1) / 2) * 0.04,
        0.1,
        z + row * 0.027,
        "metal",
      );
}
function port(
  g: T.Group,
  x: number,
  z: number,
  w = 0.16,
  h = 0.11,
  ethernet = false,
) {
  block(g, w, h, 0.17, C.metal, x, h / 2 + 0.025, z, "metal");
  block(g, w * 0.78, h * 0.65, 0.012, CHIP, x, h / 2 + 0.02, z - 0.09, "dark");
  block(
    g,
    w * 0.65,
    h * 0.13,
    0.014,
    ethernet ? GOLD : "#467a9b",
    x,
    h / 2 + 0.02,
    z - 0.098,
    "paint",
  );
  if (ethernet)
    for (const dx of [-w * 0.32, w * 0.32])
      block(
        g,
        0.018,
        0.015,
        0.014,
        dx < 0 ? "#92b16a" : "#dc9839",
        x + dx,
        h + 0.013,
        z - 0.09,
        "lamp",
      );
}
function ribbonSocket(g: T.Group, x: number, z: number, w = 0.25) {
  block(g, w, 0.045, 0.065, "#e2ded2", x, 0.06, z);
  block(g, w * 0.87, 0.02, 0.02, CHIP, x, 0.085, z - 0.02, "dark");
  for (let n = 0; n < 10; n++)
    block(
      g,
      w * 0.025,
      0.008,
      0.026,
      GOLD,
      x + ((n - 4.5) * w) / 12,
      0.084,
      z + 0.018,
      "metal",
    );
}
function heatSink(g: T.Group, x = 0, z = 0, large = false) {
  const w = large ? 0.55 : 0.3;
  block(g, w, 0.04, w, "#848e94", x, 0.12, z, "metal");
  for (let n = 0; n < 7; n++)
    block(
      g,
      0.021,
      large ? 0.15 : 0.08,
      w,
      "#707c85",
      x + ((n - 3) * w) / 8,
      large ? 0.2 : 0.17,
      z,
      "metal",
    );
}
function computeBoard(g: T.Group, id: string, family: string, color: string) {
  const isS = id.includes("s100"),
    isX3 = id.includes("x3"),
    module = family === "module";
  const carrier = family === "carrier",
    w = isS ? 1.22 : 1,
    d = module ? 0.65 : 0.78;
  block(g, w, 0.035, d, isX3 ? PCB : "#252c34").name = "printed-circuit-board";
  fasteners(g, w - 0.09, d - 0.09, 0.025);
  if (module) {
    block(g, 0.35, 0.055, 0.31, CHIP, -0.08, 0.057, 0, "dark");
    block(g, 0.27, 0.006, 0.23, C.metal, -0.08, 0.087, 0, "metal");
    chips(g, 2, 0.18, -0.29);
    chips(g, 2, -0.18, -0.29);
    for (let n = 0; n < 28; n++)
      block(
        g,
        0.018,
        0.004,
        0.072,
        GOLD,
        (n - 13.5) * 0.033,
        0.02,
        d / 2 - 0.035,
        "metal",
      );
    for (const z of [-0.2, 0.2])
      block(g, 0.1, 0.03, 0.12, CHIP, 0.37, 0.04, z, "dark");
  } else {
    if (carrier) {
      for (const z of [-0.16, 0.16]) {
        block(g, 0.5, 0.065, 0.065, "#d9d2bb", -0.03, 0.06, z);
        for (let n = 0; n < 18; n++)
          block(
            g,
            0.012,
            0.007,
            0.07,
            GOLD,
            -0.26 + n * 0.027,
            0.096,
            z,
            "metal",
          );
      }
    } else {
      block(g, 0.31, 0.06, 0.3, CHIP, -0.07, 0.06, -0.025, "dark");
      block(g, 0.22, 0.005, 0.21, C.metal, -0.07, 0.093, -0.025, "metal");
      if (isS) heatSink(g, -0.08, 0, true);
      else if (!isX3) block(g, 0.12, 0.006, 0.06, C.orange, -0.07, 0.1, -0.025);
      chips(g, 2, 0.2, -0.28);
    }
    port(g, -w * 0.36, -d / 2, 0.19, 0.22, true);
    port(g, -w * 0.11, -d / 2, 0.18, isS ? 0.22 : 0.15);
    port(g, w * 0.13, -d / 2, 0.18, 0.15);
    port(g, w * 0.35, -d / 2, 0.13, 0.075);
    header(g, 0, d / 2 - 0.055, isS ? 20 : 16);
    ribbonSocket(g, -w * 0.33, 0.12, 0.2);
    ribbonSocket(g, w * 0.33, 0.08, 0.2);
    chips(g, 2, -0.2, 0.17);
    if (id === "rdks100p") {
      block(g, 0.24, 0.1, 0.2, C.metal, w * 0.35, 0.1, 0.22, "metal");
      for (let n = 0; n < 3; n++)
        cyl(g, 0.034, 0.14, GOLD, -0.42 + n * 0.1, 0.09, 0.2);
    }
  }
  // Board silkscreen and power indicators are geometry so every export is self contained.
  block(g, 0.12, 0.003, 0.04, color, w * 0.3, 0.02, -0.04);
  block(g, 0.04, 0.012, 0.025, "#8dcc76", w * 0.36, 0.03, 0.19, "lamp");
}

function camera(g: T.Group, id: string, family: string, color: string) {
  const stereo = family === "stereo",
    boardCamera =
      /^(imx|ov|rdk)/.test(id) &&
      !["rdkgs130w", "rdkgs130wi", "rdkgmslcamera"].includes(id);
  const w = stereo ? 1.45 : 0.8;
  if (boardCamera) {
    block(g, w, 0.66, 0.035, PCB).name = "camera-pcb";
    for (const x of [-w * 0.42, w * 0.42])
      for (const y of [-0.27, 0.27]) {
        const eye = cyl(g, 0.028, 0.015, GOLD, x, y, -0.028);
        eye.rotation.x = Math.PI / 2;
      }
    block(g, w * 0.62, 0.07, 0.085, "#e0dccb", 0, 0.26, 0.06);
    block(g, w * 0.57, 0.027, 0.09, CHIP, 0, 0.275, 0.075, "dark");
    for (const x of [-0.28, 0.28]) {
      block(g, 0.08, 0.12, 0.027, CHIP, x, -0.12, -0.032, "dark");
      block(g, 0.035, 0.06, 0.025, C.metal, x, 0.14, -0.032, "metal");
    }
  } else {
    block(g, w, 0.52, 0.3, color).name = "camera-housing";
    block(g, w * 0.94, 0.45, 0.035, CHIP, 0, 0, -0.17, "dark");
    block(g, 0.15, 0.12, 0.08, CHIP, w * 0.31, 0, 0.18, "dark");
    for (let n = 0; n < 4; n++)
      block(
        g,
        0.014,
        0.025,
        0.22,
        C.metal,
        -w * 0.28 + n * w * 0.15,
        0.275,
        0,
        "metal",
      );
  }
  const lensZ = boardCamera ? -0.13 : -0.28;
  if (stereo) for (const x of [-0.5, 0.5]) lens(g, x, 0, lensZ, 0.18);
  else if (family === "tof") {
    lens(g, -0.2, 0, lensZ, 0.13);
    block(g, 0.23, 0.23, 0.02, "#492d44", 0.19, 0, lensZ - 0.125, "glass");
  } else {
    block(g, 0.39, 0.35, 0.08, CHIP, 0, 0, lensZ + 0.065, "dark");
    lens(g, 0, 0, lensZ, id === "imx477" ? 0.25 : 0.19, family === "thermal");
  }
  if (id === "rdkgs130wi") {
    for (const x of [-0.29, 0.29])
      for (const y of [-0.13, 0.13]) {
        const lamp = cyl(g, 0.035, 0.018, "#934647", x, y, -0.2, "glass");
        lamp.rotation.x = Math.PI / 2;
      }
  }
  if (id === "rdkgmslcamera") {
    const plug = cyl(g, 0.07, 0.2, GOLD, 0.17, 0, 0.23);
    plug.rotation.x = Math.PI / 2;
  }
}

function compactSensor(g: T.Group, family: string, color: string) {
  if (family === "lidar") {
    cyl(g, 0.4, 0.1, CHIP, 0, -0.16, 0, "dark");
    cyl(g, 0.36, 0.25, C.glass, 0, 0.01, 0, "glass");
    cyl(g, 0.39, 0.08, color, 0, 0.18, 0);
    cyl(g, 0.3, 0.012, C.metal, 0, 0.227, 0);
    for (let n = 0; n < 8; n++) {
      const a = (n * Math.PI) / 4;
      block(
        g,
        0.035,
        0.15,
        0.025,
        "#497284",
        Math.sin(a) * 0.357,
        0.01,
        Math.cos(a) * 0.357,
        "glass",
      ).rotation.y = a;
    }
    block(g, 0.2, 0.075, 0.1, CHIP, 0, -0.15, 0.37, "dark");
  } else if (family === "radar") {
    block(g, 0.85, 0.53, 0.12, PCB);
    block(g, 0.72, 0.41, 0.04, color, 0, 0, -0.09);
    for (let n = 0; n < 4; n++)
      block(g, 0.085, 0.26, 0.008, GOLD, (n - 1.5) * 0.145, 0, -0.116, "metal");
    block(g, 0.28, 0.11, 0.09, CHIP, 0, -0.2, 0.09, "dark");
    for (const x of [-0.37, 0.37])
      for (const y of [-0.21, 0.21]) {
        const eyelet = cyl(g, 0.023, 0.014, GOLD, x, y, -0.067);
        eyelet.rotation.x = Math.PI / 2;
      }
    for (let n = 0; n < 6; n++)
      block(
        g,
        0.017,
        0.06,
        0.018,
        GOLD,
        (n - 2.5) * 0.035,
        -0.18,
        0.15,
        "metal",
      );
  } else if (family === "gnss") {
    block(g, 0.8, 0.055, 0.72, PCB);
    block(g, 0.52, 0.13, 0.48, "#ded6bc", 0, 0.1, -0.02);
    block(g, 0.37, 0.014, 0.32, "#ac9774", 0, 0.172, -0.02, "metal");
    block(g, 0.21, 0.06, 0.14, CHIP, 0, 0.06, 0.25, "dark");
    const connector = cyl(g, 0.045, 0.15, GOLD, 0.39, 0.06, 0.19);
    connector.rotation.z = Math.PI / 2;
    fasteners(g, 0.68, 0.61, 0.03);
  } else if (family === "battery") {
    block(g, 0.76, 0.35, 1, "#aeb3b6", 0, 0, 0, "metal");
    block(g, 0.79, 0.38, 0.12, CHIP, 0, 0, -0.46, "rubber");
    block(g, 0.8, 0.012, 0.42, color, 0, 0.18, 0.04);
    block(g, 0.36, 0.005, 0.18, "#e3e8df", 0, 0.188, 0.04);
    for (const x of [-0.12, 0.12])
      beam(
        g,
        [x, 0, -0.48],
        [x, 0.1, -0.8],
        0.025,
        x < 0 ? C.red : CHIP,
        "rubber",
      );
    block(g, 0.34, 0.15, 0.14, "#ddb843", 0, 0.1, -0.85);
  } else {
    const flight = family === "flight";
    block(g, 0.82, 0.05, 0.78, PCB);
    fasteners(g, 0.69, 0.65, 0.032);
    block(
      g,
      flight ? 0.3 : 0.22,
      0.08,
      flight ? 0.3 : 0.22,
      CHIP,
      0,
      0.07,
      0,
      "dark",
    );
    block(g, 0.1, 0.004, 0.035, C.metal, 0, 0.112, 0, "metal");
    if (flight) {
      header(g, 0, -0.29, 12);
      header(g, 0, 0.29, 12);
      chips(g, 2, 0, -0.3);
      port(g, 0.29, 0, 0.13, 0.075);
    } else {
      header(g, 0, 0.29, 8);
      chips(g, 3, -0.25, -0.2);
    }
    block(g, 0.05, 0.02, 0.03, "#8ccc72", -0.29, 0.04, 0.12, "lamp");
  }
}

function accessory(g: T.Group, id: string, family: string, color: string) {
  if (family === "case") {
    const isS = id.includes("s100");
    block(g, 1, 0.38, 0.8, color).name = "enclosure";
    block(g, 1.015, 0.035, 0.82, C.metal, 0, 0.2, 0, "metal");
    block(g, 0.88, 0.045, 0.66, CHIP, 0, -0.205, 0, "rubber");
    for (let n = 0; n < 9; n++)
      block(
        g,
        0.025,
        isS ? 0.08 : 0.003,
        0.47,
        isS ? C.metal : CHIP,
        (n - 4) * 0.065,
        isS ? 0.252 : 0.22,
        0,
        isS ? "metal" : "dark",
      );
    for (let n = 0; n < 4; n++) {
      block(
        g,
        n === 0 ? 0.19 : 0.14,
        n === 0 ? 0.18 : 0.11,
        0.015,
        CHIP,
        -0.33 + n * 0.22,
        -0.005,
        -0.409,
        "dark",
      );
      block(
        g,
        0.07,
        0.01,
        0.017,
        C.metal,
        -0.33 + n * 0.22,
        -0.024,
        -0.42,
        "metal",
      );
    }
    fasteners(g, 0.9, 0.7, 0.225);
    block(g, 0.19, 0.004, 0.06, C.orange, 0, 0.224, 0.29);
  } else if (family === "power") {
    block(g, 0.63, 0.39, 0.88, CHIP, 0, 0, 0, "dark");
    block(g, 0.4, 0.005, 0.38, "#c4c8c8", 0, 0.2, 0);
    for (const x of [-0.13, 0.13])
      block(g, 0.04, 0.11, 0.22, C.metal, x, 0, 0.51, "metal");
    beam(g, [0, 0, -0.43], [0.1, 0, -0.7], 0.028, CHIP, "rubber");
    beam(g, [0.1, 0, -0.7], [0.33, 0, -0.72], 0.028, CHIP, "rubber");
    block(g, 0.18, 0.085, 0.07, CHIP, 0.4, 0, -0.72, "dark");
    block(g, 0.07, 0.05, 0.045, C.metal, 0.525, 0, -0.72, "metal");
  } else {
    const expansion = family === "camera-expansion",
      mcu = family === "mcu-expansion",
      poe = family === "poe";
    block(g, 0.95, 0.04, 0.73, PCB).name = "expansion-board";
    fasteners(g, 0.84, 0.62, 0.028);
    block(g, 0.21, 0.07, 0.21, CHIP, 0, 0.062, 0, "dark");
    if (poe) {
      port(g, -0.18, -0.34, 0.25, 0.23, true);
      block(g, 0.26, 0.15, 0.23, "#665e3e", 0.19, 0.105, 0.04);
      for (const z of [-0.14, 0.13])
        cyl(g, 0.055, 0.17, C.metal, 0.33, 0.11, z);
      header(g, 0, 0.27, 12);
    } else if (expansion) {
      for (const x of [-0.24, 0.24])
        for (const z of [-0.23, 0.23]) ribbonSocket(g, x, z, 0.29);
      chips(g, 3, 0, -0.22);
    } else if (mcu) {
      header(g, 0, 0.28, 18);
      for (const x of [-0.28, 0.28]) {
        block(g, 0.22, 0.14, 0.18, "#427d70", x, 0.1, -0.27);
        for (let n = 0; n < 3; n++)
          cyl(g, 0.025, 0.008, C.metal, x + (n - 1) * 0.06, 0.175, -0.27);
      }
      port(g, 0, -0.34, 0.14, 0.07);
    } else {
      ribbonSocket(g, 0, -0.27, 0.59);
      ribbonSocket(g, 0, 0.27, 0.39);
      chips(g, 3, 0, -0.19);
    }
  }
}

// Closed, thick ellipsoidal patches retain outward normals on the shell and
// inward normals in the opening; there is no hidden complete sphere behind a visor.
function shellPatch(
  g: T.Group,
  color: string,
  start: number,
  end: number,
  lower: (azimuth: number) => number,
  upper = 0.06,
  finish: Finish = "paint",
  radii = [0.47, 0.6, 0.56],
) {
  const segments = 36,
    rings = 12,
    positions: number[] = [],
    indices: number[] = [];
  const [rx, ry, rz] = radii;
  for (let layer = 0; layer < 2; layer++)
    for (let i = 0; i <= segments; i++) {
      const a = start + ((end - start) * i) / segments;
      for (let j = 0; j <= rings; j++) {
        const p = upper + ((lower(a) - upper) * j) / rings;
        const t = layer === 0 ? 1 : 0.955;
        positions.push(
          Math.sin(a) * Math.sin(p) * rx * t,
          Math.cos(p) * ry * t,
          -Math.cos(a) * Math.sin(p) * rz * t,
        );
      }
    }
  const layerSize = (segments + 1) * (rings + 1);
  for (let layer = 0; layer < 2; layer++)
    for (let i = 0; i < segments; i++)
      for (let j = 0; j < rings; j++) {
        const a = layer * layerSize + i * (rings + 1) + j,
          b = a + rings + 1;
        if (layer === 0) indices.push(a, b, a + 1, b, b + 1, a + 1);
        else indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
  const join = (a: number, b: number) =>
    indices.push(a, a + layerSize, b, b, a + layerSize, b + layerSize);
  for (let i = 0; i < segments; i++) {
    join(i * (rings + 1), (i + 1) * (rings + 1));
    join((i + 1) * (rings + 1) + rings, i * (rings + 1) + rings);
  }
  for (let j = 0; j < rings; j++) {
    join(j + 1, j);
    join(segments * (rings + 1) + j, segments * (rings + 1) + j + 1);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return mesh(g, geometry, color, 0, 0, 0, finish);
}
function helmet(g: T.Group, family: string, color: string) {
  const full = family === "helmet-full",
    cycle = family === "helmet-cycle";
  if (cycle) {
    // A continuous lower shell and cross bridges join the ribs while leaving
    // true through vents between them.
    const perimeter = [
      [-0.34, -0.55],
      [0, -0.56],
      [0.34, -0.55],
      [0.44, -0.3],
      [0.46, 0],
      [0.44, 0.3],
      [0.34, 0.55],
      [0, 0.56],
      [-0.34, 0.55],
      [-0.44, 0.3],
      [-0.46, 0],
      [-0.44, -0.3],
    ].map(([x, z]) => new T.Vector3(x, 0.05, z));
    mesh(
      g,
      new T.TubeGeometry(
        new T.CatmullRomCurve3(perimeter, true),
        48,
        0.06,
        8,
        true,
      ),
      color,
    ).name = "continuous-shell-edge";
    for (const x of [-0.34, -0.17, 0, 0.17, 0.34]) {
      const points: T.Vector3[] = [];
      const height = 0.43 * Math.sqrt(1 - (x / 0.52) ** 2);
      for (let n = 0; n <= 20; n++) {
        const t = (n * Math.PI) / 20;
        points.push(
          new T.Vector3(x, 0.05 + Math.sin(t) * height, -Math.cos(t) * 0.55),
        );
      }
      const rib = mesh(
        g,
        new T.TubeGeometry(new T.CatmullRomCurve3(points), 24, 0.066, 6, false),
        color,
      );
      rib.name = "vented-shell-rib";
    }
    for (const t of [Math.PI * 0.21, Math.PI * 0.79]) {
      const points: T.Vector3[] = [];
      for (let n = 0; n <= 12; n++) {
        const x = -0.38 + (n * 0.76) / 12;
        const height = 0.43 * Math.sqrt(1 - (x / 0.52) ** 2);
        points.push(
          new T.Vector3(x, 0.05 + Math.sin(t) * height, -Math.cos(t) * 0.55),
        );
      }
      mesh(
        g,
        new T.TubeGeometry(new T.CatmullRomCurve3(points), 20, 0.052, 8, false),
        color,
      ).name = "shell-vent-bridge";
    }
    const rim = torus(g, 0.43, 0.052, CHIP, 0, -0.007, 0, "rubber");
    rim.rotation.x = Math.PI / 2;
    rim.scale.y = 1.24;
    for (const side of [-1, 1]) {
      beam(
        g,
        [side * 0.36, 0.045, -0.28],
        [side * 0.19, -0.38, 0.08],
        0.014,
        CHIP,
        "rubber",
      );
      beam(
        g,
        [side * 0.35, 0.045, 0.32],
        [side * 0.19, -0.38, 0.08],
        0.014,
        CHIP,
        "rubber",
      );
    }
    block(g, 0.13, 0.04, 0.06, C.red, 0, -0.4, 0.08, "dark");
    beam(g, [-0.19, -0.38, 0.08], [0.19, -0.38, 0.08], 0.015, CHIP, "rubber");
  } else {
    const lower = (a: number) => {
      const front = Math.max(0, Math.min(1, (Math.abs(a) - 0.85) / 0.48));
      return 1.1 + front * 1.04;
    };
    shellPatch(g, color, -Math.PI, Math.PI, lower).name = "helmet-shell";
    // Crown cap closes the tiny polar seam without adding a full hidden sphere.
    const crown = cyl(g, 0.033, 0.008, color, 0, 0.599, 0, "paint");
    crown.scale.z = 1.15;
    shellPatch(
      g,
      C.glass,
      -1.13,
      1.13,
      () => (full ? 1.63 : 1.92),
      1.06,
      "glass",
      [0.485, 0.6, 0.59],
    ).name = "visor";
    if (full) {
      shellPatch(
        g,
        color,
        -1.32,
        1.32,
        () => 2.17,
        1.73,
        "paint",
        [0.47, 0.61, 0.64],
      ).name = "chin-guard";
      block(g, 0.2, 0.06, 0.018, CHIP, 0, -0.22, -0.609, "dark");
      for (const x of [-0.17, 0.17]) {
        const vent = block(
          g,
          0.045,
          0.015,
          0.14,
          CHIP,
          x,
          0.515,
          -0.22,
          "dark",
        );
        vent.rotation.x = -0.3;
      }
    }
    for (const side of [-1, 1]) {
      const pivot = cyl(
        g,
        0.065,
        0.027,
        CHIP,
        side * 0.456,
        0.05,
        -0.09,
        "dark",
      );
      pivot.rotation.z = Math.PI / 2;
      const screw = cyl(g, 0.026, 0.032, C.metal, side * 0.468, 0.05, -0.09);
      screw.rotation.z = Math.PI / 2;
      beam(
        g,
        [side * 0.3, -0.29, 0.07],
        [side * 0.15, -0.42, 0.03],
        0.016,
        CHIP,
        "rubber",
      );
    }
    beam(g, [-0.15, -0.42, 0.03], [0.15, -0.42, 0.03], 0.018, CHIP, "rubber");
  }
}

export function extendedComponentModel(
  asset: string,
  color: string,
  style: RenderStyle,
): T.Group | undefined {
  const entry = EXTENDED_ASSETS.find((candidate) => candidate.id === asset);
  if (!entry) return undefined;
  const root = group(style),
    detail = group(style);
  root.name = `${asset}-${style}`;
  detail.name = "physical-model";
  const family: string = entry.family;
  if (entry.collection === "robotics") buildRobotics(detail, asset, color);
  else if (family.startsWith("helmet-")) helmet(detail, family, color);
  else if (["board", "module", "carrier"].includes(family))
    computeBoard(detail, asset, family, color);
  else if (["camera", "stereo", "tof", "thermal"].includes(family))
    camera(detail, asset, family, color);
  else if (
    ["lidar", "radar", "gnss", "imu", "flight", "battery"].includes(family)
  )
    compactSensor(detail, family, color);
  else accessory(detail, asset, family, color);
  // Robotics is authored in meter-scale geometry, including small end-effectors.
  finishModel(detail, entry.collection === "robotics" ? 0.012 : 0.12);
  if (entry.collection === "robotics") {
    root.add(detail);
    return root;
  }
  const bounds = new T.Box3().setFromObject(detail);
  const size = bounds.getSize(new T.Vector3()),
    center = bounds.getCenter(new T.Vector3());
  detail.scale.set(
    entry.modelSize[0] / size.x,
    entry.modelSize[1] / size.y,
    entry.modelSize[2] / size.z,
  );
  detail.position.copy(center).multiply(detail.scale).negate();
  root.add(detail);
  return root;
}
