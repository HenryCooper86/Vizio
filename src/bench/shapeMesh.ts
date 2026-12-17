// A part's shape (parts/shapes.ts) as three.js objects (R169, R170): the
// bench's realistic drawing, and the CAD look's (light solids with their
// edges drawn). A board's top face carries a texture of its artwork: the
// maker's own traces, pads and silkscreen where its layout file gives them
// (parts/shapeData/pcbArt.ts), else the pads and outlines its features imply.
// Pins and chip legs are instanced, so a 40-pin header is a few draw calls.
// Meshes carry what the bench animates in `userData`: an LED's pin and
// colour, a screen, a shaft, and each feature's object its index.

import {
  BoxGeometry,
  CircleGeometry,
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
import { PASSIVES_BY_SOURCE } from "../parts/shapeData/passives";
import type { Feature, Finish, PartShape, PcbArt, PcbPassive } from "../parts/shapes";
import { idleGlass, isMatrixFace, paintGlass } from "../picture/glass";

export type ShapeLook = "real" | "cad";
type Pcb = Extract<Feature, { kind: "pcb" }>;

/** Each finish's colour on the bench (a look, not a figure). */
const FINISH: Record<Finish, { color: string; metalness?: number; roughness?: number; opacity?: number }> = {
  "pcb-navy": { color: "#111e33", roughness: 0.5 },
  "pcb-teal": { color: "#0f6b7c", roughness: 0.5 },
  "pcb-blue": { color: "#17438a", roughness: 0.5 },
  "pcb-green": { color: "#1f6b2c", roughness: 0.5 },
  "pcb-black": { color: "#17181c", roughness: 0.5 },
  "pcb-red": { color: "#a3211b", roughness: 0.5 },
  "pcb-purple": { color: "#4c2378", roughness: 0.5 },
  graphite: { color: "#353b44", roughness: 0.46 },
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
    // SOT-23 variants use three, five or six leads. A five-lead package omits
    // the centre lead on one side; keep its two outer leads on the same pitch.
    for (const side of [0, 1]) {
      const count = pins === 4 ? (side ? 1 : 3) : (side ? Math.floor(pins / 2) : Math.ceil(pins / 2));
      for (let i = 0; i < count; i++) {
        const pos = (wide ? w : d) * (count === 1 ? 0.5 : 0.2 + 0.6 * i / (count - 1));
        at.push(wide ? [pos, side * d, f.z, side ? 0 : 180] : [side * w, pos, f.z, side ? -90 : 90]);
      }
    }
    return instanced(leg, m, at);
  }
  if (pkg === "qfn" && w === d && pins % 4 === 0) {
    const row = along(pins / 4, w, 0.65);
    for (let i = 0; i < pins / 4; i++) {
      const p = row.at(i);
      at.push([p, 0, f.z + 0.07, 0], [p, d, f.z + 0.07, 0], [0, p, f.z + 0.07, 90], [w, p, f.z + 0.07, 90]);
    }
    return instanced(new BoxGeometry(row.pitch * 0.48, 0.32, 0.14), m, at);
  }
  return null;
}

/** Populate the pads located in the maker's layout. Each finish is one draw call per board. */
function surfaceMountParts(parts: readonly PcbPassive[], pcb: Pcb, mats: ShapeMaterials): Group {
  const batches = new Map<Material, Matrix4[]>();
  function piece(p: PcbPassive, mat: Material, dx: number, dy: number, w: number, d: number, h: number) {
    const matrix = new Matrix4().makeTranslation(pcb.x + p.x, pcb.y + p.y, pcb.t + h / 2);
    matrix.multiply(new Matrix4().makeRotationZ(p.angle * Math.PI / 180));
    matrix.multiply(new Matrix4().makeTranslation(dx, dy, 0));
    matrix.scale(new Vector3(w, d, h));
    const batch = batches.get(mat) ?? [];
    batch.push(matrix);
    batches.set(mat, batch);
  }
  const tin = mats.finish("metal");
  for (const p of parts) {
    const body = p.kind === "capacitor" ? mats.finish("beige") : mats.finish("black");
    piece(p, body, 0, 0, p.w, p.d, p.h);
    if (p.kind === "array") {
      for (let i = 0; i < 4; i++) for (const side of [-1, 1]) {
        piece(p, tin, (i - 1.5) * p.w / 4, side * p.d * 0.45, p.w / 8, p.d * 0.16, p.h + 0.02);
      }
    } else {
      for (const side of [-1, 1]) piece(p, tin, side * p.w * 0.41, 0, p.w * 0.18, p.d + 0.02, p.h + 0.02);
    }
  }
  const group = new Group();
  for (const [material, batch] of batches) {
    const mesh = new InstancedMesh(new BoxGeometry(), material, batch.length);
    batch.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    group.add(mesh);
  }
  return group;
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
  const rings: number[] = (pcb.plated ?? []).flatMap(([x, y, drill, pad]) => [x, y, pad, drill]);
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
  // The solder fillets extend slightly beyond either end of the passive body.
  const pads: number[] = [];
  for (const p of shape.surfaceMount?.parts ?? []) {
    const a = p.angle * Math.PI / 180;
    for (const side of [-1, 1]) {
      const offset = side * p.w * 0.44;
      pads.push(p.x + offset * Math.cos(a), p.y + offset * Math.sin(a), p.w * 0.43, p.d * 1.2, p.angle);
    }
  }
  return { traces: [], pads, rings, silk, texts: shape.legends?.texts ?? [] };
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

function capTexture(kind: "grille" | "vent" | "glass"): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const g = canvas.getContext("2d");
  if (g) {
    const rim = g.createRadialGradient(64, 64, 47, 64, 64, 64);
    rim.addColorStop(0, "#88939d");
    rim.addColorStop(0.55, "#e1e5e6");
    rim.addColorStop(0.82, "#929da6");
    rim.addColorStop(1, "#56616e");
    g.fillStyle = rim;
    g.fillRect(0, 0, 128, 128);
    if (kind === "glass") {
      const coating = g.createRadialGradient(44, 37, 1, 65, 65, 58);
      coating.addColorStop(0, "#b3e3ec");
      coating.addColorStop(0.12, "#34596e");
      coating.addColorStop(0.47, "#0a1729");
      coating.addColorStop(0.82, "#24334c");
      coating.addColorStop(1, "#0a0c10");
      g.fillStyle = coating;
      g.beginPath();
      g.arc(64, 64, 61, 0, Math.PI * 2);
      g.fill();
    } else if (kind === "grille") {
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

// ---- features

type Ctx = {
  publishedSilk: boolean;
  mats: ShapeMaterials;
  real: boolean;
  pcb: Pcb | null;
  art: Pick<PcbArt, "traces" | "pads" | "rings" | "silk" | "texts"> | null;
  /** The part's screens: a box that holds one (a display's glass or frame) has nothing printed over it. */
  screens: Extract<Feature, { kind: "screen" }>[];
};

type Block = Extract<Feature, { kind: "box" }>;

/** Local x spans the connector mouth, local -y points out of the board, z is up. */
function socketFront(f: Block, pcb: Pcb, mats: ShapeMaterials): Group {
  const sides = [
    { gap: f.y - pcb.y, angle: 0, x: f.x + f.w / 2, y: f.y, width: f.w },
    { gap: pcb.x + pcb.w - f.x - f.w, angle: Math.PI / 2, x: f.x + f.w, y: f.y + f.d / 2, width: f.d },
    { gap: pcb.y + pcb.d - f.y - f.d, angle: Math.PI, x: f.x + f.w / 2, y: f.y + f.d, width: f.w },
    { gap: f.x - pcb.x, angle: -Math.PI / 2, x: f.x, y: f.y + f.d / 2, width: f.d },
  ];
  const side = sides.reduce((a, b) => a.gap < b.gap ? a : b);
  const face = new Group();
  face.rotation.z = side.angle;
  face.position.set(side.x, side.y, f.z);
  const dark = mats.plain("#11161b", 0.85);
  if (f.socket === "barrel") {
    const r = Math.min(side.width, f.h) * 0.36;
    const bore = new Mesh(new CylinderGeometry(r, r, 0.13, 32), dark);
    const contact = new Mesh(new CylinderGeometry(r * 0.23, r * 0.23, 0.19, 16), mats.finish("metal"));
    face.add(place(bore, 0, -0.015, f.h / 2), place(contact, 0, -0.04, f.h / 2));
    return face;
  }
  const usb3 = f.socket === "usb3" || f.socket === "usb3-stack";
  const stampedShell = usb3 || f.socket === "usb2-stack";
  if (stampedShell) {
    // Stamped spring fingers and the folded front lip of a USB-A shield.
    const shellDepth = side.width === f.w ? f.d : f.w;
    const slot = side.width * 0.12;
    for (const x of [-side.width * 0.24, side.width * 0.24]) {
      face.add(box(slot, shellDepth * 0.34, 0.06, dark, x - slot / 2, 1.4, f.h));
      face.add(box(slot * 0.65, shellDepth * 0.25, 0.09, mats.finish("metal"), x - slot * 0.325, 1.5, f.h + 0.02));
    }
    face.add(box(side.width * 0.96, 0.55, 0.13, mats.finish("metal"), -side.width * 0.48, 0.14, f.h));
  }
  if (f.socket === "rj45-led") {
    const depth = side.width === f.w ? f.d : f.w;
    const steel = mats.plain("#9da4a8", 0.38, 0.7);
    face.add(box(side.width * 0.98, 0.48, 0.12, steel, -side.width * 0.49, 0.35, f.h));
    for (const sign of [-1, 1]) {
      face.add(box(0.14, depth * 0.30, 0.28, steel, sign * side.width / 2 - 0.07, depth * 0.27, f.h * 0.58));
    }
    face.add(box(side.width * 0.26, 0.18, f.h * 0.1, dark, -side.width * 0.13, -0.11, f.h * 0.045));
  }
  const rows = f.socket === "stacked" || f.socket === "usb3-stack" || f.socket === "usb2-stack" ? 2 : 1;
  const width = side.width * 0.86;
  const step = f.h / rows;
  const h = step * 0.72;
  for (let i = 0; i < rows; i++) {
    const z = (i + 0.5) * step - h / 2;
    face.add(box(width, 0.14, h, dark, -width / 2, -0.07, z));
    if (f.socket === "ethernet" || f.socket === "rj45-led") {
      const contacts: [number, number, number][] = Array.from({ length: 8 }, (_, j) => [(j - 3.5) * width / 10, -0.1, z + h * 0.72]);
      face.add(instanced(new BoxGeometry(width * 0.032, 0.08, h * 0.3), mats.finish("gold"), contacts));
      if (f.socket === "rj45-led") {
        for (const [x, finish] of [[-0.38, "green"], [0.38, "yellow"]] as const) {
          face.add(box(width * 0.15, 0.23, h * 0.13, mats.finish(finish), width * (x - 0.075), -0.15, f.h * 0.87));
        }
      }
    } else if (stampedShell) {
      face.add(box(width * 0.9, 0.17, h * 0.32, usb3 ? mats.plain("#2276c3") : mats.plain("#3b3d42"), -width * 0.45, -0.14, z + h * 0.18));
    } else {
      face.add(box(width * 0.78, 0.14, h * 0.18, mats.plain("#56626a"), -width * 0.39, -0.11, z + h * 0.46));
    }
  }
  return face;
}

/** Slotted screw heads seated in the top of a terminal block, one per conductor. */
function terminalHeads(f: Block, count: number, mats: ShapeMaterials): Group {
  const wide = f.w >= f.d;
  const pitch = (wide ? f.w : f.d) / count;
  const r = Math.min(pitch, wide ? f.d : f.w) * 0.31;
  const at: [number, number, number][] = Array.from({ length: count }, (_, i) => [
    f.x + (wide ? (i + 0.5) * pitch : f.w / 2),
    f.y + (wide ? f.d / 2 : (i + 0.5) * pitch), f.z + f.h,
  ]);
  const disk = (radius: number, z: number) => new CylinderGeometry(radius, radius, 0.08, 20).rotateX(Math.PI / 2).translate(0, 0, z);
  const g = new Group();
  g.add(instanced(disk(r, 0.01), mats.plain("#22272c"), at));
  g.add(instanced(disk(r * 0.78, 0.06), mats.finish("metal"), at));
  g.add(instanced(new BoxGeometry(r * 1.24, r * 0.22, 0.05).rotateZ(0.55).translate(0, 0, 0.1), mats.plain("#41474a"), at));
  return g;
}

function feature(f: Feature, c: Ctx): Object3D | null {
  const { mats, real } = c;
  switch (f.kind) {
    case "plate": {
      const profile = new Shape(f.outline.map(([x, y]) => new Vector2(x, y)));
      for (const [x, y, diameter] of f.holes ?? []) {
        const hole = new Path();
        hole.absarc(x, y, diameter / 2, 0, 2 * Math.PI, true);
        profile.holes.push(hole);
      }
      const geometry = new ExtrudeGeometry(profile, { depth: f.h, bevelEnabled: false });
      return place(new Mesh(geometry, mats.finish(f.finish)), 0, 0, f.z);
    }
    case "pcb": {
      const pts = f.outline ?? [
        [0, 0],
        [f.w, 0],
        [f.w, f.d],
        [0, f.d],
      ];
      const shape = new Shape(pts.map(([x, y]) => new Vector2(x, y)));
      for (const [x, y, dia] of [...(f.holes ?? []), ...(f.plated ?? [])]) {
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
      const [lids, walls] = geo.groups;
      geo.clearGroups();
      geo.addGroup(lids.start, lids.count / 2, 0);
      geo.addGroup(lids.start + lids.count / 2, lids.count / 2, 1);
      geo.addGroup(walls.start, walls.count, 2);
      return place(new Mesh(geo, [mats.finish(f.finish), face, edge]), f.x, f.y, 0);
    }
    case "box": {
      const g = new Group();
      g.add(box(f.w, f.d, f.h, mats.finish(f.finish), f.x, f.y, f.z, real ? 0.35 : 0));
      if (real && f.socket && c.pcb) g.add(socketFront(f, c.pcb, mats));
      if (real && f.terminals) g.add(terminalHeads(f, f.terminals, mats));
      if (f.servoHorn) g.userData.servoHorn = true;
      const holdsScreen = c.screens.some((s) => s.x >= f.x - 0.01 && s.y >= f.y - 0.01 && s.x + s.w <= f.x + f.w + 0.01 && s.y + s.d <= f.y + f.d + 0.01);
      if (f.label && real && !f.socket && !f.terminals && !holdsScreen) g.add(label(f.label, f.x, f.y, f.z + f.h, f.w, f.d, f.finish === "white" || f.finish === "yellow" || f.finish === "beige" || f.finish === "metal" ? "#30343a" : "#e6e6e6"));
      return g;
    }
    case "cylinder": {
      const r = f.diameter / 2;
      const side = mats.finish(f.finish);
      let material: Material | Material[] = side;
      if (real && f.cap) {
        const glass = f.cap === "glass";
        const top = new MeshStandardMaterial({ map: capTexture(f.cap), metalness: glass ? 0.18 : 0.55, roughness: glass ? 0.12 : 0.4 });
        material = [side, top, side];
      }
      const mesh = new Mesh(new CylinderGeometry(r, r, f.h, 40), material);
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
    case "dome": {
      const geometry = new SphereGeometry(1, f.faceted ? 16 : 32, f.faceted ? 6 : 16, 0, Math.PI * 2, 0, Math.PI / 2);
      geometry.rotateX(Math.PI / 2).scale(f.diameter / 2, f.diameter / 2, f.h);
      const material = mats.finish(f.finish);
      if (f.faceted && real) {
        const facets = material.clone();
        facets.flatShading = true;
        return place(new Mesh(geometry, facets), f.x, f.y, f.z);
      }
      return place(new Mesh(geometry, material), f.x, f.y, f.z);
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
      const housing = f.housing ? mats.finish(f.housing) : mats.plain("#1b1c20", 0.45);
      const pin = mats.finish("gold");
      const at: [number, number][] = [];
      for (let r = 0; r < f.rows; r++) for (let i = 0; i < f.pins; i++) at.push(f.along === "x" ? [f.x + i * step, f.y + r * step] : [f.x + r * step, f.y + i * step]);
      // The plastic is one block per pin, a hair apart, as a real strip is scored to snap.
      const block = (h: number, z: number) => instanced(new BoxGeometry(step - 0.1, step - 0.1, h), housing, at.map(([x, y]) => [x, y, z + h / 2]));
      const pins = (len: number, z: number) => instanced(new BoxGeometry(0.64, 0.64, len), pin, at.map(([x, y]) => [x, y, z + len / 2]));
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
        if (real) {
          const fillet = new CylinderGeometry(0.47, step * 0.34, 0.48, 12).rotateX(Math.PI / 2);
          g.add(instanced(fillet, mats.finish("metal"), at.map(([x, y]) => [x, y, f.z + 0.24])));
        }
      } else {
        // Row along y exits at +x; a row along x exits at -y.
        const alongY = f.along === "y";
        const geo = new BoxGeometry(alongY ? 6 : 0.64, alongY ? 0.64 : 6, 0.64);
        const offset = 3 + step / 2;
        g.add(block(2.5, f.z), instanced(geo, pin, at.map(([x, y]) =>
          [x + (alongY ? offset : 0), y - (alongY ? 0 : offset), f.z + 1.25])));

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
      // A round colour screen's glass is a disc (R198); its picture is black outside the circle too.
      const face = f.pixels?.round ? new CircleGeometry(Math.min(f.w, f.d) / 2, 64) : new PlaneGeometry(f.w, f.d);
      const mesh = place(new Mesh(face, mat), f.x + f.w / 2, f.y + f.d / 2, f.z + 0.02);
      // A square face without pixels is an LED matrix's: its 64 LEDs show dark until the bench lights them (R177).
      // A face with `pixels` is a colour screen's glass, dark until the bench draws its picture (R198).
      // Drawn by the Picture view's own steps (src/picture/glass.ts), as the bench draws it lit (R215).
      const square = isMatrixFace(f);
      if (real && square && typeof document !== "undefined") {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 256;
        const g = canvas.getContext("2d");
        if (g) paintGlass(g, idleGlass(f));
        mat.color.set("#ffffff");
        const tex = new CanvasTexture(canvas);
        tex.colorSpace = SRGBColorSpace;
        mat.map = tex;
      }
      mesh.userData.screen = { square, pixels: f.pixels ?? null };
      return mesh;
    }
    case "led": {
      const colour = LED_RGB[f.colour];
      // Its own lens in either look, so the bench can light it (R215); the CAD look's is the drafting fill.
      const lens = real
        ? new MeshStandardMaterial({ color: colour, roughness: 0.25, emissive: new Color(colour), emissiveIntensity: 0, transparent: true, opacity: 0.92 })
        : mats.finish("white").clone();
      if (!real) {
        lens.emissive.set(colour);
        lens.emissiveIntensity = 0;
      }
      const s = f.size;
      const g = new Group();
      let lit: Mesh;
      if (f.round) {
        // A through-hole LED: a barrel with a domed top.
        lit = place(new Mesh(new CylinderGeometry(s / 2, s / 2, s * 0.7, 24), lens), f.x, f.y, f.z + s * 0.35);
        lit.rotation.x = Math.PI / 2;
        g.add(lit, place(new Mesh(new SphereGeometry(s / 2, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), lens), f.x, f.y, f.z + s * 0.7));
        g.children[1].rotation.x = Math.PI / 2;
      } else if (f.colour === "rgb" && s >= 4) {
        // The 5050 package has a square ceramic surround and a round optical window.
        const h = Math.min(0.7, s / 2);
        g.add(box(s, s, h * 0.8, mats.finish("white"), f.x - s / 2, f.y - s / 2, f.z, real ? 0.16 : 0));
        lit = new Mesh(new CylinderGeometry(s * 0.37, s * 0.37, h * 0.22, 24), lens);
        lit.rotation.x = Math.PI / 2;
        g.add(place(lit, f.x, f.y, f.z + h * 0.89));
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
      if (!real || c.publishedSilk) return null; // the maker's own silkscreen says it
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
  const screens = shape.features.filter((f): f is Extract<Feature, { kind: "screen" }> => f.kind === "screen");
  const ctx: Ctx = { publishedSilk: Boolean(art?.texts.length), mats, real, pcb, art: pcb ? (art ?? impliedArt(shape, pcb)) : null, screens };
  shape.features.forEach((f, i) => {
    const o = feature(f, ctx);
    if (!o) return;
    // Which feature it is, for what the bench moves and lights (R215).
    o.userData.feature = i;
    g.add(o);
  });
  const passives = shape.surfaceMount?.parts ?? (art && PASSIVES_BY_SOURCE[art.source]);
  if (pcb && passives) g.add(surfaceMountParts(passives, pcb, mats));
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
