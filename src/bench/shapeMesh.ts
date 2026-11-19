// A part's shape (parts/shapes.ts) as three.js objects (R169, R170): the
// bench's realistic drawing, and the CAD look's (light solids with their
// edges drawn). A board's top face carries a texture of its artwork: the
// maker's own traces, pads and silkscreen where its layout file gives them
// (parts/shapeData/pcbArt.ts), else the pads and outlines its features imply.
// Pins and chip legs are instanced, so a 40-pin header is a few draw calls.
// Meshes carry what the bench animates in `userData`: an LED's pin and
// colour, a screen, a shaft.

import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  EdgesGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Path,
  PlaneGeometry,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  Vector2,
  Vector3,
  type Material,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Feature, Finish, PartShape, PcbArt } from "../parts/shapes";

export type ShapeLook = "real" | "cad";
type Pcb = Extract<Feature, { kind: "pcb" }>;

/** Each finish's colour on the bench (a look, not a figure). */
const FINISH: Record<Finish, { color: string; metalness?: number; roughness?: number; opacity?: number }> = {
  "pcb-teal": { color: "#0f6b7c", roughness: 0.5 },
  "pcb-blue": { color: "#17438a", roughness: 0.5 },
  "pcb-green": { color: "#1f6b2c", roughness: 0.5 },
  "pcb-black": { color: "#17181c", roughness: 0.5 },
  "pcb-red": { color: "#a3211b", roughness: 0.5 },
  "pcb-purple": { color: "#4c2378", roughness: 0.5 },
  black: { color: "#1c1d21", roughness: 0.5 },
  white: { color: "#f0f0ec", roughness: 0.45 },
  grey: { color: "#868b93", roughness: 0.55 },
  metal: { color: "#c9cdd2", metalness: 0.9, roughness: 0.28 },
  gold: { color: "#d9b24a", metalness: 0.95, roughness: 0.25 },
  copper: { color: "#b87333", metalness: 0.9, roughness: 0.3 },
  yellow: { color: "#f0bd22", roughness: 0.5 },
  orange: { color: "#e8873a", roughness: 0.5 },
  red: { color: "#c62828", roughness: 0.5 },
  blue: { color: "#1f5fbf", roughness: 0.5 },
  green: { color: "#2e9d4a", roughness: 0.5 },
  beige: { color: "#e3d6b5", roughness: 0.65 },
  clear: { color: "#e8f4ff", roughness: 0.08, opacity: 0.45 },
};
const LED_RGB = { red: "#ff4a4a", green: "#3ddc6b", yellow: "#ffd23f", blue: "#4aa3ff", white: "#ffffff", orange: "#ff9a3c", rgb: "#ffffff" } as const;

const mix = (a: string, b: string, t: number) => `#${new Color(a).lerp(new Color(b), t).getHexString()}`;

/** Materials, shared within one build: one per finish and look. */
export class ShapeMaterials {
  private cache = new Map<string, MeshStandardMaterial>();
  readonly edges: LineBasicMaterial;
  constructor(
    readonly look: ShapeLook,
    readonly cad: { fill: string; line: string } = { fill: "#f4f6f8", line: "#2a3340" },
  ) {
    this.edges = new LineBasicMaterial({ color: new Color(cad.line) });
  }
  finish(f: Finish): MeshStandardMaterial {
    return this.colour(this.look === "cad" ? "cad" : f, () => {
      const spec = FINISH[f];
      return new MeshStandardMaterial({ color: new Color(spec.color), metalness: spec.metalness ?? 0, roughness: spec.roughness ?? 0.6, transparent: spec.opacity !== undefined, opacity: spec.opacity ?? 1 });
    });
  }
  /** A plain colour that isn't a finish (a socket's inside, a chip's mark); the CAD look's fill there. */
  plain(color: string, roughness = 0.6, metalness = 0): MeshStandardMaterial {
    return this.colour(this.look === "cad" ? "cad" : `plain:${color}:${roughness}:${metalness}`, () => new MeshStandardMaterial({ color: new Color(color), roughness, metalness }));
  }
  private colour(key: string, make: () => MeshStandardMaterial): MeshStandardMaterial {
    let m = this.cache.get(key);
    if (!m) {
      m = key === "cad" ? new MeshStandardMaterial({ color: new Color(this.cad.fill), roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }) : make();
      this.cache.set(key, m);
    }
    return m;
  }
  dispose() {
    for (const m of this.cache.values()) m.dispose();
    this.edges.dispose();
  }
}

/** A canvas texture with one line of text, for printed markings. */
function textTexture(text: string, color: string): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 96;
  const g = canvas.getContext("2d");
  if (g) {
    g.fillStyle = color;
    g.font = "600 52px system-ui, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, 256, 48, 500);
  }
  const t = new CanvasTexture(canvas);
  t.anisotropy = 4;
  t.colorSpace = SRGBColorSpace;
  return t;
}

function place<T extends Object3D>(o: T, x: number, y: number, z: number): T {
  o.position.set(x, y, z);
  return o;
}

/** A box from its lower-left-bottom corner; its edges rounded in the realistic look. */
function box(w: number, d: number, h: number, m: Material, x: number, y: number, z: number, round = 0): Mesh {
  const least = Math.min(w, d, h);
  const geo = round > 0 && least >= 0.8 ? new RoundedBoxGeometry(w, d, h, 3, Math.min(round, least * 0.22)) : new BoxGeometry(w, d, h);
  return place(new Mesh(geo, m), x + w / 2, y + d / 2, z + h / 2);
}

/** One geometry at many places (and turns about z): pins and legs. */
function instanced(geometry: BufferGeometry, m: Material, at: [number, number, number, number?][]): InstancedMesh {
  const mesh = new InstancedMesh(geometry, m, at.length);
  const mat = new Matrix4();
  const turn = new Matrix4();
  at.forEach(([x, y, z, deg], i) => {
    mat.makeTranslation(x, y, z);
    if (deg) mat.multiply(turn.makeRotationZ((deg * Math.PI) / 180));
    mesh.setMatrixAt(i, mat);
  });
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

/** A gull-wing leg pointing along +y from the body's edge at y = 0: shoulder, riser and foot, `w` wide. */
function gullWing(w: number, shoulder: number, out = 1.0): BufferGeometry {
  const t = 0.15;
  const parts = [
    new BoxGeometry(w, out * 0.45, t).translate(0, out * 0.225, shoulder),
    new BoxGeometry(w, t, shoulder).translate(0, out * 0.45, shoulder / 2 + t / 2),
    new BoxGeometry(w, out * 0.55, t).translate(0, out * 0.725, t / 2),
  ];
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

type Chip = Extract<Feature, { kind: "chip" }>;

/** A chip's legs, in the chip's own frame (its lower-left corner at 0, 0). */
function chipLegs(f: Chip, m: MeshStandardMaterial): Object3D | null {
  const { w, d, h, pins, package: pkg } = f;
  const at: [number, number, number, number][] = [];
  const along = (n: number, len: number, pitchMax: number) => {
    const pitch = Math.min(pitchMax, (len * 0.88) / Math.max(1, n));
    return { pitch, at: (i: number) => len / 2 + (i - (n - 1) / 2) * pitch };
  };
  if (pkg === "qfp") {
    const per = Math.max(1, Math.round(pins / 4));
    const a = along(per, w, 0.8);
    const b = along(per, d, 0.8);
    for (let i = 0; i < per; i++) at.push([a.at(i), d, f.z, 0], [a.at(i), 0, f.z, 180], [w, b.at(i), f.z, -90], [0, b.at(i), f.z, 90]);
    return instanced(gullWing(Math.min(a.pitch, b.pitch) * 0.5, h * 0.45), m, at);
  }
  if (pkg === "soic" || pkg === "dip") {
    const per = Math.max(1, Math.round(pins / 2));
    const wide = w >= d; // the legs are on the long sides
    const a = along(per, wide ? w : d, pkg === "dip" ? 2.54 : 1.27);
    for (let i = 0; i < per; i++) {
      if (wide) at.push([a.at(i), d, f.z, 0], [a.at(i), 0, f.z, 180]);
      else at.push([w, a.at(i), f.z, -90], [0, a.at(i), f.z, 90]);
    }
    // A DIP's legs go down into its socket or the board; an SOIC's rest on it.
    return pkg === "dip" ? instanced(gullWing(0.5, h * 0.5, 0.7).translate(0, 0, -h * 0.3), m, at) : instanced(gullWing(a.pitch * 0.45, h * 0.45), m, at);
  }
  if (pkg === "sot") {
    const wide = w >= d;
    const leg = gullWing(Math.min(0.45, (wide ? w : d) * 0.18), h * 0.45, 0.7);
    if (wide) at.push([w * 0.2, 0, f.z, 180], [w * 0.8, 0, f.z, 180], [w * 0.5, d, f.z, 0]);
    else at.push([0, d * 0.2, f.z, 90], [0, d * 0.8, f.z, 90], [w, d * 0.5, f.z, -90]);
    return instanced(leg, m, at);
  }
  return null; // qfn and modules: pads underneath
}

// ---- the board's artwork, as a texture on its top face

const tex = (canvas: HTMLCanvasElement) => {
  const t = new CanvasTexture(canvas);
  t.anisotropy = 8;
  t.colorSpace = SRGBColorSpace;
  return t;
};

/** What a shape's own features imply on its board when its maker publishes no layout: pads under header pins, an outline round each part. */
function impliedArt(shape: PartShape, pcb: Pcb): Pick<PcbArt, "traces" | "pads" | "rings" | "silk" | "texts"> {
  const rings: number[] = [];
  const silk: number[] = [];
  const rect = (x: number, y: number, w: number, d: number) => {
    const g = 0.25;
    const [a, b, c, e] = [x - g, y - g, x + w + g, y + d + g];
    silk.push(a, b, c, b, 0.15, c, b, c, e, 0.15, c, e, a, e, 0.15, a, e, a, b, 0.15);
  };
  for (const f of shape.features) {
    if (f.kind === "header") {
      for (let r = 0; r < f.rows; r++)
        for (let i = 0; i < f.pins; i++) rings.push(f.x - pcb.x + (f.along === "x" ? i : r) * f.pitch, f.y - pcb.y + (f.along === "x" ? r : i) * f.pitch, f.pitch * 0.68, f.pitch * 0.4);
    } else if ((f.kind === "box" || f.kind === "chip" || f.kind === "fins") && Math.abs(f.z - pcb.t) < 0.3 && Math.min(f.w, f.d) >= 1.5 && !("rot" in f && f.rot)) {
      rect(f.x - pcb.x, f.y - pcb.y, f.w, f.d);
    } else if (f.kind === "cylinder" && f.axis === "z" && Math.abs(f.z - pcb.t) < 0.3) {
      const r = f.diameter / 2 + 0.25;
      for (let a = 0; a < 360; a += 20) {
        const p = (t: number) => [f.x - pcb.x + r * Math.cos((t * Math.PI) / 180), f.y - pcb.y + r * Math.sin((t * Math.PI) / 180)];
        silk.push(...p(a), ...p(a + 20), 0.15);
      }
    }
  }
  return { traces: [], pads: [], rings, silk, texts: [] };
}

/** The board's top as a picture: solder mask, traces under it, tinned pads, drilled holes, white silkscreen; or, in the CAD look, a drafting of the same. */
function pcbTexture(pcb: Pcb, art: Pick<PcbArt, "traces" | "pads" | "rings" | "silk" | "texts">, mats: ShapeMaterials): CanvasTexture {
  const s = Math.max(6, Math.min(28, 2048 / Math.max(pcb.w, pcb.d)));
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(pcb.w * s);
  canvas.height = Math.ceil(pcb.d * s);
  const g = canvas.getContext("2d");
  if (!g) return tex(canvas);
  const cad = mats.look === "cad";
  const mask = cad ? mats.cad.fill : FINISH[pcb.finish].color;
  const ink = mats.cad.line;
  const X = (x: number) => x * s;
  const Y = (y: number) => (pcb.d - y) * s;
  g.fillStyle = mask;
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.lineCap = "round";
  g.lineJoin = "round";
  // Copper under the mask reads as a lighter shade of it.
  g.strokeStyle = cad ? mix(mask, ink, 0.22) : mix(mask, "#ffffff", 0.2);
  for (let i = 0; i < art.traces.length; i += 5) {
    g.lineWidth = Math.max(1, art.traces[i + 4] * s);
    g.beginPath();
    g.moveTo(X(art.traces[i]), Y(art.traces[i + 1]));
    g.lineTo(X(art.traces[i + 2]), Y(art.traces[i + 3]));
    g.stroke();
  }
  const tin = "#d2d6da";
  for (let i = 0; i < art.pads.length; i += 5) {
    const [x, y, dx, dy, deg] = art.pads.slice(i, i + 5);
    g.save();
    g.translate(X(x), Y(y));
    g.rotate((-deg * Math.PI) / 180);
    if (cad) {
      g.strokeStyle = ink;
      g.lineWidth = 1;
      g.strokeRect((-dx / 2) * s, (-dy / 2) * s, dx * s, dy * s);
    } else {
      g.fillStyle = tin;
      g.fillRect((-dx / 2) * s, (-dy / 2) * s, dx * s, dy * s);
    }
    g.restore();
  }
  for (let i = 0; i < art.rings.length; i += 4) {
    const [x, y, outer, drill] = art.rings.slice(i, i + 4);
    g.beginPath();
    g.arc(X(x), Y(y), (outer / 2) * s, 0, Math.PI * 2);
    if (cad) {
      g.strokeStyle = ink;
      g.lineWidth = 1;
      g.stroke();
    } else {
      g.fillStyle = tin;
      g.fill();
    }
    g.beginPath();
    g.arc(X(x), Y(y), (drill / 2) * s, 0, Math.PI * 2);
    g.fillStyle = cad ? mix(mask, ink, 0.5) : "#15161a";
    g.fill();
  }
  g.strokeStyle = cad ? ink : "#f3f3ec";
  for (let i = 0; i < art.silk.length; i += 5) {
    g.lineWidth = Math.max(1, art.silk[i + 4] * s);
    g.beginPath();
    g.moveTo(X(art.silk[i]), Y(art.silk[i + 1]));
    g.lineTo(X(art.silk[i + 2]), Y(art.silk[i + 3]));
    g.stroke();
  }
  g.fillStyle = cad ? ink : "#f3f3ec";
  g.textBaseline = "alphabetic";
  for (const [x, y, size, deg, text] of art.texts) {
    g.save();
    g.translate(X(x), Y(y));
    // An upside-down text is read from the other side on a real board: Eagle prints it turned back.
    const turn = deg > 90 && deg <= 270 ? deg - 180 : deg;
    g.rotate((-turn * Math.PI) / 180);
    g.font = `600 ${Math.max(6, size * s * 1.15)}px ui-monospace, Menlo, monospace`;
    if (turn !== deg) {
      g.textAlign = "right";
      g.textBaseline = "top";
    }
    g.fillText(text, 0, 0);
    g.restore();
  }
  const t = tex(canvas);
  // The top face's UVs are its x and y in millimetres.
  t.repeat.set(1 / pcb.w, 1 / pcb.d);
  return t;
}

// ---- small pictures for a cylinder's top

function capTexture(kind: "mesh" | "vent", base: string): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const g = canvas.getContext("2d");
  if (g) {
    g.fillStyle = base;
    g.fillRect(0, 0, 128, 128);
    if (kind === "mesh") {
      // An ultrasonic transducer's grille: a dark weave inside a metal rim.
      g.fillStyle = "#3a3d42";
      g.beginPath();
      g.arc(64, 64, 52, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#8d9299";
      for (let y = 14; y < 116; y += 7) for (let x = 14 + ((y / 7) % 2) * 3.5; x < 116; x += 7) if (Math.hypot(x - 64, y - 64) < 50) g.fillRect(x, y, 2.4, 2.4);
    } else {
      // An electrolytic capacitor's top: scored so it can vent.
      g.strokeStyle = "#7d838a";
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(64, 14);
      g.lineTo(64, 114);
      g.moveTo(22, 40);
      g.lineTo(106, 88);
      g.moveTo(106, 40);
      g.lineTo(22, 88);
      g.stroke();
    }
  }
  return tex(canvas);
}

/** An AA cell's wrap, round its side (v runs along the cell): a dark body, a copper band at the + end. */
function cellTexture(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 8;
  canvas.height = 256;
  const g = canvas.getContext("2d");
  if (g) {
    g.fillStyle = "#23262b";
    g.fillRect(0, 0, 8, 256);
    g.fillStyle = "#b86f2c";
    g.fillRect(0, 0, 8, 62);
    g.fillStyle = "#d9dde1";
    g.fillRect(0, 62, 8, 4);
    g.fillRect(0, 0, 8, 5);
    g.fillRect(0, 251, 8, 5);
  }
  return tex(canvas);
}

// ---- features

type Ctx = { mats: ShapeMaterials; real: boolean; pcb: Pcb | null; art: Pick<PcbArt, "traces" | "pads" | "rings" | "silk" | "texts"> | null };

/** Which edge of the board a socket faces: the one it reaches past or sits closest to; null when it is in the middle. */
function facing(f: { x: number; y: number; w: number; d: number }, pcb: Pcb): "left" | "right" | "bottom" | "top" | null {
  const gaps: ["left" | "right" | "bottom" | "top", number][] = [
    ["left", f.x - pcb.x],
    ["right", pcb.x + pcb.w - (f.x + f.w)],
    ["bottom", f.y - pcb.y],
    ["top", pcb.y + pcb.d - (f.y + f.d)],
  ];
  const [edge, gap] = gaps.reduce((a, b) => (b[1] < a[1] ? b : a));
  return gap < 1.5 ? edge : null;
}

function feature(f: Feature, c: Ctx): Object3D | null {
  const { mats, real } = c;
  switch (f.kind) {
    case "pcb": {
      const pts = f.outline ?? [
        [0, 0],
        [f.w, 0],
        [f.w, f.d],
        [0, f.d],
      ];
      const shape = new Shape(pts.map(([x, y]) => new Vector2(x, y)));
      for (const [x, y, dia] of f.holes ?? []) {
        const p = new Path();
        p.absarc(x, y, dia / 2, 0, Math.PI * 2, true);
        shape.holes.push(p);
      }
      const geo = new ExtrudeGeometry(shape, { depth: f.t, bevelEnabled: false, curveSegments: 16 });
      const art = c.art;
      const base = FINISH[f.finish];
      // Faces (group 0) carry the artwork; the cut edge (group 1) shows the laminate, darker.
      const face = art
        ? new MeshStandardMaterial({ map: pcbTexture(f, art, mats), roughness: real ? 0.42 : 1, metalness: real ? 0.08 : 0, polygonOffset: !real, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
        : mats.finish(f.finish);
      const edge = real ? mats.plain(mix(base.color, "#3b3320", 0.45), 0.8) : mats.finish(f.finish);
      return place(new Mesh(geo, [face, edge]), f.x, f.y, 0);
    }
    case "box": {
      const g = new Group();
      g.add(box(f.w, f.d, f.h, mats.finish(f.finish), f.x, f.y, f.z, real ? 0.35 : 0));
      // A metal socket on the board's edge is open towards it: a dark mouth with its tongue.
      const edge = real && f.finish === "metal" && c.pcb && f.h >= 2 ? facing(f, c.pcb) : null;
      if (edge) {
        const along = edge === "left" || edge === "right" ? f.d : f.w;
        const [mw, mh] = [along * 0.78, f.h * 0.62];
        const mouth = mats.plain("#0c0d10", 0.9);
        const tongue = mats.plain("#e9e9e4", 0.5);
        const z = f.z + f.h * 0.19;
        if (edge === "left") g.add(box(0.4, mw, mh, mouth, f.x - 0.03, f.y + (f.d - mw) / 2, z), box(0.5, mw * 0.72, mh * 0.2, tongue, f.x - 0.04, f.y + (f.d - mw * 0.72) / 2, z + mh * 0.4));
        else if (edge === "right") g.add(box(0.4, mw, mh, mouth, f.x + f.w - 0.37, f.y + (f.d - mw) / 2, z), box(0.5, mw * 0.72, mh * 0.2, tongue, f.x + f.w - 0.46, f.y + (f.d - mw * 0.72) / 2, z + mh * 0.4));
        else if (edge === "bottom") g.add(box(mw, 0.4, mh, mouth, f.x + (f.w - mw) / 2, f.y - 0.03, z), box(mw * 0.72, 0.5, mh * 0.2, tongue, f.x + (f.w - mw * 0.72) / 2, f.y - 0.04, z + mh * 0.4));
        else g.add(box(mw, 0.4, mh, mouth, f.x + (f.w - mw) / 2, f.y + f.d - 0.37, z), box(mw * 0.72, 0.5, mh * 0.2, tongue, f.x + (f.w - mw * 0.72) / 2, f.y + f.d - 0.46, z + mh * 0.4));
      }
      if (f.label && real && !edge) g.add(label(f.label, f.x, f.y, f.z + f.h, f.w, f.d, f.finish === "white" || f.finish === "yellow" || f.finish === "beige" || f.finish === "metal" ? "#30343a" : "#e6e6e6"));
      return g;
    }
    case "cylinder": {
      const r = f.diameter / 2;
      const side = mats.finish(f.finish);
      let material: Material | Material[] = side;
      // A can standing on a board: a capacitor's scored top, or a transducer's grille.
      if (real && f.axis === "z" && f.diameter >= 4 && c.pcb && Math.abs(f.z - c.pcb.t) < 0.5 && f.finish !== "white") {
        const grille = f.diameter >= 12;
        const top = new MeshStandardMaterial({ map: capTexture(grille ? "mesh" : "vent", grille ? "#b9bec4" : "#c4c8cd"), metalness: 0.6, roughness: 0.4 });
        // three's cylinder: sides, then the +y cap, then the −y one; turned to stand on z, +y is the top.
        material = [side, top, side];
      }
      // An AA cell (IEC LR6: about 14.5 × 50.5 mm) lying in its holder: its wrap, bare ends and the + cap's nub (a look).
      const cell = real && f.axis !== "z" && f.diameter >= 13.5 && f.diameter <= 15 && f.h >= 48 && f.h <= 52;
      if (cell) material = [new MeshStandardMaterial({ map: cellTexture(), roughness: 0.35, metalness: 0.3 }), mats.finish("metal"), mats.finish("metal")];
      const mesh = new Mesh(new CylinderGeometry(r, r, f.h, 40), material);
      if (cell) {
        const nub = new Mesh(new CylinderGeometry(2.7, 2.7, 1.2, 20), mats.finish("metal"));
        nub.position.y = f.h / 2 + 0.6;
        mesh.add(nub);
      }
      // three's cylinder stands on y: turn it to stand on z, or lie along x or y.
      if (f.axis === "z") {
        mesh.rotation.x = Math.PI / 2;
        place(mesh, f.x, f.y, f.z + f.h / 2);
      } else if (f.axis === "x") {
        mesh.rotation.z = Math.PI / 2;
        place(mesh, f.x + f.h / 2, f.y, f.z + r);
      } else place(mesh, f.x, f.y + f.h / 2, f.z + r);
      mesh.userData.cylinder = { axis: f.axis, diameter: f.diameter };
      return mesh;
    }
    case "chip": {
      const g = new Group();
      const can = f.package === "module";
      g.add(box(f.w, f.d, f.h, can ? mats.finish("metal") : mats.plain("#232429", 0.42), 0, 0, f.z, real ? (can ? 0.3 : 0.12) : 0));
      const legs = chipLegs(f, mats.finish("metal"));
      if (legs) g.add(legs);
      if (real && !can && Math.min(f.w, f.d) >= 2) {
        // The pin-1 mark: a dimple at one corner.
        const r = Math.min(f.w, f.d) * 0.07;
        const dot = new Mesh(new CylinderGeometry(r, r, 0.04, 16), mats.plain("#3b3d44", 0.7));
        dot.rotation.x = Math.PI / 2;
        g.add(place(dot, Math.min(f.w, f.d) * 0.16, Math.min(f.w, f.d) * 0.16, f.z + f.h + 0.01));
      }
      if (f.label && real && Math.max(f.w, f.d) >= 4) g.add(label(f.label, 0, 0, f.z + f.h, f.w, f.d, can ? "#3a3d42" : "#a9adb4", f.d > f.w * 1.4));
      g.position.set(f.x, f.y, 0);
      if (f.rot) {
        // Turn about the chip's centre.
        const pivot = new Group();
        pivot.position.set(f.x + f.w / 2, f.y + f.d / 2, 0);
        g.position.set(-f.w / 2, -f.d / 2, 0);
        pivot.rotation.z = (f.rot * Math.PI) / 180;
        pivot.add(g);
        return pivot;
      }
      return g;
    }
    case "header": {
      const g = new Group();
      const step = f.pitch;
      const housing = mats.plain("#1b1c20", 0.45);
      const pin = mats.finish("gold");
      const at: [number, number][] = [];
      for (let r = 0; r < f.rows; r++) for (let i = 0; i < f.pins; i++) at.push(f.along === "x" ? [f.x + i * step, f.y + r * step] : [f.x + r * step, f.y + i * step]);
      // The plastic is one block per pin, a hair apart, as a real strip is scored to snap.
      const block = (h: number, z: number) => instanced(new BoxGeometry(step - 0.1, step - 0.1, h), housing, at.map(([x, y]) => [x, y, z + h / 2]));
      const pins = (len: number, z: number, lie = false) => instanced(lie ? new BoxGeometry(0.64, len, 0.64) : new BoxGeometry(0.64, 0.64, len), pin, at.map(([x, y]) => (lie ? [x, y - len / 2 - step / 2, z] : [x, y, z + len / 2])));
      if (f.style === "female") {
        g.add(block(8.5, f.z));
        // Each socket's mouth, and the contact glinting inside it.
        g.add(instanced(new BoxGeometry(1.15, 1.15, 0.3), mats.plain("#050506", 0.9), at.map(([x, y]) => [x, y, f.z + 8.5 - 0.13])));
        if (real) g.add(instanced(new BoxGeometry(0.5, 0.5, 0.1), pin, at.map(([x, y]) => [x, y, f.z + 8.5 - 0.02])));
      } else if (f.style === "male-up") {
        g.add(block(2.5, f.z), pins(8.5, f.z));
      } else if (f.style === "male-down") {
        // Soldered from below: the plastic under the board, the pins below it, 8.5 mm in all past the PCB's
        // bottom (the Nano's drawing), and their short ends just above the board's top.
        g.add(block(2.5, -2.5), pins(8.5 + f.z + 1, -8.5));
      } else {
        // Right angle: the pins point out past the board's edge along y.
        g.add(block(2.5, f.z), pins(6, f.z + 1.25, true));
      }
      return g;
    }
    case "fins": {
      const g = new Group();
      const m = mats.finish(f.finish);
      const base = Math.min(2, f.h * 0.2);
      g.add(box(f.w, f.d, base, m, f.x, f.y, f.z));
      // Plates that run along x, stacked across y.
      const n = Math.max(2, f.fins);
      const t = Math.max(0.6, (f.d / n) * 0.35);
      for (let i = 0; i < n; i++) g.add(box(f.w, t, f.h - base, m, f.x, f.y + (i * (f.d - t)) / (n - 1), f.z + base));
      return g;
    }
    case "screen": {
      const mat = real ? new MeshStandardMaterial({ color: "#05070c", roughness: 0.15, emissive: new Color("#000000") }) : mats.finish("black");
      const mesh = place(new Mesh(new PlaneGeometry(f.w, f.d), mat), f.x + f.w / 2, f.y + f.d / 2, f.z + 0.02);
      mesh.userData.screen = true;
      return mesh;
    }
    case "led": {
      const colour = LED_RGB[f.colour];
      const lens = real ? new MeshStandardMaterial({ color: colour, roughness: 0.25, emissive: new Color(colour), emissiveIntensity: 0, transparent: true, opacity: 0.92 }) : mats.finish("white");
      const s = f.size;
      const g = new Group();
      let lit: Mesh;
      if (f.round) {
        // A through-hole LED: a barrel with a domed top.
        lit = place(new Mesh(new CylinderGeometry(s / 2, s / 2, s * 0.7, 24), lens), f.x, f.y, f.z + s * 0.35);
        lit.rotation.x = Math.PI / 2;
        g.add(lit, place(new Mesh(new SphereGeometry(s / 2, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), lens), f.x, f.y, f.z + s * 0.7));
        g.children[1].rotation.x = Math.PI / 2;
      } else {
        // A chip LED: a pale body with end caps, the lens on top.
        const h = Math.min(0.7, s / 2);
        g.add(box(s, s * 0.6, h * 0.5, mats.plain("#e9e3cf", 0.6), f.x - s / 2, f.y - s * 0.3, f.z));
        lit = box(s * 0.62, s * 0.6, h * 0.5, lens, f.x - s * 0.31, f.y - s * 0.3, f.z + h * 0.5, real ? 0.1 : 0);
        g.add(lit);
      }
      // Every lit piece shares the one lens material.
      lit.userData.led = { pin: f.pin ?? "", colour, x: f.x, y: f.y };
      return g;
    }
    case "text": {
      if (!real || c.art?.texts.length) return null; // the maker's own silkscreen says it
      return label(f.text, f.x - f.w / 2, f.y - f.w / 12, f.z, f.w, f.w / 6, FINISH[f.finish].color);
    }
  }
}

function label(text: string, x: number, y: number, z: number, w: number, d: number, color: string, turned = false): Mesh {
  const [lw, ld] = turned ? [d, w] : [w, d];
  const h = Math.min(ld * 0.6, lw / 5.3);
  const mesh = new Mesh(new PlaneGeometry(lw * 0.9, h), new MeshStandardMaterial({ map: textTexture(text, color), transparent: true, depthWrite: false, roughness: 0.6 }));
  if (turned) mesh.rotation.z = Math.PI / 2;
  return place(mesh, x + w / 2, y + d / 2, z + 0.03);
}

/**
 * The part's shape as one group in its own frame. `art` is its maker's
 * board artwork, when its layout file is published. In the CAD look, every
 * solid's edges are drawn too.
 */
export function buildShape(shape: PartShape, mats: ShapeMaterials, art: PcbArt | null = null): Group {
  const g = new Group();
  const real = mats.look === "real";
  const pcb = shape.features.find((f): f is Pcb => f.kind === "pcb") ?? null;
  const ctx: Ctx = { mats, real, pcb, art: pcb ? (art ?? impliedArt(shape, pcb)) : null };
  for (const f of shape.features) {
    const o = feature(f, ctx);
    if (o) g.add(o);
  }
  if (!real) addEdges(g, mats.edges);
  return g;
}

/** Draw every solid's edges (the CAD look): creases sharper than 25°, as a drafting view shows them; an instanced mesh's at each of its places. */
export function addEdges(root: Object3D, line: LineBasicMaterial) {
  const solids: Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof Mesh && !(o.geometry instanceof PlaneGeometry) && !o.userData.edged) solids.push(o);
  });
  const v = new Vector3();
  const m = new Matrix4();
  for (const mesh of solids) {
    mesh.userData.edged = true;
    let geo: BufferGeometry = new EdgesGeometry(mesh.geometry, 25);
    if (mesh instanceof InstancedMesh) {
      const base = geo.getAttribute("position");
      const out: number[] = [];
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m);
        for (let k = 0; k < base.count; k++) {
          v.fromBufferAttribute(base, k).applyMatrix4(m);
          out.push(v.x, v.y, v.z);
        }
      }
      geo.dispose();
      geo = new BufferGeometry();
      geo.setAttribute("position", new Float32BufferAttribute(out, 3));
    }
    const edges = new LineSegments(geo, line);
    edges.userData.edges = true;
    mesh.add(edges);
  }
}
