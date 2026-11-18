// The bench's three.js side (R165): the desk, each part's shape from the
// layout, the live state the console sends (LEDs lit, horns turned, wheels
// spun, a screen's lines) and the case around a board. Millimetres, z up in
// the bench's frame; the root turns it to three.js's y-up. No React here:
// BenchView owns the lifecycle.

import {
  AmbientLight,
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  GridHelper,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  Path,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Shape,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
  type Object3D,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { BoardBody, LedColour } from "../parts/bodies";
import type { SimVisual } from "../sim/types";
import { boardLedLevel } from "./lit";
import type { CaseMeshes } from "./caseMesh";
import type { BenchItem } from "./layout";
import type { TriMesh } from "./stl";

/** `ink` draws the labels, with a halo of `desk` so they read on any part's colour. */
export type BenchColors = { background: string; desk: string; grid: string; ink: string };
/** A part's colour on the bench (its glow colour), and the label drawn on it. */
export type ItemStyle = { color: string; label: string };
/** Where the case sits: the board it holds, and that board's origin in the case's frame. */
export type CasePlacement = { partId: string; board: { x: number; y: number; z: number }; floor: number };

const LED_RGB: Record<LedColour, string> = { green: "#3ddc6b", yellow: "#ffd23f", orange: "#ff9a3c", red: "#ff4a4a", blue: "#4aa3ff", white: "#ffffff", rgb: "#ffffff" };
const METAL = "#b8bec6";
const DARK = "#2a2d33";
const LIFT = 26; // how far a lifted lid floats, mm

type Live = {
  leds: { mat: MeshStandardMaterial; pin: string; partId: string; id: string }[];
  partLeds: Map<string, MeshStandardMaterial>;
  horns: Map<string, Object3D>;
  wheels: Map<string, { obj: Object3D; speed: number; angle: number | null }>;
  caps: Map<string, Object3D>;
  pixels: Map<string, MeshStandardMaterial[]>;
  screens: Map<string, { tex: CanvasTexture; canvas: HTMLCanvasElement; last: string }>;
};

function freshLive(): Live {
  return { leds: [], partLeds: new Map(), horns: new Map(), wheels: new Map(), caps: new Map(), pixels: new Map(), screens: new Map() };
}

function labelTexture(text: string, ink: string, halo: string, w = 256, h = 64): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d");
  if (g) {
    g.fillStyle = ink;
    g.font = `600 ${Math.round(h * 0.42)}px system-ui, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    let s = text;
    while (s.length > 3 && g.measureText(s).width > w - 12) s = s.slice(0, -2);
    const shown = s === text ? s : `${s}…`;
    g.lineWidth = 7;
    g.lineJoin = "round";
    g.strokeStyle = halo;
    g.strokeText(shown, w / 2, h / 2);
    g.fillText(shown, w / 2, h / 2);
  }
  const tex = new CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
}

function triGeometry(m: TriMesh): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(m.positions instanceof Float32Array ? m.positions : Float32Array.from(m.positions), 3));
  g.setIndex(new BufferAttribute(m.indices instanceof Uint32Array ? m.indices : Uint32Array.from(m.indices), 1));
  g.computeVertexNormals();
  return g;
}

export class BenchStage {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(38, 1, 1, 6000);
  private controls: OrbitControls;
  private root = new Group();
  private parts = new Group();
  private caseGroup = new Group();
  private desk: Mesh;
  private grid: GridHelper | null = null;
  private colors: BenchColors = { background: "#eef1f4", desk: "#ffffff", grid: "#d3d9de", ink: "#1b2430" };
  private live = freshLive();
  private boardGroups = new Map<string, { group: Group; below: number }>();
  private pipeMats = new Map<string, MeshStandardMaterial>();
  private lidGroup: Group | null = null;
  private frame = 0;
  private running = false;
  private last = 0;

  constructor(private holder: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    holder.appendChild(this.renderer.domElement);
    this.renderer.domElement.setAttribute("aria-hidden", "true");
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = false;
    this.controls.minDistance = 30;
    this.controls.maxDistance = 1500;
    this.root.rotation.x = -Math.PI / 2;
    this.root.add(this.parts, this.caseGroup);
    this.scene.add(this.root);
    this.scene.add(new HemisphereLight(0xffffff, 0x8899aa, 1.5));
    this.scene.add(new AmbientLight(0xffffff, 0.35));
    const sun = new DirectionalLight(0xffffff, 1.6);
    sun.position.set(200, 400, 260);
    this.scene.add(sun);
    this.desk = new Mesh(new PlaneGeometry(1, 1), new MeshStandardMaterial({ color: this.colors.desk, roughness: 0.95 }));
    this.desk.position.z = -0.05;
    this.root.add(this.desk);
    this.resize();
  }

  resize() {
    const w = Math.max(1, this.holder.clientWidth);
    const h = Math.max(1, this.holder.clientHeight);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setColors(c: BenchColors) {
    this.colors = c;
    this.renderer.setClearColor(new Color(c.background));
    (this.desk.material as MeshStandardMaterial).color.set(c.desk);
    this.makeGrid();
  }

  private makeGrid() {
    if (this.grid) {
      this.root.remove(this.grid);
      this.grid.geometry.dispose();
      (this.grid.material as Material).dispose();
    }
    const size = Math.max(this.desk.scale.x, this.desk.scale.y);
    this.grid = new GridHelper(size, Math.max(4, Math.round(size / 10)), new Color(this.colors.grid), new Color(this.colors.grid));
    this.grid.rotation.x = Math.PI / 2;
    this.root.add(this.grid);
  }

  /** The parts, built anew (the design changed). */
  build(items: BenchItem[], style: (item: BenchItem) => ItemStyle) {
    this.clear(this.parts);
    this.live = freshLive();
    this.boardGroups.clear();
    for (const item of items) {
      const g = new Group();
      const s = style(item);
      if (item.body) this.addBoard(g, item, item.body, s);
      else this.addStandIn(g, item, s);
      this.parts.add(g);
    }
    const box = new Box3().setFromObject(this.parts);
    const span = box.isEmpty() ? 200 : Math.max(box.max.x - box.min.x, box.max.y - box.min.y) + 120;
    this.desk.scale.set(span, span, 1);
    this.makeGrid();
  }

  private mat(color: string, extra: Partial<{ roughness: number; metalness: number; emissive: string }> = {}) {
    return new MeshStandardMaterial({ color, roughness: extra.roughness ?? 0.6, metalness: extra.metalness ?? 0, emissive: extra.emissive ?? "#000000" });
  }

  private box(parent: Object3D, w: number, d: number, h: number, x: number, y: number, z: number, m: Material) {
    const mesh = new Mesh(new BoxGeometry(w, d, h), m);
    mesh.position.set(x + w / 2, y + d / 2, z + h / 2);
    parent.add(mesh);
    return mesh;
  }

  private label(parent: Object3D, text: string, w: number, d: number, z: number, x = 0, y = 0) {
    const tex = labelTexture(text, this.colors.ink, this.colors.desk);
    const plane = new Mesh(new PlaneGeometry(w, w / 4), new MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false }));
    plane.position.set(x + w / 2, y + d / 2, z + 0.05);
    parent.add(plane);
  }

  private addBoard(g: Group, item: BenchItem, b: BoardBody, s: ItemStyle) {
    const [ox, oy] = item.origin;
    const board = new Group();
    board.position.set(ox, oy, 0);
    g.add(board);
    this.boardGroups.set(item.part.id, { group: board, below: 0 });
    const T = b.thickness.mm;
    const pts = b.outline.points ?? [[0, 0], [b.outline.length, 0], [b.outline.length, b.outline.width], [0, b.outline.width]];
    const shape = new Shape(pts.map(([x, y]) => new Vector2(x, y)));
    for (const h of b.holes) {
      const p = new Path();
      p.absarc(h.x, h.y, h.d / 2, 0, Math.PI * 2, true);
      shape.holes.push(p);
    }
    const pcb = new Mesh(new ExtrudeGeometry(shape, { depth: T, bevelEnabled: false, curveSegments: 16 }), this.mat(b.pcb, { roughness: 0.75 }));
    board.add(pcb);
    for (const c of b.connectors) {
      const depth = Math.max(c.overhang + 6, 8); // how far back it reaches onto the board: a look
      const m = this.mat(c.kind === "dc-jack" ? DARK : METAL, { metalness: c.kind === "dc-jack" ? 0 : 0.7, roughness: 0.35 });
      if (c.edge === "left") this.box(board, depth, c.width, c.height, -c.overhang, c.at - c.width / 2, T, m);
      else if (c.edge === "right") this.box(board, depth, c.width, c.height, b.outline.length + c.overhang - depth, c.at - c.width / 2, T, m);
      else if (c.edge === "bottom") this.box(board, c.width, depth, c.height, c.at - c.width / 2, -c.overhang, T, m);
      else this.box(board, c.width, depth, c.height, c.at - c.width / 2, b.outline.width + c.overhang - depth, T, m);
    }
    for (const r of b.beyond) {
      const m = this.mat(DARK);
      if (r.edge === "right") this.box(board, r.mm + 2, r.to - r.from, 0.8, b.outline.length - 2, r.from, T, m);
      else if (r.edge === "left") this.box(board, r.mm + 2, r.to - r.from, 0.8, -r.mm, r.from, T, m);
    }
    for (const btn of b.buttons) {
      this.box(board, btn.size, btn.size, 1.2, btn.x - btn.size / 2, btn.y - btn.size / 2, T, this.mat(METAL, { metalness: 0.5 }));
      const cap = new Mesh(new CylinderGeometry(btn.size * 0.28, btn.size * 0.28, 0.8, 16), this.mat(DARK));
      cap.rotation.x = Math.PI / 2;
      cap.position.set(btn.x, btn.y, T + 1.6);
      board.add(cap);
    }
    for (const led of b.leds) {
      const m = this.mat(LED_RGB[led.colour], { roughness: 0.3 });
      m.emissive.set(LED_RGB[led.colour]);
      m.emissiveIntensity = 0;
      this.box(board, 1.6, 1.2, 0.6, led.x - 0.8, led.y - 0.6, T, m);
      this.live.leds.push({ mat: m, pin: led.pin, partId: item.part.id, id: led.id });
    }
    this.label(board, s.label, Math.min(36, b.outline.length * 0.55), b.outline.width * 0.4, T, b.outline.length * 0.22, b.outline.width * 0.05);
  }

  private addStandIn(g: Group, item: BenchItem, s: ItemStyle) {
    const [w, d, h] = item.size;
    const { x, y } = item;
    const id = item.part.id;
    const body = this.mat(s.color, { roughness: 0.55 });
    switch (item.look) {
      case "led": {
        this.box(g, w, d, 2, x, y, 0, this.mat(DARK));
        const dome = new Mesh(new SphereGeometry(2.5, 20, 14), this.mat(s.color, { roughness: 0.2 }));
        (dome.material as MeshStandardMaterial).emissive.set(s.color);
        (dome.material as MeshStandardMaterial).emissiveIntensity = 0;
        (dome.material as MeshStandardMaterial).transparent = true;
        (dome.material as MeshStandardMaterial).opacity = 0.85;
        dome.position.set(x + w / 2, y + d / 2, 6);
        dome.scale.set(1, 1, 1.4);
        g.add(dome);
        this.live.partLeds.set(id, dome.material as MeshStandardMaterial);
        return;
      }
      case "button": {
        this.box(g, w, d, h - 2, x, y, 0, this.mat(DARK));
        const cap = new Mesh(new CylinderGeometry(w * 0.3, w * 0.3, 2, 20), body);
        cap.rotation.x = Math.PI / 2;
        cap.position.set(x + w / 2, y + d / 2, h - 1);
        g.add(cap);
        this.live.caps.set(id, cap);
        return;
      }
      case "servo": {
        this.box(g, w, d, h, x, y, 0, body);
        const horn = new Group();
        horn.position.set(x + w * 0.3, y + d / 2, h + 0.8);
        this.box(horn, w * 0.55, 3, 1.4, -1.5, -1.5, 0, this.mat("#f4f4f4"));
        g.add(horn);
        this.live.horns.set(id, horn);
        break;
      }
      case "motor": {
        this.box(g, w, d, h * 0.6, x, y, 0, body);
        const wheel = new Group();
        wheel.position.set(x + w / 2, y - 3, h * 0.45);
        const tyre = new Mesh(new CylinderGeometry(h * 0.45, h * 0.45, 5, 28), this.mat(DARK));
        wheel.add(tyre);
        this.box(wheel, h * 0.8, 1, 1, -h * 0.4, -3.1, -0.5, this.mat("#f4f4f4"));
        g.add(wheel);
        this.live.wheels.set(id, { obj: wheel, speed: 0, angle: null });
        this.label(g, s.label, w * 0.9, d, h * 0.6, x + w * 0.05, y);
        return;
      }
      case "strip": {
        this.box(g, w, d, h - 1, x, y, 0, this.mat("#f0f0f0"));
        const mats: MeshStandardMaterial[] = [];
        for (let i = 0; i < 8; i++) {
          const m = this.mat("#222222");
          mats.push(m);
          this.box(g, 5, 5, 1.2, x + 3 + i * 7, y + d / 2 - 2.5, h - 1, m);
        }
        this.live.pixels.set(id, mats);
        return;
      }
      case "screen": {
        this.box(g, w, d, h, x, y, 0, this.mat("#123d6b"));
        const canvas = document.createElement("canvas");
        canvas.width = 256;
        canvas.height = 128;
        const tex = new CanvasTexture(canvas);
        const glass = new Mesh(new PlaneGeometry(w * 0.85, w * 0.45), new MeshStandardMaterial({ map: tex, emissive: "#ffffff", emissiveMap: tex, emissiveIntensity: 0.8 }));
        glass.position.set(x + w / 2, y + d * 0.55, h + 0.05);
        g.add(glass);
        this.live.screens.set(id, { tex, canvas, last: "\u0000" });
        this.drawScreen(id, []);
        return;
      }
      default:
        this.box(g, w, d, h, x, y, 0, body);
    }
    this.label(g, s.label, w * 0.9, d, h, x + w * 0.05, y);
  }

  private drawScreen(id: string, lines: string[]) {
    const sc = this.live.screens.get(id);
    if (!sc) return;
    const key = lines.join("\n");
    if (key === sc.last) return;
    sc.last = key;
    const g = sc.canvas.getContext("2d");
    if (!g) return;
    g.fillStyle = "#000";
    g.fillRect(0, 0, 256, 128);
    g.fillStyle = "#9ad8ff";
    g.font = "22px ui-monospace, Menlo, monospace";
    lines.slice(0, 4).forEach((l, i) => g.fillText(l.slice(0, 16), 8, 28 + i * 28));
    sc.tex.needsUpdate = true;
  }

  /** The console's state: each part's visual and the boards' pins. Null: nothing runs, all dark and still. */
  update(visuals: ReadonlyMap<string, SimVisual> | null) {
    let pipeLevel = 0;
    for (const led of this.live.leds) {
      const level = boardLedLevel(visuals?.get(led.partId), led.pin);
      led.mat.emissiveIntensity = level * 2.2;
      if (this.caseFor === led.partId && this.pipeMats.has(led.id)) pipeLevel = Math.max(pipeLevel, level);
    }
    for (const m of new Set(this.pipeMats.values())) m.emissiveIntensity = pipeLevel * 1.4;
    for (const [id, m] of this.live.partLeds) {
      const v = visuals?.get(id);
      const b = v?.kind === "led" ? v.brightness : 0;
      m.emissiveIntensity = b * 2.5;
      m.opacity = 0.75 + 0.25 * b;
    }
    for (const [id, horn] of this.live.horns) {
      const v = visuals?.get(id);
      const deg = v?.kind === "servo" ? v.angle - 90 : v?.kind === "busServo" ? v.angle - 180 : 0;
      horn.rotation.z = (deg * Math.PI) / 180;
    }
    for (const [id, w] of this.live.wheels) {
      const v = visuals?.get(id);
      if (v?.kind === "motor") {
        w.speed = v.speed;
        w.angle = null;
      } else if (v?.kind === "stepper") {
        w.speed = 0;
        w.angle = (v.angle * Math.PI) / 180;
      } else w.speed = 0;
    }
    for (const [id, cap] of this.live.caps) {
      const v = visuals?.get(id);
      cap.position.z = (v?.kind === "button" && v.pressed ? -1 : 0) + 5;
    }
    for (const [id, mats] of this.live.pixels) {
      const v = visuals?.get(id);
      mats.forEach((m, i) => {
        const c = v?.kind === "pixels" ? v.colours[i] : undefined;
        if (c && (c[0] || c[1] || c[2])) {
          m.color.setRGB(c[0] / 255, c[1] / 255, c[2] / 255);
          m.emissive.setRGB(c[0] / 255, c[1] / 255, c[2] / 255);
          m.emissiveIntensity = 1.5;
        } else {
          m.color.set("#222222");
          m.emissiveIntensity = 0;
        }
      });
    }
    for (const id of this.live.screens.keys()) {
      const v = visuals?.get(id);
      this.drawScreen(id, v?.kind === "oled" ? v.lines : []);
    }
  }

  private caseFor: string | null = null;

  /** The case around one board, or none. `lift` raises the lid off the base. */
  setCase(meshes: CaseMeshes | null, at: CasePlacement | null, lift: boolean) {
    this.clear(this.caseGroup);
    this.pipeMats.clear();
    this.lidGroup = null;
    this.caseFor = meshes && at ? at.partId : null;
    // Every board sits on the desk unless it is in the case.
    for (const [id, b] of this.boardGroups) b.group.position.z = id === this.caseFor && at ? at.floor + at.board.z : 0;
    if (!meshes || !at) return;
    const holder = this.boardGroups.get(at.partId);
    if (!holder) return;
    const place = new Group();
    place.position.set(holder.group.position.x - at.board.x, holder.group.position.y - at.board.y, at.floor);
    const shell = new MeshStandardMaterial({ color: "#e8873a", roughness: 0.7, transparent: true, opacity: 0.55, side: DoubleSide, depthWrite: false });
    const base = new Mesh(triGeometry(meshes.base), shell);
    base.renderOrder = 2;
    place.add(base);
    const lidG = new Group();
    const lid = new Mesh(triGeometry(meshes.lid), shell.clone());
    lid.renderOrder = 2;
    lidG.add(lid);
    if (meshes.pipes) {
      const pm = new MeshStandardMaterial({ color: "#f6fbff", roughness: 0.15, transparent: true, opacity: 0.8, emissive: "#ffffff", emissiveIntensity: 0 });
      lidG.add(new Mesh(triGeometry(meshes.pipes), pm));
      // One material for all pipes: lit by whichever of the board's LEDs is lit.
      for (const led of this.live.leds) if (led.partId === at.partId) this.pipeMats.set(led.id, pm);
    }
    lidG.position.z = lift ? LIFT : 0;
    place.add(lidG);
    this.lidGroup = lidG;
    this.caseGroup.add(place);
  }

  setLift(lift: boolean) {
    if (this.lidGroup) this.lidGroup.position.z = lift ? LIFT : 0;
  }

  resetView() {
    const box = new Box3().setFromObject(this.parts);
    const c = box.isEmpty() ? new Vector3() : box.getCenter(new Vector3());
    const size = box.isEmpty() ? 150 : Math.max(60, box.getSize(new Vector3()).length());
    // The parts' centre in three.js's frame (the root turns z-up to y-up).
    const target = new Vector3(c.x, c.z, -c.y);
    this.controls.target.copy(target);
    this.camera.position.set(target.x + size * 0.35, target.y + size * 0.75, target.z + size * 0.8);
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  setRunning(on: boolean) {
    if (on === this.running) return;
    this.running = on;
    if (!on) {
      cancelAnimationFrame(this.frame);
      return;
    }
    this.last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      // A motor at full speed turns its wheel about two turns a second: a look, not its rpm.
      for (const w of this.live.wheels.values()) {
        if (w.angle !== null) w.obj.rotation.y = w.angle;
        else w.obj.rotation.y += w.speed * dt * Math.PI * 4;
      }
      this.renderer.render(this.scene, this.camera);
      this.frame = requestAnimationFrame(loop);
    };
    this.frame = requestAnimationFrame(loop);
  }

  private clear(g: Group) {
    g.traverse((o) => {
      if (o instanceof Mesh) {
        o.geometry.dispose();
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          (m as MeshStandardMaterial).map?.dispose();
          m.dispose();
        }
      }
    });
    g.clear();
  }

  dispose() {
    this.setRunning(false);
    this.controls.dispose();
    this.clear(this.parts);
    this.clear(this.caseGroup);
    this.desk.geometry.dispose();
    (this.desk.material as Material).dispose();
    this.grid?.geometry.dispose();
    (this.grid?.material as Material | undefined)?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}

