// A part's shape (parts/shapes.ts) as three.js objects (R169): the bench's
// realistic drawing, and the CAD view's (light solids with their edges drawn).
// Pins and chip legs are instanced, so a 40-pin header is one draw call.
// Meshes carry what the bench animates in `userData`: an LED's pin and
// colour, a screen, a shaft.

import {
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  EdgesGeometry,
  ExtrudeGeometry,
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
  Vector2,
  type BufferGeometry,
  type Material,
} from "three";
import type { Feature, Finish, PartShape } from "../parts/shapes";

export type ShapeLook = "real" | "cad";

/** Each finish's colour on the bench (a look, not a figure). */
const FINISH: Record<Finish, { color: string; metalness?: number; roughness?: number; opacity?: number }> = {
  "pcb-teal": { color: "#1f7a8c", roughness: 0.7 },
  "pcb-blue": { color: "#1d4f91", roughness: 0.7 },
  "pcb-green": { color: "#2e7d32", roughness: 0.7 },
  "pcb-black": { color: "#1b1b1f", roughness: 0.7 },
  "pcb-red": { color: "#b3261e", roughness: 0.7 },
  "pcb-purple": { color: "#5b2a86", roughness: 0.7 },
  black: { color: "#1c1d21", roughness: 0.55 },
  white: { color: "#f2f2f0", roughness: 0.5 },
  grey: { color: "#8a8f96", roughness: 0.6 },
  metal: { color: "#c3c8ce", metalness: 0.75, roughness: 0.3 },
  gold: { color: "#d4a93a", metalness: 0.8, roughness: 0.3 },
  copper: { color: "#b87333", metalness: 0.7, roughness: 0.35 },
  yellow: { color: "#f2c230", roughness: 0.55 },
  orange: { color: "#e8873a", roughness: 0.55 },
  red: { color: "#c62828", roughness: 0.55 },
  blue: { color: "#1f5fbf", roughness: 0.55 },
  green: { color: "#2e9d4a", roughness: 0.55 },
  beige: { color: "#e3d6b5", roughness: 0.7 },
  clear: { color: "#e8f4ff", roughness: 0.1, opacity: 0.45 },
};
const LED_RGB = { red: "#ff4a4a", green: "#3ddc6b", yellow: "#ffd23f", blue: "#4aa3ff", white: "#ffffff", orange: "#ff9a3c", rgb: "#ffffff" } as const;

/** Materials, shared within one build: one per finish and look. */
export class ShapeMaterials {
  private cache = new Map<string, MeshStandardMaterial>();
  readonly edges: LineBasicMaterial;
  constructor(
    readonly look: ShapeLook,
    cad: { fill: string; line: string } = { fill: "#f4f6f8", line: "#2a3340" },
  ) {
    this.cad = cad;
    this.edges = new LineBasicMaterial({ color: new Color(cad.line) });
  }
  private cad: { fill: string; line: string };
  finish(f: Finish): MeshStandardMaterial {
    const key = `${this.look}:${f}`;
    let m = this.cache.get(key);
    if (!m) {
      const spec = FINISH[f];
      m =
        this.look === "cad"
          ? new MeshStandardMaterial({ color: new Color(this.cad.fill), roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
          : new MeshStandardMaterial({ color: new Color(spec.color), metalness: spec.metalness ?? 0, roughness: spec.roughness ?? 0.6, transparent: spec.opacity !== undefined, opacity: spec.opacity ?? 1 });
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
  return t;
}

function place(o: Object3D, x: number, y: number, z: number) {
  o.position.set(x, y, z);
  return o;
}

function box(w: number, d: number, h: number, m: Material, x: number, y: number, z: number): Mesh {
  // From its lower-left-bottom corner.
  return place(new Mesh(new BoxGeometry(w, d, h), m), x + w / 2, y + d / 2, z + h / 2) as Mesh;
}

/** Instanced small boxes at their centres: pins and legs. */
function instanced(geometry: BufferGeometry, m: Material, centres: [number, number, number][]): InstancedMesh {
  const mesh = new InstancedMesh(geometry, m, centres.length);
  const at = new Matrix4();
  centres.forEach(([x, y, z], i) => mesh.setMatrixAt(i, at.makeTranslation(x, y, z)));
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

const LEG = 0.3; // a leg's thickness, mm: a look

function chipLegs(f: Extract<Feature, { kind: "chip" }>, m: MeshStandardMaterial): Object3D | null {
  const { w, d, pins, package: pkg } = f;
  const centres: [number, number, number][] = [];
  const z = f.z + 0.25;
  if (pkg === "qfp") {
    const per = Math.max(1, Math.round(pins / 4));
    for (let i = 0; i < per; i++) {
      const t = (i + 0.5) / per;
      centres.push([t * w, -0.6, z], [t * w, d + 0.6, z], [-0.6, t * d, z], [w + 0.6, t * d, z]);
    }
    return instanced(new BoxGeometry(LEG, LEG, LEG), m, centres.map(([x, y, zz]) => [x, y, zz]));
  }
  if (pkg === "soic" || pkg === "dip") {
    const per = Math.max(1, Math.round(pins / 2));
    const out = pkg === "dip" ? 1.0 : 0.7;
    for (let i = 0; i < per; i++) {
      const t = (i + 0.5) / per;
      centres.push([t * w, -out, pkg === "dip" ? f.z - 1 : z], [t * w, d + out, pkg === "dip" ? f.z - 1 : z]);
    }
    const leg = pkg === "dip" ? new BoxGeometry(0.5, 0.3, 3) : new BoxGeometry(0.4, 1, LEG);
    return instanced(leg, m, centres);
  }
  if (pkg === "sot") {
    centres.push([w * 0.2, -0.5, z], [w * 0.8, -0.5, z], [w * 0.5, d + 0.5, z]);
    return instanced(new BoxGeometry(0.4, 0.8, LEG), m, centres);
  }
  return null; // qfn and modules: pads underneath
}

function feature(f: Feature, mats: ShapeMaterials, real: boolean): Object3D | null {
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
      const mesh = new Mesh(new ExtrudeGeometry(shape, { depth: f.t, bevelEnabled: false, curveSegments: 16 }), mats.finish(f.finish));
      return place(mesh, f.x, f.y, 0);
    }
    case "box": {
      const g = new Group();
      g.add(box(f.w, f.d, f.h, mats.finish(f.finish), f.x, f.y, f.z));
      if (f.label && real) g.add(label(f.label, f.x, f.y, f.z + f.h, f.w, f.d, f.finish === "white" || f.finish === "yellow" || f.finish === "beige" ? "#222" : "#eee"));
      return g;
    }
    case "cylinder": {
      const r = f.diameter / 2;
      const mesh = new Mesh(new CylinderGeometry(r, r, f.h, 28), mats.finish(f.finish));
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
      const body = mats.finish(f.package === "module" ? "metal" : "black");
      g.add(box(f.w, f.d, f.h, body, 0, 0, f.z));
      const legs = chipLegs(f, mats.finish("metal"));
      if (legs) g.add(legs);
      if (f.label && real) g.add(label(f.label, 0, 0, f.z + f.h, f.w, f.d, f.package === "module" ? "#333" : "#ddd"));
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
      const housing = mats.finish("black");
      const pin = mats.finish("gold");
      const len = f.pins * step;
      const rows = f.rows * step;
      const [hw, hd] = f.along === "x" ? [len, rows] : [rows, len];
      const x0 = f.x - step / 2;
      const y0 = f.y - step / 2;
      const centres: [number, number, number][] = [];
      for (let r = 0; r < f.rows; r++)
        for (let i = 0; i < f.pins; i++) centres.push(f.along === "x" ? [f.x + i * step, f.y + r * step, 0] : [f.x + r * step, f.y + i * step, 0]);
      if (f.style === "female") {
        g.add(box(hw, hd, 8.5, housing, x0, y0, f.z));
        g.add(instanced(new BoxGeometry(0.9, 0.9, 0.2), mats.finish("black"), centres.map(([x, y]) => [x, y, f.z + 8.55])));
      } else if (f.style === "male-up") {
        g.add(box(hw, hd, 2.5, housing, x0, y0, f.z));
        g.add(instanced(new BoxGeometry(0.64, 0.64, 6), pin, centres.map(([x, y]) => [x, y, f.z + 2.5 + 3 - 0.0])));
      } else if (f.style === "male-down") {
        // Soldered from below: the plastic under the board, the pins below it, 8.5 mm in all past the PCB's
        // bottom (the Nano's drawing), and their short ends just above the board's top.
        g.add(box(hw, hd, 2.5, housing, x0, y0, -2.5));
        g.add(instanced(new BoxGeometry(0.64, 0.64, 6), pin, centres.map(([x, y]) => [x, y, -2.5 - 3])));
        g.add(instanced(new BoxGeometry(0.64, 0.64, 1), pin, centres.map(([x, y]) => [x, y, f.z + 0.5])));
      } else {
        // Right angle: the pins point out past the board's edge along y.
        g.add(box(hw, hd, 2.5, housing, x0, y0, f.z));
        g.add(instanced(new BoxGeometry(0.64, 6, 0.64), pin, centres.map(([x, y]) => [x, y - 3.5, f.z + 1.25])));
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
      const mat = real ? new MeshStandardMaterial({ color: "#05070c", roughness: 0.2, emissive: new Color("#000000") }) : mats.finish("black");
      const mesh = place(new Mesh(new PlaneGeometry(f.w, f.d), mat), f.x + f.w / 2, f.y + f.d / 2, f.z + 0.02) as Mesh;
      mesh.userData.screen = true;
      return mesh;
    }
    case "led": {
      const colour = LED_RGB[f.colour];
      const mat = real ? new MeshStandardMaterial({ color: colour, roughness: 0.3, emissive: new Color(colour), emissiveIntensity: 0 }) : mats.finish("white");
      const s = f.size;
      const mesh = f.round
        ? (place(new Mesh(new CylinderGeometry(s / 2, s / 2, s, 20), mat), f.x, f.y, f.z + s / 2) as Mesh)
        : box(s, s * 0.6, Math.min(0.6, s / 2), mat, f.x - s / 2, f.y - s * 0.3, f.z);
      if (f.round) mesh.rotation.x = Math.PI / 2;
      mesh.userData.led = { pin: f.pin ?? "", colour, x: f.x, y: f.y };
      return mesh;
    }
    case "text": {
      if (!real) return null;
      return label(f.text, f.x - f.w / 2, f.y - f.w / 12, f.z, f.w, f.w / 6, FINISH[f.finish].color);
    }
  }
}

function label(text: string, x: number, y: number, z: number, w: number, d: number, color: string): Mesh {
  const h = Math.min(d, w / 5.3);
  const mesh = new Mesh(new PlaneGeometry(w * 0.92, h), new MeshStandardMaterial({ map: textTexture(text, color), transparent: true, depthWrite: false }));
  return place(mesh, x + w / 2, y + d / 2, z + 0.03) as Mesh;
}

/** The part's shape as one group in its own frame; in the CAD look, every solid's edges are drawn too. */
export function buildShape(shape: PartShape, mats: ShapeMaterials): Group {
  const g = new Group();
  const real = mats.look === "real";
  for (const f of shape.features) {
    const o = feature(f, mats, real);
    if (o) g.add(o);
  }
  if (!real) addEdges(g, mats.edges);
  return g;
}

/** Draw every solid's edges (the CAD look): creases sharper than 25°, as a drafting view shows them. */
export function addEdges(root: Object3D, line: LineBasicMaterial) {
  const solids: Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof Mesh && !(o instanceof InstancedMesh) && !(o.geometry instanceof PlaneGeometry)) solids.push(o);
  });
  for (const m of solids) {
    const edges = new LineSegments(new EdgesGeometry(m.geometry, 25), line);
    edges.userData.edges = true;
    m.add(edges);
  }
}
