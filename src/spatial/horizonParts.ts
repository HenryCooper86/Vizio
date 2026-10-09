import * as T from "three";
import { EXTENDED_ASSETS } from "../assets/extendedCatalog";
import {
  box,
  cyl,
  finishModel,
  group,
  mesh,
  type Finish,
  type RenderStyle,
} from "./modeling";

// Original illustrative product forms, not mechanical CAD or connector specifications.
// Build at a readable design scale, then apply the catalog envelope to the inner group.
const CERAMIC = "#24262b",
  SUBSTRATE = "#334143",
  GOLD = "#c3a770",
  METAL = "#a5adb3";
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
function contactGrid(g: T.Group, span: number, y: number, count: number) {
  for (let x = 0; x < count; x++)
    for (let z = 0; z < count; z++) {
      const contact = mesh(
        g,
        new T.SphereGeometry(0.018, 8, 6),
        GOLD,
        -span / 2 + (x * span) / (count - 1),
        y,
        -span / 2 + (z * span) / (count - 1),
        "metal",
      );
      contact.scale.y = 0.65;
      contact.name = "bga-contact";
    }
}
// Small vector package IDs remain legible without external fonts or textures.
function marking(g: T.Group, y: number, code: string, centerX = 0) {
  const segments = [
    [0, 0, 1, 0],
    [1, 0, 1, 1],
    [1, 1, 1, 2],
    [0, 2, 1, 2],
    [0, 1, 0, 2],
    [0, 0, 0, 1],
    [0, 1, 1, 1],
  ];
  const glyphs: Record<string, number[]> = {
    J: [1, 2, 3, 4],
    "2": [0, 1, 6, 4, 3],
    "3": [0, 1, 6, 2, 3],
    "5": [0, 5, 6, 2, 3],
    "6": [0, 5, 6, 4, 2, 3],
    B: [5, 4, 6, 2, 3],
    E: [0, 5, 6, 4, 3],
    P: [0, 1, 6, 5, 4],
  };
  for (const [index, char] of [...code].entries()) {
    const strokes =
      char === "M"
        ? [
            [0, 2, 0, 0],
            [0, 0, 0.5, 1],
            [0.5, 1, 1, 0],
            [1, 0, 1, 2],
          ]
        : (glyphs[char] ?? []).map((segment) => segments[segment]);
    for (const [x1, z1, x2, z2] of strokes) {
      const scale = 0.047;
      const stroke = block(
        g,
        Math.hypot(x2 - x1, z2 - z1) * scale,
        0.003,
        0.008,
        "#b0b5b8",
        centerX +
          (index - (code.length - 1) / 2) * 0.082 +
          ((x1 + x2) / 2 - 0.5) * scale,
        y,
        -0.1 + ((z1 + z2) * scale) / 2,
        "metal",
      );
      stroke.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
      stroke.name = "package-marking";
    }
  }
  block(g, 0.23, 0.003, 0.009, "#868e92", centerX, y, 0.08, "metal");
}

function journey(g: T.Group, asset: string, color: string) {
  const large = asset.endsWith("6p") || asset.endsWith("5");
  box(g, 1, 0.065, 1, SUBSTRATE, 0, 0, 0, "dark", 0.015).name =
    "package-substrate";
  box(
    g,
    large ? 0.89 : 0.83,
    0.095,
    large ? 0.89 : 0.83,
    CERAMIC,
    0,
    0.075,
    0,
    "dark",
    0.025,
  ).name = "ceramic-package";
  contactGrid(g, 0.84, -0.045, large ? 9 : 8);
  cyl(g, 0.023, 0.004, GOLD, -0.33, 0.125, -0.33, "metal").name =
    "pin-one-marker";
  marking(g, 0.125, asset.replace("horizonjourney", "J").toUpperCase());
  block(g, 0.27, 0.004, 0.025, color, 0, 0.126, 0.19).name = "package-accent";
}
function sip(g: T.Group, asset: string, color: string) {
  box(g, 1.15, 0.06, 0.91, SUBSTRATE, 0, 0, 0, "dark", 0.018).name =
    "sip-substrate";
  box(g, 0.48, 0.12, 0.49, CERAMIC, -0.16, 0.09, 0, "dark", 0.023).name =
    "sip-processor";
  box(g, 0.28, 0.065, 0.3, "#303039", 0.32, 0.065, -0.12, "dark", 0.008).name =
    "sip-memory";
  marking(g, 0.152, asset.includes("6m") ? "J6M" : "J6E", -0.16);
  for (let i = 0; i < 9; i++)
    for (const side of [-1, 1]) {
      const x = -0.46 + i * 0.115;
      block(
        g,
        0.047,
        0.039,
        0.061,
        "#9a9788",
        x,
        0.055,
        side * 0.36,
        "metal",
      ).name = "sip-passive";
      block(
        g,
        0.011,
        0.041,
        0.065,
        GOLD,
        x - 0.02,
        0.055,
        side * 0.36,
        "metal",
      );
    }
  for (let i = 0; i < 7; i++) {
    block(
      g,
      0.05,
      0.038,
      0.04,
      CERAMIC,
      0.47,
      0.055,
      -0.27 + 0.085 * i,
      "dark",
    ).name = "sip-passive";
    block(
      g,
      0.025,
      0.004,
      0.055,
      GOLD,
      -0.51 + 0.17 * i,
      -0.034,
      -0.35,
      "metal",
    ).name = "sip-contact";
    block(
      g,
      0.025,
      0.004,
      0.055,
      GOLD,
      -0.51 + 0.17 * i,
      -0.034,
      0.35,
      "metal",
    ).name = "sip-contact";
  }
  block(g, 0.25, 0.004, 0.024, color, -0.16, 0.153, 0.13);
}
function forwardCylinder(
  g: T.Group,
  r: number,
  depth: number,
  color: string,
  x: number,
  y: number,
  z: number,
  finish: Finish = "metal",
) {
  const part = cyl(g, r, depth, color, x, y, z, finish);
  part.rotation.x = Math.PI / 2;
  return part;
}
function matrix(g: T.Group, color: string) {
  box(g, 1.32, 0.2, 1, METAL, 0, 0, 0, "metal", 0.035).name =
    "controller-enclosure";
  box(g, 1.3, 0.028, 0.98, "#59636b", 0, -0.074, 0, "dark", 0.018).name =
    "enclosure-seam";
  for (let i = 0; i < 13; i++)
    block(
      g,
      0.034,
      0.09,
      0.8,
      METAL,
      -0.57 + i * 0.095,
      0.135,
      0.02,
      "metal",
    ).name = "cooling-fin";
  for (const x of [-0.69, 0.69]) {
    box(g, 0.17, 0.03, 0.28, METAL, x, -0.064, 0.1, "metal", 0.027).name =
      "controller-mount";
    for (const z of [0.02, 0.18])
      cyl(g, 0.024, 0.007, "#354049", x, -0.044, z, "dark");
  }
  box(
    g,
    0.48,
    0.14,
    0.18,
    "#30353b",
    -0.27,
    -0.005,
    -0.57,
    "dark",
    0.018,
  ).name = "controller-connector";
  block(g, 0.4, 0.091, 0.012, "#141c21", -0.27, -0.005, -0.667, "dark");
  for (let n = 0; n < 8; n++)
    block(
      g,
      0.017,
      0.046,
      0.01,
      GOLD,
      -0.42 + n * 0.043,
      -0.005,
      -0.678,
      "metal",
    );
  for (let n = 0; n < 3; n++) {
    const x = 0.12 + n * 0.15;
    forwardCylinder(g, 0.058, 0.14, "#333b45", x, 0, -0.56, "dark").name =
      "controller-connector";
    forwardCylinder(g, 0.045, 0.025, n === 0 ? color : METAL, x, 0, -0.64);
    forwardCylinder(g, 0.029, 0.028, "#151c20", x, 0, -0.66, "dark");
  }
  for (const x of [-0.57, 0.57])
    for (const z of [-0.42, 0.42])
      cyl(g, 0.018, 0.007, "#41464b", x, 0.105, z, "dark");
}
function mono(g: T.Group, color: string) {
  box(g, 1.04, 0.29, 0.6, "#343d45", 0, 0, 0.055, "dark", 0.07).name =
    "integrated-camera-enclosure";
  box(g, 0.97, 0.032, 0.56, METAL, 0, -0.142, 0.055, "metal", 0.025).name =
    "camera-baseplate";
  box(g, 0.53, 0.24, 0.16, color, 0, 0.022, -0.31, "paint", 0.025).name =
    "camera-lens-mount";
  forwardCylinder(g, 0.137, 0.17, "#1d252e", 0, 0.025, -0.42, "dark").name =
    "lens-barrel";
  forwardCylinder(g, 0.123, 0.024, METAL, 0, 0.025, -0.513);
  forwardCylinder(g, 0.101, 0.012, "#173c50", 0, 0.025, -0.531, "glass").name =
    "optical-surface";
  forwardCylinder(g, 0.049, 0.003, "#366880", -0.022, 0.047, -0.539, "glass");
  for (let n = 0; n < 7; n++)
    block(
      g,
      0.032,
      0.022,
      0.32,
      "#49545c",
      -0.39 + n * 0.13,
      0.154,
      0.065,
      "dark",
    ).name = "camera-cooling-rib";
  for (const x of [-0.54, 0.54]) {
    box(g, 0.13, 0.028, 0.31, METAL, x, -0.13, 0.05, "metal", 0.027).name =
      "windshield-mount";
    cyl(g, 0.02, 0.008, "#252c32", x, -0.112, 0.05, "dark");
  }
  box(g, 0.21, 0.13, 0.14, "#242b32", 0.27, -0.015, 0.41, "dark", 0.014).name =
    "camera-connector";
  block(g, 0.14, 0.073, 0.012, "#111a22", 0.27, -0.015, 0.485, "dark");
}
export function horizonComponentModel(
  asset: string,
  color: string,
  style: RenderStyle,
): T.Group | undefined {
  const entry = EXTENDED_ASSETS.find(
    (candidate) => candidate.id === asset && candidate.collection === "horizon",
  );
  if (!entry) return undefined;
  const root = group(style),
    detail = group(style);
  root.name = `${asset}-${style}`;
  root.userData.representation = "illustrative";
  detail.name = "physical-model";
  if (asset === "horizonmatrix6") matrix(detail, color);
  else if (asset === "horizonmono6") mono(detail, color);
  else if (asset.endsWith("sip")) sip(detail, asset, color);
  else journey(detail, asset, color);
  finishModel(detail);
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
