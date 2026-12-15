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
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  GridHelper,
  Group,
  HemisphereLight,
  Matrix4,
  Quaternion,
  RepeatWrapping,
  InstancedMesh,
  NeutralToneMapping,
  NearestFilter,
  LineBasicMaterial,
  LineSegments,
  PCFSoftShadowMap,
  PMREMGenerator,
  Texture,
  Mesh,
  MeshStandardMaterial,
  OrthographicCamera,
  Path,
  PerspectiveCamera,
  Plane,
  Raycaster,
  Spherical,
  Sprite,
  SpriteMaterial,
  Float32BufferAttribute,
  PlaneGeometry,
  Scene,
  Shape,
  SphereGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
  type Object3D,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { BoardBody, LedColour } from "../parts/bodies";
import type { SimVisual } from "../sim/types";
import { screenRgba } from "../sim/screenPicture";
import { boardLedLevel, matrixDots } from "./lit";
import type { CaseMeshes } from "./caseMesh";
import type { BenchItem } from "./layout";
import type { PartShape } from "../parts/shapes";
import { PCB_ART } from "../parts/shapeData/pcbArt";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { addEdges, buildShape, drawMatrixFace, ShapeMaterials, type ShapeLook } from "./shapeMesh";
import type { TriMesh } from "./stl";
import { PLATE } from "./plates";
import { blocks, CABLE_PLUG, CABLE_R, endOnDesk, PLUG, WIRE_R, wirePath, type BenchWire, type Block, type End, type WireEnd, type WireLook } from "./wires";

/** `ink` draws the labels, with a halo of `desk` so they read on any part's colour. */
export type BenchViewName = "3d" | "front" | "top" | "side";
/** A part moved by hand (R173): its offset from where the layout put it, mm, and its quarter turns (0–3). */
export type BenchPlace = { x: number; y: number; turn: number };
/** The desk's top, in three.js's frame (y up). */
const DESK_PLANE = new Plane(new Vector3(0, 1, 0), 0);
/** The dimension lines' colour (the app's accent; a look). */
const DIM = "#5b3df5";

export type BenchColors = { background: string; desk: string; grid: string; ink: string };
/** A part's colour on the bench (its glow colour), the label drawn on it, and its plate's pad labels (R194). */
export type ItemStyle = { color: string; label: string; pads?: string[] };
/** The plate's look (R194): a light card with a dashed edge, dark print and gold pads, in either theme (a look). */
const PLATE_LOOK = { card: "#f3f1ea", ink: "#30343a", edge: "#8b8f96", pad: "#c9a227" } as const;
/** A jumper's plug: black plastic (a look). */
const PLUG_COLOR = "#1d1f24";
/** One bench wire as drawn: its tube, its own material (its live glow) and the moving pattern's texture. */
type WireDraw = { wire: BenchWire; mesh: Mesh; mat: MeshStandardMaterial; tex: CanvasTexture | null; length: number; look: WireLook | null; offset: number };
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
  wheels: Map<string, { obj: Object3D; speed: number; angle: number | null; axis: "x" | "y" | "z" }>;
  caps: Map<string, { obj: Object3D; z0: number }>;
  pixels: Map<string, MeshStandardMaterial[]>;
  screens: Map<string, { tex: CanvasTexture; canvas: HTMLCanvasElement; last: string; glass?: boolean }>;
};

function freshLive(): Live {
  return { leds: [], partLeds: new Map(), horns: new Map(), wheels: new Map(), caps: new Map(), pixels: new Map(), screens: new Map() };
}

function labelTexture(text: string, ink: string, halo: string, boxed = false, w = 256, h = 64): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d");
  if (g) {
    g.fillStyle = ink;
    g.font = `600 ${Math.round(h * 0.42)}px system-ui, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    if (boxed) {
      // A dimension's label: on a plate of the desk's colour, so lines and parts behind it don't show through.
      g.fillStyle = halo;
      g.fillRect(0, 0, w, h);
      g.fillStyle = ink;
      g.font = `700 ${Math.round(h * 0.6)}px system-ui, sans-serif`;
    }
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

/** Text cut to fit `width` pixels, with an ellipsis when cut. */
function fit(c: CanvasRenderingContext2D, text: string, width: number): string {
  if (c.measureText(text).width <= width) return text;
  let s = text;
  while (s.length > 1 && c.measureText(`${s}…`).width > width) s = s.slice(0, -1);
  return `${s}…`;
}

/** A moving pattern's strip (R194): a soft pulse over a faint glow, or sparse dots; white, the wire's emissive colour tints it. */
function patternTexture(kind: "pulse" | "dots"): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 2;
  const g = canvas.getContext("2d");
  if (g) {
    for (let i = 0; i < 64; i++) {
      const t = (i + 0.5) / 64 - 0.5;
      const v = kind === "pulse" ? 0.3 + 0.7 * Math.exp(-(t * t) / 0.012) : Math.exp(-(t * t) / 0.0012);
      const c = Math.round(255 * Math.min(1, v));
      g.fillStyle = `rgb(${c},${c},${c})`;
      g.fillRect(i, 0, 1, 2);
    }
  }
  const tex = new CanvasTexture(canvas);
  tex.wrapS = RepeatWrapping;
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
  /** The look (R169): the parts as they are, or the CAD view's light solids with their edges. */
  private room: Texture | null = null;
  private sun!: DirectionalLight;
  private hemi!: HemisphereLight;
  private ambient!: AmbientLight;
  private look: ShapeLook = "real";
  private mats = new ShapeMaterials("real");
  /** The views: the free 3D one, or a drafting view square to the desk. */
  private view: BenchViewName = "3d";
  private ortho = new OrthographicCamera(-100, 100, 100, -100, -20000, 20000);
  private orthoHalf = 100;
  private items: BenchItem[] = [];
  private dims = new Group();
  private selected: string | null = null;
  private caster = new Raycaster();
  private down: { x: number; y: number } | null = null;
  /** Each part's outer group: where it stands on the desk (its footprint's centre) and how it is turned. */
  private outers = new Map<string, Group>();
  private inners = new Map<string, Group>();
  /** Where the maker put each part: an offset from its laid-out place, mm, and quarter turns. */
  private places = new Map<string, BenchPlace>();
  private grab: { id: string; pointer: number; dx: number; dy: number; moved: boolean } | null = null;
  private hoverFrame = 0;
  private casePlace: Group | null = null;
  /** The jumper wires (R194): their group on the desk, each wire as drawn, the plugs, and whether they show. */
  private wireGroup = new Group();
  private wires: WireDraw[] = [];
  private plugs: InstancedMesh | null = null;
  private wiresShown = true;
  private wireFrame = 0;
  /** How far a board is raised off its laid-out height (into its case), by part. */
  private raise = new Map<string, number>();
  private patterns: { pulse: CanvasTexture; dots: CanvasTexture } | null = null;
  /** Told when a part was moved or turned by hand: its new place. */
  onPlace: ((partId: string, place: BenchPlace) => void) | null = null;
  /** Told when a part is picked (a click on it) or let go (a click on nothing). */
  onSelect: ((partId: string | null) => void) | null = null;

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
    this.root.add(this.parts, this.caseGroup, this.wireGroup);
    // Hands on the parts (R173): a press on a part and a drag moves it on the desk; a click picks it; a
    // double click zooms in on it. A drag that starts on the desk turns the view, as before.
    const el = this.renderer.domElement;
    // In the capture phase, so the orbit controls (which listen on the same element) can be told to sit this one out.
    el.addEventListener(
      "pointerdown",
      (e) => {
        this.down = { x: e.clientX, y: e.clientY };
        const id = this.partAt(e.clientX, e.clientY);
        const outer = id ? this.outers.get(id) : null;
        const at = outer ? this.onDesk(e.clientX, e.clientY) : null;
        if (!id || !outer || !at) return;
        this.controls.enabled = false;
        this.grab = { id, pointer: e.pointerId, dx: outer.position.x - at.x, dy: outer.position.y - at.y, moved: false };
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          /* a pointer that is already gone */
        }
      },
      { capture: true },
    );
    el.addEventListener("pointermove", (e) => {
      const g = this.grab;
      if (!g) {
        // Not holding anything: the cursor says whether a part is under it (once a frame at most).
        if (e.pointerType !== "touch" && !this.hoverFrame) {
          const { clientX, clientY } = e;
          this.hoverFrame = requestAnimationFrame(() => {
            this.hoverFrame = 0;
            el.style.cursor = this.partAt(clientX, clientY) ? "grab" : "";
          });
        }
        return;
      }
      if (g.pointer !== e.pointerId) return;
      if (!g.moved && this.down && Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) < 5) return;
      const at = this.onDesk(e.clientX, e.clientY);
      const outer = this.outers.get(g.id);
      if (!at || !outer) return;
      g.moved = true;
      el.style.cursor = "grabbing";
      outer.position.x = at.x + g.dx;
      outer.position.y = at.y + g.dy;
      // Its wires follow, once a frame at most.
      if (!this.wireFrame) {
        const id = g.id;
        this.wireFrame = requestAnimationFrame(() => {
          this.wireFrame = 0;
          this.layWires(id);
        });
      }
    });
    const release = (e: PointerEvent) => {
      const d = this.down;
      const g = this.grab;
      this.down = null;
      this.grab = null;
      this.controls.enabled = true;
      el.style.cursor = "";
      if (g?.moved) {
        this.place(g.id);
        if (this.selected !== g.id) this.select(g.id);
        return;
      }
      if (e.type === "pointerup" && d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) this.select(g?.id ?? this.partAt(e.clientX, e.clientY));
    };
    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);
    el.addEventListener("dblclick", (e) => {
      const id = this.partAt(e.clientX, e.clientY);
      if (id) this.focus(id);
    });
    this.scene.add(this.root);
    // The realistic look (R170): a soft room to reflect in metal and gloss, a sun that casts shadows on
    // the desk, and filmic tone mapping. The CAD look turns the shadows and the room off.
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    const pmrem = new PMREMGenerator(this.renderer);
    this.room = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
    pmrem.dispose();
    this.scene.environment = this.room;
    this.scene.environmentIntensity = 0.55;
    this.hemi = new HemisphereLight(0xffffff, 0x8899aa, 0.35);
    this.scene.add(this.hemi);
    this.ambient = new AmbientLight(0xffffff, 0.15);
    this.scene.add(this.ambient);
    const sun = new DirectionalLight(0xffffff, 2.4);
    sun.position.set(200, 400, 260);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.25;
    this.sun = sun;
    this.scene.add(sun, sun.target);
    this.desk = new Mesh(new PlaneGeometry(1, 1), new MeshStandardMaterial({ color: this.colors.desk, roughness: 0.95 }));
    this.desk.position.z = -0.05;
    this.desk.receiveShadow = true;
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
    this.fitOrtho();
  }

  private fitOrtho() {
    const aspect = Math.max(1, this.holder.clientWidth) / Math.max(1, this.holder.clientHeight);
    const h = this.orthoHalf;
    this.ortho.left = -h * aspect;
    this.ortho.right = h * aspect;
    this.ortho.top = h;
    this.ortho.bottom = -h;
    this.ortho.updateProjectionMatrix();
  }

  private get active() {
    return this.view === "3d" ? this.camera : this.ortho;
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
  build(items: BenchItem[], style: (item: BenchItem) => ItemStyle, plateHeading = "") {
    this.dims.removeFromParent();
    this.clear(this.dims);
    this.casePlace = null;
    this.outers.clear();
    this.inners.clear();
    this.clear(this.parts);
    this.live = freshLive();
    this.boardGroups.clear();
    this.items = items;
    this.mats.dispose();
    this.mats = new ShapeMaterials(this.look, { fill: this.colors.desk, line: this.colors.ink });
    for (const item of items) {
      // The part is drawn in the desk's frame inside `inner`; `outer` stands at its footprint's centre,
      // so a hand's offset and quarter turns move and turn it about that centre.
      const inner = new Group();
      const s = style(item);
      if (item.shape) this.addShaped(inner, item, item.shape);
      else if (item.body) this.addBoard(inner, item, item.body, s);
      else this.addStandIn(inner, item, s);
      if (this.look === "cad" && !item.shape) this.cadify(inner);
      if (item.plate) this.addPlate(inner, item, s.pads ?? [], plateHeading);
      const cx = item.x + item.size[0] / 2;
      const cy = item.y + item.size[1] / 2;
      inner.position.set(-cx, -cy, 0);
      const outer = new Group();
      outer.add(inner);
      const at = this.places.get(item.part.id);
      outer.position.set(cx + (at?.x ?? 0), cy + (at?.y ?? 0), 0);
      outer.rotation.z = ((at?.turn ?? 0) * Math.PI) / 2;
      outer.userData.partId = item.part.id;
      this.outers.set(item.part.id, outer);
      this.inners.set(item.part.id, inner);
      this.parts.add(outer);
    }
    if (this.look === "cad") {
      // A drafting view lights nothing: what moves still moves.
      this.live.leds = [];
      this.live.partLeds.clear();
      this.live.pixels.clear();
      this.live.screens.clear();
    }
    if (this.selected && !items.some((i) => i.part.id === this.selected)) this.selected = null;
    this.drawDims();
    // Light for the look: shadows and the room's reflections when realistic, flat and even for CAD.
    const real = this.look === "real";
    this.parts.traverse((o) => {
      if (o instanceof Mesh) {
        o.castShadow = real;
        o.receiveShadow = real;
      }
    });
    this.sun.castShadow = real;
    this.sun.intensity = real ? 2.4 : 1.2;
    this.hemi.intensity = real ? 0.35 : 1.4;
    this.ambient.intensity = real ? 0.15 : 0.5;
    this.scene.environmentIntensity = real ? 0.55 : 0;
    this.renderer.toneMapping = real ? NeutralToneMapping : 0;
    (this.desk.material as Material).needsUpdate = true;
    this.fitDesk();
  }

  /** The desk, its grid and the sun's shadow sized and placed for where the parts are now. */
  private fitDesk() {
    this.root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(this.parts);
    const span = box.isEmpty() ? 200 : Math.max(box.max.x - box.min.x, box.max.z - box.min.z) + 120;
    // Under the parts, wherever they were moved to (the root's y is the world's −z).
    const mid0 = box.isEmpty() ? new Vector3() : box.getCenter(new Vector3());
    this.desk.scale.set(span, span, 1);
    this.desk.position.set(mid0.x, -mid0.z, -0.05);
    this.makeGrid();
    this.grid?.position.set(mid0.x, -mid0.z, 0);
    // The sun's shadow covers the parts, wherever they lie (three.js's frame: the root turns z-up to y-up).
    this.root.updateMatrixWorld(true);
    const lit = new Box3().setFromObject(this.parts);
    const mid = lit.isEmpty() ? new Vector3() : lit.getCenter(new Vector3());
    const reach = lit.isEmpty() ? 150 : lit.getSize(new Vector3()).length() * 0.6 + 20;
    this.sun.target.position.copy(mid);
    // From the upper left, in front: shadows fall to the right of each part, where the opening view sees them.
    this.sun.position.set(mid.x - reach * 1.0, mid.y + reach * 1.5, mid.z + reach * 0.55);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -reach;
    cam.right = cam.top = reach;
    cam.near = 1;
    cam.far = reach * 5;
    cam.updateProjectionMatrix();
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

  /**
   * A part's plate (R194): a card on the desk in front of it, with a dashed
   * edge and its heading, one gold pad for each wired pin its shape doesn't
   * place, and that pin's printed label beside it. Not on the part.
   */
  private addPlate(g: Group, item: BenchItem, labels: string[], heading: string) {
    const p = item.plate;
    if (!p) return;
    const plate = new Group();
    plate.userData.plate = true;
    plate.position.set(p.x, p.y, 0);
    plate.visible = this.wiresShown;
    const cad = this.look === "cad";
    this.box(plate, p.w, p.d, PLATE.t, 0, 0, 0, cad ? this.mats.finish("white") : this.mat(PLATE_LOOK.card, { roughness: 0.85 }));
    if (cad) addEdges(plate, this.mats.edges);
    const px = Math.min(16, 2048 / Math.max(p.w, p.d));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(p.w * px);
    canvas.height = Math.round(p.d * px);
    const c = canvas.getContext("2d");
    if (c) {
      // The canvas's y runs down from the plate's back edge (its +y).
      const X = (mm: number) => mm * px, Y = (mm: number) => (p.d - mm) * px;
      c.fillStyle = cad ? this.colors.desk : PLATE_LOOK.card;
      c.fillRect(0, 0, canvas.width, canvas.height);
      c.strokeStyle = cad ? this.colors.ink : PLATE_LOOK.edge;
      c.lineWidth = 0.35 * px;
      c.setLineDash([1.2 * px, 0.8 * px]);
      c.strokeRect(0.6 * px, 0.6 * px, canvas.width - 1.2 * px, canvas.height - 1.2 * px);
      c.setLineDash([]);
      const ink = cad ? this.colors.ink : PLATE_LOOK.ink;
      c.fillStyle = ink;
      c.textBaseline = "middle";
      c.font = `600 ${Math.round(2.2 * px)}px system-ui, sans-serif`;
      c.fillText(fit(c, heading, (p.w - 2 * PLATE.inset) * px), X(PLATE.inset), Y(p.d - PLATE.inset - PLATE.head / 2));
      c.font = `500 ${Math.round(2.3 * px)}px system-ui, sans-serif`;
      p.pads.forEach((pad, i) => {
        c.fillStyle = PLATE_LOOK.pad;
        c.fillRect(X(pad.x - PLATE.pad / 2), Y(pad.y + PLATE.pad / 2), PLATE.pad * px, PLATE.pad * px);
        c.fillStyle = ink;
        c.fillText(fit(c, labels[i] ?? pad.id, (PLATE.col - PLATE.pad * 1.5 - 1.2) * px), X(pad.x + PLATE.pad * 0.5 + 1), Y(pad.y));
      });
    }
    const tex = new CanvasTexture(canvas);
    tex.anisotropy = 4;
    const face = new Mesh(new PlaneGeometry(p.w, p.d), new MeshStandardMaterial({ map: tex, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    face.position.set(p.w / 2, p.d / 2, PLATE.t + 0.01);
    face.receiveShadow = true;
    plate.add(face);
    g.add(plate);
  }

  /** A part with a shape (R169): its features at their real sizes, and what the console moves or lights on it. */
  private addShaped(g: Group, item: BenchItem, shape: PartShape) {
    const id = item.part.id;
    const group = buildShape(shape, this.mats, PCB_ART[item.part.type] ?? null);
    group.position.set(item.origin[0], item.origin[1], item.lift);
    g.add(group);
    if (item.body) this.boardGroups.set(id, { group, below: item.lift });
    const cylinders: Mesh[] = [];
    const hornPieces: Object3D[] = [];
    const pixels: MeshStandardMaterial[] = [];
    group.traverse((o) => {
      if (o.userData.servoHorn) hornPieces.push(o);
      if (!(o instanceof Mesh)) return;
      const led = o.userData.led as { pin: string; x: number; y: number } | undefined;
      if (led && item.look === "led") this.live.partLeds.set(id, o.material as MeshStandardMaterial);
      else if (led && item.look === "strip") pixels.push(o.material as MeshStandardMaterial);
      else if (led) {
        // A board's LED is the body's at the same place, so the case's light pipe knows it.
        const known = item.body?.leds.find((l) => Math.hypot(l.x - led.x, l.y - led.y) < 1.5);
        this.live.leds.push({ mat: o.material as MeshStandardMaterial, pin: known?.pin ?? led.pin, partId: id, id: known?.id ?? `${led.x},${led.y}` });
      }
      if (o.userData.screen && this.look === "real") {
        const canvas = document.createElement("canvas");
        const glass = o.userData.screen.pixels as { w: number; h: number } | null;
        canvas.width = glass ? glass.w : 256;
        // A square face (the LED matrix's) gets a square picture, so its LEDs are round; a colour screen's is its own pixels.
        canvas.height = glass ? glass.h : o.userData.screen.square ? 256 : 128;
        const tex = new CanvasTexture(canvas);
        const m = o.material as MeshStandardMaterial;
        m.map?.dispose(); // the shape's own still face, which this live one replaces
        m.map = tex;
        m.emissiveMap = tex;
        m.emissive.set("#ffffff");
        m.emissiveIntensity = 0.9;
        if (glass) {
          tex.magFilter = NearestFilter;
          this.live.screens.set(id, { tex, canvas, last: "\u0000", glass: true });
          this.drawGlass(id, undefined);
        } else {
          this.live.screens.set(id, { tex, canvas, last: "\u0000" });
          this.drawScreen(id, []);
        }
      }
      if (o.userData.cylinder) cylinders.push(o);
    });
    if (pixels.length) this.live.pixels.set(id, pixels);
    const top = (m: Mesh) => m.position.z + (m.userData.cylinder.axis === "z" ? (m.geometry as CylinderGeometry).parameters.height / 2 : 0);
    const upright = cylinders.filter((c) => c.userData.cylinder.axis === "z");
    if (item.look === "servo" && upright.length) {
      // The output shaft is the highest standing cylinder: the horn turns on it (its size a look).
      const shaft = upright.reduce((a, b) => (top(b) > top(a) ? b : a));
      const horn = new Group();
      horn.position.set(shaft.position.x, shaft.position.y, top(shaft));
      group.add(horn);
      if (hornPieces.length) {
        for (const piece of hornPieces) horn.attach(piece);
      } else {
        this.box(horn, Math.max(12, item.size[0] * 0.55), 4, 1.5, -4, -2, 0, this.look === "cad" ? this.mats.finish("white") : this.mat("#f4f4f4"));
        if (this.look === "cad") addEdges(horn, this.mats.edges);
      }
      this.live.horns.set(id, horn);
    } else if (item.look === "motor") {
      // The shaft is the thinnest lying cylinder: a flat on it shows it turn.
      const lying = cylinders.filter((c) => c.userData.cylinder.axis !== "z");
      if (lying.length) {
        const shaft = lying.reduce((a, b) => (b.userData.cylinder.diameter < a.userData.cylinder.diameter ? b : a));
        const axis = shaft.userData.cylinder.axis as "x" | "y";
        const turn = new Group();
        // At the shaft's far end, where it shows out of the gearbox.
        turn.position.copy(shaft.position);
        const half = (shaft.geometry as CylinderGeometry).parameters.height / 2 + 0.6;
        const outerEdge = axis === "x" ? item.x - group.position.x : item.y - group.position.y;
        const footprint = axis === "x" ? item.size[0] : item.size[1];
        turn.position[axis] += (shaft.position[axis] < outerEdge + footprint / 2 ? -1 : 1) * half;
        const r = shaft.userData.cylinder.diameter / 2;
        const flagMat = this.look === "cad" ? this.mats.finish("white") : this.mat("#d33");
        const flag = axis === "x" ? this.box(turn, 1, r * 3, 1.2, -0.5, -r * 1.5, -0.6, flagMat) : this.box(turn, r * 3, 1, 1.2, -r * 1.5, -0.5, -0.6, flagMat);
        flag.userData.flag = true;
        if (this.look === "cad") addEdges(turn, this.mats.edges);
        group.add(turn);
        this.live.wheels.set(id, { obj: turn, speed: 0, angle: null, axis });
      }
    } else if (item.look === "button" && upright.length) {
      const plunger = upright.reduce((a, b) => (top(b) > top(a) ? b : a));
      this.live.caps.set(id, { obj: plunger, z0: plunger.position.z });
    }
  }

  /** A stand-in in the CAD look: light solids and their edges, no labels. */
  private cadify(g: Group) {
    const fill = this.mats.finish("white");
    g.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      if (o.geometry instanceof PlaneGeometry) o.visible = false;
      else o.material = fill;
    });
    addEdges(g, this.mats.edges);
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
      if (c.under) continue; // under the board: not drawn, as every underside part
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
        this.live.caps.set(id, { obj: cap, z0: cap.position.z });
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
        this.live.wheels.set(id, { obj: wheel, speed: 0, angle: null, axis: "y" });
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
        // The glass keeps its own proportions (a 128x32 is 4:1, not 2:1), R197; a 2:1 glass is the 256 x 128 it always was.
        canvas.height = Math.max(32, Math.round((256 * d) / w));
        const tex = new CanvasTexture(canvas);
        const glass = new Mesh(new PlaneGeometry(w * 0.85, Math.min(d * 0.9, (w * 0.85 * canvas.height) / 256)), new MeshStandardMaterial({ map: tex, emissive: "#ffffff", emissiveMap: tex, emissiveIntensity: 0.8 }));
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

  /** An LED matrix's face: its 64 LEDs, a lit one red and a dark one a faint dot, as the diagram draws them (R177). */
  private drawMatrix(id: string, dots: boolean[]) {
    const sc = this.live.screens.get(id);
    if (!sc) return;
    const key = `m${dots.map((d) => (d ? 1 : 0)).join("")}`;
    if (key === sc.last) return;
    sc.last = key;
    drawMatrixFace(sc.canvas, dots);
    sc.tex.needsUpdate = true;
  }

  /** A colour screen's glass (R198): its picture at the glass's own pixels, drawn again only when the screen's memory or light changes. */
  private drawGlass(id: string, v: SimVisual | undefined) {
    const sc = this.live.screens.get(id);
    if (!sc) return;
    const shown = v?.kind === "screen" ? v : null;
    const key = shown ? `p${shown.version}:${shown.light}:${shown.width}x${shown.height}` : "dark";
    if (key === sc.last) return;
    sc.last = key;
    const g = sc.canvas.getContext("2d");
    if (!g) return;
    const { width: w, height: h } = sc.canvas;
    if (!shown) {
      g.fillStyle = "#000";
      g.fillRect(0, 0, w, h);
    } else {
      // The ST7735R module's glass lies 160 across a memory 128 wide: a quarter turn.
      const turned = (w > h) !== (shown.width > shown.height);
      g.putImageData(new ImageData(screenRgba(shown, w, h, turned) as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
    }
    sc.tex.needsUpdate = true;
  }

  private drawScreen(id: string, lines: string[], columns = 16, rows = 4) {
    const sc = this.live.screens.get(id);
    if (!sc) return;
    // A matrix's face with nothing running: its 64 LEDs, all dark.
    if (sc.canvas.height === sc.canvas.width) return this.drawMatrix(id, matrixDots(undefined));
    const key = `${columns}x${rows}\n${lines.join("\n")}`;
    if (key === sc.last) return;
    sc.last = key;
    const g = sc.canvas.getContext("2d");
    if (!g) return;
    g.fillStyle = "#000";
    g.fillRect(0, 0, sc.canvas.width, sc.canvas.height);
    g.fillStyle = "#9ad8ff";
    // 16 characters across the glass at 22 px; a narrower screen's fewer characters are larger (R197).
    const k = 16 / columns;
    g.font = `${22 * k}px ui-monospace, Menlo, monospace`;
    lines.slice(0, rows).forEach((l, i) => g.fillText(l.slice(0, columns), 8, 28 * k + i * 28 * k));
    sc.tex.needsUpdate = true;
  }

  /** The console's state: each part's visual and the boards' pins. Null: nothing runs, all dark and still. */
  update(visuals: ReadonlyMap<string, SimVisual> | null) {
    let pipeLevel = 0;
    for (const led of this.live.leds) {
      const v = visuals?.get(led.partId);
      // A module's power LED is lit while the module is simulated; a board's LEDs follow its pins.
      const level = v && v.kind !== "board" ? (led.pin === "power" ? 1 : 0) : boardLedLevel(v, led.pin);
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
      cap.obj.position.z = cap.z0 - (v?.kind === "button" && v.pressed ? 0.8 : 0);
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
    for (const [id, sc] of this.live.screens) {
      const v = visuals?.get(id);
      if (sc.glass) this.drawGlass(id, v);
      else if (v?.kind === "matrix") this.drawMatrix(id, matrixDots(v));
      // An HDMI display (R201) shows the lines the code sent; its test picture is the diagram's badge only.
      else this.drawScreen(id, v?.kind === "oled" || v?.kind === "hdmi" ? v.lines : [], v?.kind === "oled" ? v.columns : undefined, v?.kind === "oled" ? v.rows : undefined);
    }
  }

  private caseFor: string | null = null;

  /** The case around one board, or none. `lift` raises the lid off the base. */
  setCase(meshes: CaseMeshes | null, at: CasePlacement | null, lift: boolean) {
    if (this.casePlace) {
      this.clearObject(this.casePlace);
      this.casePlace.removeFromParent();
      this.casePlace = null;
    }
    this.pipeMats.clear();
    this.lidGroup = null;
    this.caseFor = meshes && at ? at.partId : null;
    // Every board sits on the desk unless it is in the case.
    this.raise.clear();
    for (const [id, b] of this.boardGroups) {
      b.group.position.z = id === this.caseFor && at ? at.floor + at.board.z : b.below;
      if (b.group.position.z !== b.below) this.raise.set(id, b.group.position.z - b.below);
    }
    this.layWires();
    if (!meshes || !at) return;
    const holder = this.boardGroups.get(at.partId);
    if (!holder) return;
    const place = new Group();
    place.position.set(holder.group.position.x - at.board.x, holder.group.position.y - at.board.y, at.floor);
    const shell = new MeshStandardMaterial({ color: "#e8873a", roughness: 0.7, transparent: true, opacity: 0.55, side: DoubleSide, depthWrite: false });
    const base = new Mesh(triGeometry(meshes.base), shell);
    base.renderOrder = 2;
    base.userData.caseShell = true;
    place.add(base);
    const lidG = new Group();
    const lid = new Mesh(triGeometry(meshes.lid), shell.clone());
    lid.renderOrder = 2;
    lid.userData.caseShell = true;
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
    // In the board's own frame, so the case moves and turns with it.
    holder.group.parent?.add(place);
    this.casePlace = place;
  }

  setLift(lift: boolean) {
    if (this.lidGroup) this.lidGroup.position.z = lift ? LIFT : 0;
  }

  resetView() {
    this.root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(this.parts);
    const c = box.isEmpty() ? new Vector3() : box.getCenter(new Vector3());
    const extent = box.isEmpty() ? new Vector3(150, 150, 150) : box.getSize(new Vector3());
    const size = Math.max(60, extent.length());
    // The box is in three.js's frame already (the root turns z-up to y-up).
    const target = c.clone();
    this.controls.target.copy(target);
    if (this.view === "3d") {
      this.controls.object = this.camera;
      this.controls.enableRotate = true;
      this.camera.position.set(target.x + size * 0.35, target.y + size * 0.75, target.z + size * 0.8);
      this.camera.updateProjectionMatrix();
    } else {
      // Square to the desk: the front from in front (the bench's −y), the top from above, the side from the right.
      this.controls.object = this.ortho;
      this.controls.enableRotate = false;
      const far = size * 4;
      const [w, h] = this.view === "front" ? [extent.x, extent.y] : this.view === "top" ? [extent.x, extent.z] : [extent.z, extent.y];
      const aspect = Math.max(1, this.holder.clientWidth) / Math.max(1, this.holder.clientHeight);
      this.orthoHalf = Math.max(h / 2, w / 2 / aspect) * 1.25 + 8;
      this.ortho.zoom = 1;
      if (this.view === "front") {
        this.ortho.up.set(0, 1, 0);
        this.ortho.position.set(target.x, target.y, target.z + far);
      } else if (this.view === "top") {
        this.ortho.up.set(0, 0, -1);
        this.ortho.position.set(target.x, target.y + far, target.z);
      } else {
        this.ortho.up.set(0, 1, 0);
        this.ortho.position.set(target.x + far, target.y, target.z);
      }
      this.ortho.lookAt(target);
      this.fitOrtho();
    }
    this.controls.update();
  }

  /** The look: the parts as they are, or the CAD view's. The caller builds the parts again. */
  setLook(look: ShapeLook) {
    this.look = look;
  }

  setView(view: BenchViewName) {
    this.view = view;
    this.resetView();
  }

  private aim(clientX: number, clientY: number) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.caster.setFromCamera(new Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), this.active);
  }

  /** The part under the pointer, or none. */
  private partAt(clientX: number, clientY: number): string | null {
    this.aim(clientX, clientY);
    const hit = this.caster.intersectObjects(this.parts.children, true).find((h) => h.object instanceof Mesh && h.object.visible && !h.object.userData.caseShell);
    let o: Object3D | null = hit?.object ?? null;
    while (o && o.userData.partId === undefined) o = o.parent;
    return (o?.userData.partId as string | undefined) ?? null;
  }

  /** Where the pointer is on the desk's plane, in the desk's frame (mm). */
  private onDesk(clientX: number, clientY: number): { x: number; y: number } | null {
    this.aim(clientX, clientY);
    const p = this.caster.ray.intersectPlane(DESK_PLANE, new Vector3());
    if (!p) return null;
    this.root.worldToLocal(p);
    return { x: p.x, y: p.y };
  }

  /** Where every part was put by hand; the caller builds the parts again. */
  setPlaces(places: ReadonlyMap<string, BenchPlace>) {
    this.places = new Map(places);
  }

  /** Note a part's place after a move or a turn, refit the desk, and tell the page. */
  private place(id: string) {
    const outer = this.outers.get(id);
    const item = this.items.find((i) => i.part.id === id);
    if (!outer || !item) return;
    const at: BenchPlace = {
      x: Math.round((outer.position.x - (item.x + item.size[0] / 2)) * 10) / 10,
      y: Math.round((outer.position.y - (item.y + item.size[1] / 2)) * 10) / 10,
      turn: ((Math.round(outer.rotation.z / (Math.PI / 2)) % 4) + 4) % 4,
    };
    this.places.set(id, at);
    this.layWires();
    this.fitDesk();
    this.onPlace?.(id, at);
  }

  /** Move the picked part by hand's keys: millimetres along the desk. */
  nudge(dx: number, dy: number) {
    const outer = this.selected ? this.outers.get(this.selected) : null;
    if (!outer || !this.selected) return;
    outer.position.x += dx;
    outer.position.y += dy;
    this.place(this.selected);
  }

  /** Turn the picked part a quarter turn. */
  turn() {
    const outer = this.selected ? this.outers.get(this.selected) : null;
    if (!outer || !this.selected) return;
    outer.rotation.z += Math.PI / 2;
    this.place(this.selected);
  }

  /** Bring a part up close: the view looks at it and comes in until it fills about half the picture. */
  focus(id: string) {
    const outer = this.outers.get(id);
    if (!outer) return;
    this.root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(outer);
    const c = box.getCenter(new Vector3());
    const size = Math.max(25, box.getSize(new Vector3()).length());
    const dir = this.active.position.clone().sub(this.controls.target).normalize();
    this.controls.target.copy(c);
    if (this.view === "3d") this.camera.position.copy(c).addScaledVector(dir, size * 1.6);
    else {
      this.ortho.position.copy(c).addScaledVector(dir, 4000);
      this.orthoHalf = size * 0.75;
      this.ortho.zoom = 1;
      this.fitOrtho();
    }
    this.controls.update();
    if (this.selected !== id) this.select(id);
  }

  /** Come closer (a factor under 1) or back off. */
  zoom(factor: number) {
    if (this.view === "3d") {
      const t = this.controls.target;
      const away = this.camera.position.clone().sub(t);
      const d = Math.max(this.controls.minDistance, Math.min(this.controls.maxDistance, away.length() * factor));
      this.camera.position.copy(t).addScaledVector(away.normalize(), d);
    } else {
      this.ortho.zoom = Math.max(0.2, Math.min(20, this.ortho.zoom / factor));
      this.ortho.updateProjectionMatrix();
    }
    this.controls.update();
  }

  /** Turn the 3D view about what it looks at, radians. */
  orbit(dAzimuth: number, dPolar: number) {
    if (this.view !== "3d") return;
    const t = this.controls.target;
    const s = new Spherical().setFromVector3(this.camera.position.clone().sub(t));
    s.theta += dAzimuth;
    s.phi = Math.max(0.1, Math.min(Math.PI / 2 - 0.02, s.phi + dPolar));
    this.camera.position.copy(t).add(new Vector3().setFromSpherical(s));
    this.controls.update();
  }

  /** The picked part, for the page's buttons. */
  get picked() {
    return this.selected;
  }

  select(partId: string | null) {
    this.selected = partId;
    this.drawDims();
    this.onSelect?.(partId);
  }

  /** Dimension lines round the picked part: its length, width and height, in millimetres. */
  private drawDims() {
    this.dims.removeFromParent();
    this.clear(this.dims);
    const item = this.items.find((i) => i.part.id === this.selected);
    const frame = item ? this.inners.get(item.part.id) : null;
    if (!item || !frame) return;
    // In the part's own frame, so the lines move and turn with it.
    frame.add(this.dims);
    const [w, d, h] = item.size;
    const x0 = item.x, y0 = item.y, x1 = item.x + w, y1 = item.y + d;
    const off = Math.max(6, Math.max(w, d) * 0.12);
    // Labels a readable size against the whole desk: at least 6 mm tall, more for a big part.
    const text = Math.max(6, Math.max(w, d, h) * 0.12);
    const line = new LineBasicMaterial({ color: new Color(DIM), depthTest: false });
    const segs: number[] = [];
    const seg = (a: number[], b: number[]) => segs.push(...a, ...b);
    // Width, along the front edge; depth, along the right edge; height, up the front right corner.
    seg([x0, y0 - off, 0], [x1, y0 - off, 0]);
    seg([x0, y0, 0], [x0, y0 - off - 2, 0]);
    seg([x1, y0, 0], [x1, y0 - off - 2, 0]);
    seg([x1 + off, y0, 0], [x1 + off, y1, 0]);
    seg([x1, y0, 0], [x1 + off + 2, y0, 0]);
    seg([x1, y1, 0], [x1 + off + 2, y1, 0]);
    seg([x1 + off, y0 - off, 0], [x1 + off, y0 - off, h]);
    seg([x1, y0, h], [x1 + off + 2, y0 - off - 2, h]);
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(segs, 3));
    const lines = new LineSegments(geo, line);
    lines.renderOrder = 5;
    this.dims.add(lines);
    const tag = (value: number, at: [number, number, number]) => {
      const sprite = new Sprite(new SpriteMaterial({ map: labelTexture(`${value.toFixed(1)} mm`, DIM, this.colors.desk, true), depthTest: false, transparent: true }));
      sprite.scale.set(text * 4, text, 1);
      sprite.position.set(...at);
      sprite.renderOrder = 6;
      this.dims.add(sprite);
    };
    tag(w, [(x0 + x1) / 2, y0 - off - text, 0]);
    tag(d, [x1 + off + text * 2.4, (y0 + y1) / 2, 0]);
    tag(h, [x1 + off + text * 2.4, y0 - off, h / 2]);
  }

  /**
   * The jumper wires and cables (R194), drawn anew: each its own tube and
   * material, coloured by `colors` (by wire id), and two plugs each, all in
   * one instanced mesh. Call after `build`, whose parts they run between.
   */
  setWires(wires: BenchWire[], colors: ReadonlyMap<string, string>) {
    this.clearWires();
    const real = this.look === "real";
    for (const wire of wires) {
      const color = colors.get(wire.id) ?? "#888888";
      // It glows in its own colour, lightened, so a live wire reads as lit and not only as brighter.
      const mat = new MeshStandardMaterial({ color, roughness: real ? 0.42 : 1, metalness: 0, emissive: new Color(color).lerp(new Color("#ffffff"), 0.45), emissiveIntensity: 0 });
      const mesh = new Mesh(new BufferGeometry(), mat);
      mesh.castShadow = real;
      mesh.receiveShadow = real;
      this.wireGroup.add(mesh);
      this.wires.push({ wire, mesh, mat, tex: null, length: 0, look: null, offset: 0 });
    }
    if (wires.length) {
      this.plugs = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: PLUG_COLOR, roughness: real ? 0.55 : 1 }), wires.length * 2);
      this.plugs.castShadow = real;
      this.wireGroup.add(this.plugs);
    }
    this.wireGroup.visible = this.wiresShown;
    this.layWires();
  }

  /** Show or hide the wires, their plugs and the parts' plates. */
  setWiresShown(on: boolean) {
    this.wiresShown = on;
    this.wireGroup.visible = on;
    this.parts.traverse((o) => {
      if (o.userData.plate) o.visible = on;
    });
  }

  /** What each wire carries now (by wire id), as the bench shows it; a wire not in the map is still. */
  setWireLooks(looks: ReadonlyMap<string, WireLook>) {
    for (const w of this.wires) {
      const look = looks.get(w.wire.id) ?? null;
      const was = w.look;
      w.look = look;
      w.mat.emissiveIntensity = look ? look.glow : 0;
      const pattern = look && (look.pattern === "pulse" || look.pattern === "dots") ? look.pattern : null;
      if (!pattern) {
        if (w.tex) {
          w.tex.dispose();
          w.tex = null;
          w.mat.emissiveMap = null;
          w.mat.needsUpdate = true;
        }
        continue;
      }
      if (!w.tex || was?.pattern !== pattern) {
        w.tex?.dispose();
        this.patterns ??= { pulse: patternTexture("pulse"), dots: patternTexture("dots") };
        // A clone shares the strip's picture: only its offset and repeat are this wire's.
        w.tex = this.patterns[pattern].clone();
        w.mat.emissiveMap = w.tex;
        w.mat.needsUpdate = true;
      }
      w.tex.repeat.x = Math.max(1, Math.round(w.length / look!.spacing));
      w.tex.offset.x = w.offset;
    }
  }

  /** Where an end is now: its part where it stands (mid-drag too), and a board raised into its case. */
  private endNow(e: WireEnd): End | null {
    const item = this.items.find((i) => i.part.id === e.part);
    const outer = this.outers.get(e.part);
    if (!item || !outer) return null;
    const place = { x: outer.position.x - (item.x + item.size[0] / 2), y: outer.position.y - (item.y + item.size[1] / 2), turn: Math.round(outer.rotation.z / (Math.PI / 2)) };
    const at = e.onPlate ? e.at : { ...e.at, z: e.at.z + (this.raise.get(e.part) ?? 0) };
    return endOnDesk(item, place, at);
  }

  /** Lay the wires again where their parts are now: all of them, or only those of one part (while it is dragged). */
  private layWires(only?: string) {
    if (!this.wires.length) return;
    const now = new Map<string, BenchPlace>();
    for (const item of this.items) {
      const outer = this.outers.get(item.part.id);
      if (outer) now.set(item.part.id, { x: outer.position.x - (item.x + item.size[0] / 2), y: outer.position.y - (item.y + item.size[1] / 2), turn: Math.round(outer.rotation.z / (Math.PI / 2)) });
    }
    const under: Block[] = blocks(this.items, now, this.raise);
    const m = new Matrix4();
    const q = new Quaternion();
    const z = new Vector3(0, 0, 1);
    this.wires.forEach((w, i) => {
      if (only && w.wire.a.part !== only && w.wire.b.part !== only) return;
      const a = this.endNow(w.wire.a), b = this.endNow(w.wire.b);
      if (!a || !b) return;
      const cable = w.wire.kind === "cable";
      const plug = cable ? CABLE_PLUG : PLUG;
      const curve = new CatmullRomCurve3(wirePath(a, b, under, w.wire.spread, plug.length).map((p) => new Vector3(...p)), false, "centripetal");
      w.length = curve.getLength();
      const segments = Math.max(12, Math.min(96, Math.round(w.length / 3)));
      w.mesh.geometry.dispose();
      w.mesh.geometry = new TubeGeometry(curve, segments, cable ? CABLE_R : WIRE_R, cable ? 8 : 6, false);
      if (w.tex && w.look) w.tex.repeat.x = Math.max(1, Math.round(w.length / w.look.spacing));
      [a, b].forEach((e, k) => {
        const dir = new Vector3(...e.dir);
        q.setFromUnitVectors(z, dir);
        m.compose(new Vector3(e.x, e.y, e.z).addScaledVector(dir, plug.length / 2), q, new Vector3(plug.side, cable ? plug.side * 0.6 : plug.side, plug.length));
        this.plugs?.setMatrixAt(i * 2 + k, m);
      });
    });
    if (this.plugs) {
      this.plugs.instanceMatrix.needsUpdate = true;
      this.plugs.computeBoundingSphere();
    }
  }

  private clearWires() {
    for (const w of this.wires) {
      w.mesh.geometry.dispose();
      w.mat.dispose();
      w.tex?.dispose();
    }
    this.wires = [];
    if (this.plugs) {
      this.plugs.geometry.dispose();
      (this.plugs.material as Material).dispose();
      this.plugs.dispose();
      this.plugs = null;
    }
    this.wireGroup.clear();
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
        if (w.angle !== null) w.obj.rotation[w.axis] = w.angle;
        else w.obj.rotation[w.axis] += w.speed * dt * Math.PI * 4;
      }
      // The live wires' patterns move along them (R194): a speed in mm/s over the pattern's spacing.
      for (const w of this.wires) {
        if (!w.tex || !w.look?.speed) continue;
        w.offset = (w.offset - (dt * w.look.speed) / w.look.spacing) % 1;
        w.tex.offset.x = w.offset;
      }
      this.renderer.render(this.scene, this.active);
      this.frame = requestAnimationFrame(loop);
    };
    this.frame = requestAnimationFrame(loop);
  }

  private clear(g: Group) {
    this.clearObject(g);
    g.clear();
  }

  private clearObject(g: Object3D) {
    g.traverse((o) => {
      if (o instanceof LineSegments || o instanceof Sprite) {
        o.geometry.dispose();
        (o.material as Material).dispose();
      }
      if (o instanceof Mesh) {
        if (o instanceof InstancedMesh) o.dispose();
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
    cancelAnimationFrame(this.hoverFrame);
    cancelAnimationFrame(this.wireFrame);
    this.clearWires();
    this.patterns?.pulse.dispose();
    this.patterns?.dots.dispose();
    this.controls.dispose();
    this.clear(this.parts);
    this.clear(this.caseGroup);
    this.clear(this.dims);
    this.mats.dispose();
    this.desk.geometry.dispose();
    (this.desk.material as Material).dispose();
    this.grid?.geometry.dispose();
    (this.grid?.material as Material | undefined)?.dispose();
    this.room?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}

