// The three.js side of the 3D view: a scene built from the shapes the physics
// worker describes (MuJoCo's own meshes and primitives), posed from each
// frame it posts. No MuJoCo here, and no React: ArmView owns the lifecycle.
// MuJoCo's world is z-up; the scene's root turns it to three.js's y-up.

import {
  AmbientLight,
  Box3,
  ArrowHelper,
  Line,
  LineBasicMaterial,
  MeshBasicMaterial,
  Plane,
  Raycaster,
  Vector2,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  GridHelper,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SphereGeometry,
  Spherical,
  Vector3,
  WebGLRenderer,
  type Material,
  type Object3D,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { fitCamera, type Vec3 } from "./framing";
import { MOVED_MS } from "./link";
import type { GeomShape, SceneShape } from "./protocol";

/** Where the camera starts and how big the floor's grid is: each robot has its own, since one is 0.3 m tall and one 2.5 m. */
export type ViewSetup = {
  home: [number, number, number];
  target: [number, number, number];
  floor: number;
  far: number;
  /** An arm reaches out of the box it has at home: the frame is widened on every horizontal side by this share of the box's largest side (R193). Legged robots leave it out. */
  reach?: number;
};
/** The SO-ARM100's: in front of the arm and to its right, looking at its middle. */
export const SMALL_VIEW: ViewSetup = { home: [0.8, 0.42, 0.45], target: [0, 0.12, 0.1], floor: 1.2, far: 20, reach: 0.12 };
/** The Comau's: far enough back to see a 2.5 m arm that reaches 1.85 m forward, from the side away from its crate's stand, so the stand is behind the arm and the crate's fall is in view. */
export const LARGE_VIEW: ViewSetup = { home: [5.2, 3.3, -3.4], target: [0.7, 1.1, 0.3], floor: 8, far: 120, reach: 0.25 };
/** The SO-101's: it reaches along +x from its base, so the camera looks at the middle of its reach. */
export const SO101_VIEW: ViewSetup = { home: [0.8, 0.42, 0.45], target: [0.16, 0.1, 0], floor: 1.2, far: 20, reach: 0.12 };
/** The Go2's: a 70 cm long quadruped on a stand, seen from its front right. */
export const GO2_VIEW: ViewSetup = { home: [1.25, 0.75, 1.05], target: [0, 0.32, 0], floor: 2.4, far: 40 };

/** The SimReady robots' (R168): each from its front right, looking at the middle of its height at home. */
export const FR3_VIEW: ViewSetup = { home: [1.55, 1.05, 1.35], target: [0.25, 0.45, 0], floor: 3, far: 40, reach: 0.25 };
export const CRX_VIEW: ViewSetup = { home: [2.1, 1.35, 1.8], target: [0.15, 0.6, 0], floor: 4, far: 50, reach: 0.25 };
export const S18_VIEW: ViewSetup = { home: [3.2, 2.1, 2.7], target: [0.2, 0.9, 0], floor: 6, far: 80, reach: 0.25 };
/** The Asimov 1's: a 1.2 m humanoid held with its feet just off the floor, seen from its front right. */
export const ASIMOV_VIEW: ViewSetup = { home: [1.9, 1.1, 1.6], target: [0, 0.65, 0], floor: 3.5, far: 50 };

/** The dogs' (R172): held on a stand, seen from the front right; and the Duo's and the G2's, two-armed and taller. */
export const LITE3_VIEW: ViewSetup = { home: [1.1, 0.75, 1.0], target: [0, 0.38, 0], floor: 2.4, far: 40 };
export const X30_VIEW: ViewSetup = { home: [1.7, 1.1, 1.5], target: [0, 0.55, 0], floor: 3.5, far: 50 };
export const DUO_VIEW: ViewSetup = { home: [2.4, 1.9, 2.0], target: [0.2, 1.15, 0], floor: 4, far: 60 };
export const G2_VIEW: ViewSetup = { home: [2.6, 1.6, 2.3], target: [0, 0.9, 0], floor: 5, far: 70 };

/** Whether this browser gives a WebGL context, asked without three.js (which logs an error when it can't). */
export function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

export type Colors = { background: string; floor: string; grid: string; /** Joint axes, contact points and the pull line. */ mark?: string };

/** What the view's options show (R164). `follow` is a body index, or null. */
export type ViewOptions = { wireframe: boolean; axes: boolean; contacts: boolean };
/** A link picked under the pointer: its body, the point in the body's frame, and in the world's (MuJoCo's frames, metres). */
export type Pick = { body: number; local: [number, number, number]; world: [number, number, number] };
const MARK = "#7c5cff";
/** The scene's objects stay in frame only if the camera need stand no more than this much farther back for them (R193). */
const FIT_WITH_OBJECTS = 1.2;

export class Stage {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(40, 1, 0.01, 20);
  private controls: OrbitControls;
  private root = new Group();
  private bodies: Group[] = [];
  private floors: MeshStandardMaterial[] = [];
  private grid: GridHelper | null = null;
  private colors: Colors | null = null;
  private frame = 0;
  private running = false;
  private solids: MeshStandardMaterial[] = [];
  private arrows: ArrowHelper[] = [];
  private dots: Mesh[] = [];
  private dotGeometry: SphereGeometry | null = null;
  private markMaterial = new MeshBasicMaterial({ color: new Color(MARK), depthTest: false });
  private lineMaterial = new LineBasicMaterial({ color: new Color(MARK), depthTest: false });
  private pullLine: Line | null = null;
  private pulled: { body: number; local: Vector3; target: Vector3 } | null = null;
  private dragPlane = new Plane();
  private follow: number | null = null;
  private followAt = new Vector3();
  private caster = new Raycaster();
  /** Each body's own materials, for marking a link (R193). */
  private bodyMaterials = new Map<number, MeshStandardMaterial[]>();
  /** The links that just got a new target (body -> when, ms), and the one a row or a part points at. */
  private flashes = new Map<number, number>();
  private pointed: number | null = null;
  private marked = new Set<number>();
  /** The robot's box once posed, and whether the maker has moved the camera since it was fitted. */
  private bounds: { min: Vec3; max: Vec3 } | null = null;
  /** The same box for the robot alone, when the scene says which bodies it is (not the objects and stands beside it). */
  private robotBounds: { min: Vec3; max: Vec3 } | null = null;
  private robotBodies: Set<number> | null = null;
  private needsFit = false;
  private userMoved = false;

  constructor(private holder: HTMLElement, private view: ViewSetup = SMALL_VIEW) {
    this.renderer = new WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    holder.appendChild(this.renderer.domElement);
    this.renderer.domElement.setAttribute("aria-hidden", "true");
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    // Nothing turns on its own: no auto-rotate, and no inertia after a drag.
    this.controls.autoRotate = false;
    this.controls.enableDamping = false;
    // In proportion to the robot: 0.15 m to 3 m for the small arm's 1.2 m floor.
    this.controls.minDistance = this.view.floor / 8;
    this.controls.maxDistance = this.view.floor * 2.5;
    this.controls.addEventListener("start", () => (this.userMoved = true));
    this.root.rotation.x = -Math.PI / 2;
    this.scene.add(this.root);
    this.scene.add(new HemisphereLight(0xffffff, 0x8899aa, 1.6));
    this.scene.add(new AmbientLight(0xffffff, 0.4));
    const sun = new DirectionalLight(0xffffff, 1.8);
    sun.position.set(0.6, 1.2, 0.8);
    this.scene.add(sun);
    this.resetView();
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
    // A drawing that changes size keeps the robot in frame, unless the maker has chosen their own view.
    if (this.bounds && !this.userMoved) this.fit();
  }

  setColors(c: Colors) {
    this.colors = c;
    this.renderer.setClearColor(new Color(c.background));
    for (const m of this.floors) m.color.set(c.floor);
    if (this.grid) this.setGrid(c.grid);
    const mark = new Color(c.mark || MARK);
    this.markMaterial.color.copy(mark);
    this.lineMaterial.color.copy(mark);
    for (const a of this.arrows) a.setColor(mark);
  }

  /** Orbiting with the pointer, or not (while a link is being grabbed). */
  setOrbit(on: boolean) {
    this.controls.enabled = on;
  }

  setOptions(o: ViewOptions) {
    for (const m of this.solids) m.wireframe = o.wireframe;
    for (const a of this.arrows) a.visible = o.axes;
    if (!o.contacts) this.setContacts(null);
  }

  /** The contact points of a frame (world frame, 3 floats each), or none. */
  setContacts(points: Float32Array | null) {
    const n = points ? points.length / 3 : 0;
    this.dotGeometry ??= new SphereGeometry(this.view.floor / 240, 10, 8);
    while (this.dots.length < n) {
      const dot = new Mesh(this.dotGeometry, this.markMaterial);
      dot.renderOrder = 2;
      this.root.add(dot);
      this.dots.push(dot);
    }
    this.dots.forEach((dot, i) => {
      dot.visible = i < n;
      if (i < n) dot.position.set(points![i * 3], points![i * 3 + 1], points![i * 3 + 2]);
    });
  }

  /** The body the camera's target follows, or null to leave the camera alone. */
  setFollow(body: number | null) {
    this.follow = body !== null && this.bodies[body] ? body : null;
    if (this.follow !== null) this.bodies[this.follow].getWorldPosition(this.followAt);
  }

  private ray(clientX: number, clientY: number) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const at = new Vector2(((clientX - r.left) / Math.max(1, r.width)) * 2 - 1, -((clientY - r.top) / Math.max(1, r.height)) * 2 + 1);
    this.caster.setFromCamera(at, this.camera);
    return this.caster.ray;
  }

  /** The link under the pointer, or null over the floor, the world's own shapes or nothing. */
  pick(clientX: number, clientY: number): Pick | null {
    this.ray(clientX, clientY);
    this.scene.updateMatrixWorld();
    // Only a solid that shows: the ray test would also take the hidden joint-axis arrows, whose lines count
    // as hit within a whole unit of them, so a press anywhere near the robot grabbed some link (R167).
    const shown = (o: Object3D | null): boolean => {
      for (let x = o; x; x = x.parent) if (!x.visible) return false;
      return true;
    };
    const hit = this.caster.intersectObjects(this.bodies.slice(1), true).find((h) => h.object instanceof Mesh && !this.dots.includes(h.object) && !this.arrows.includes(h.object.parent as ArrowHelper) && shown(h.object));
    if (!hit) return null;
    let o: Object3D | null = hit.object;
    while (o && !this.bodies.includes(o as Group)) o = o.parent;
    const body = o ? this.bodies.indexOf(o as Group) : -1;
    if (body < 1) return null;
    const local = this.bodies[body].worldToLocal(hit.point.clone());
    const world = this.root.worldToLocal(hit.point.clone());
    // The drag moves the point in the plane through it that faces the camera.
    this.dragPlane.setFromNormalAndCoplanarPoint(this.camera.getWorldDirection(new Vector3()), hit.point);
    return { body, local: [local.x, local.y, local.z], world: [world.x, world.y, world.z] };
  }

  /** Where the pointer is on the plane of the last pick, in MuJoCo's world frame. */
  dragTo(clientX: number, clientY: number): [number, number, number] | null {
    const p = this.ray(clientX, clientY).intersectPlane(this.dragPlane, new Vector3());
    if (!p) return null;
    this.root.worldToLocal(p);
    return [p.x, p.y, p.z];
  }

  /** The pull to draw: a line from the grabbed point on its body to the target, or none. */
  setPull(pull: { body: number; local: [number, number, number]; target: [number, number, number] } | null) {
    this.pulled = pull && this.bodies[pull.body] ? { body: pull.body, local: new Vector3(...pull.local), target: new Vector3(...pull.target) } : null;
    if (!this.pullLine) {
      this.pullLine = new Line(new BufferGeometry().setFromPoints([new Vector3(), new Vector3()]), this.lineMaterial);
      this.pullLine.renderOrder = 2;
      this.pullLine.frustumCulled = false;
      this.root.add(this.pullLine);
    }
    this.pullLine.visible = !!this.pulled;
  }

  /** Before each drawing: the pull line's ends and the followed body. */
  private update() {
    if (this.flashes.size || this.pointed !== null || this.marked.size) this.paintMarks();
    if (this.pulled && this.pullLine) {
      const from = this.root.worldToLocal(this.bodies[this.pulled.body].localToWorld(this.pulled.local.clone()));
      const pos = this.pullLine.geometry.getAttribute("position");
      pos.setXYZ(0, from.x, from.y, from.z);
      pos.setXYZ(1, this.pulled.target.x, this.pulled.target.y, this.pulled.target.z);
      pos.needsUpdate = true;
    }
    if (this.follow !== null && this.bodies[this.follow]) {
      const now = this.bodies[this.follow].getWorldPosition(new Vector3());
      const moved = now.clone().sub(this.followAt);
      if (moved.lengthSq() > 0) {
        this.camera.position.add(moved);
        this.controls.target.add(moved);
        this.followAt.copy(now);
        this.controls.update();
      }
    }
  }

  private setGrid(color: string) {
    if (this.grid) {
      this.root.remove(this.grid);
      this.grid.geometry.dispose();
      (this.grid.material as Material).dispose();
    }
    this.grid = new GridHelper(this.view.floor, 24, new Color(color), new Color(color));
    // GridHelper lies in three's xz plane; the root is MuJoCo's frame (z up), so stand it in xy.
    this.grid.rotation.x = Math.PI / 2;
    this.grid.position.z = 0.0005;
    this.root.add(this.grid);
  }

  /** Builds the meshes once the worker has described the scene. */
  build(shape: SceneShape) {
    this.bodies = Array.from({ length: shape.bodies }, () => new Group());
    for (const b of this.bodies) this.root.add(b);
    const geometries = shape.meshes.map((m) => {
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(m.vertices, 3));
      g.setIndex(new BufferAttribute(m.faces, 1));
      // Flat faces: the meshes are CAD parts with hard edges, which smoothed normals would round off.
      const flat = g.toNonIndexed();
      g.dispose();
      flat.computeVertexNormals();
      return flat;
    });
    for (const geom of shape.geoms) {
      const made = this.mesh(geom, geometries);
      if (!made) continue;
      this.bodies[geom.body]?.add(made);
      if (geom.kind !== "plane") {
        const list = this.bodyMaterials.get(geom.body) ?? [];
        list.push((made as Mesh).material as MeshStandardMaterial);
        this.bodyMaterials.set(geom.body, list);
      }
    }
    // Each joint's axis as an arrow on its body, as long as a twentieth of the floor.
    const length = this.view.floor / 20;
    for (const a of shape.axes) {
      const dir = new Vector3(...a.axis);
      if (!this.bodies[a.body] || dir.lengthSq() === 0) continue;
      const arrow = new ArrowHelper(dir.normalize(), new Vector3(...a.pos), length, this.markMaterial.color, length / 5, length / 12);
      for (const part of [arrow.line, arrow.cone]) {
        (part.material as Material).depthTest = false;
        part.renderOrder = 2;
      }
      arrow.visible = false;
      this.bodies[a.body].add(arrow);
      this.arrows.push(arrow);
    }
    this.needsFit = true;
    this.bounds = null;
    this.robotBounds = null;
    // The robot is the tree under the world's child that holds its joints; the rest of the scene is objects and stands.
    this.robotBodies = null;
    if (shape.parents && shape.jointBodies.length) {
      const top = (b: number) => {
        while (shape.parents![b] > 0) b = shape.parents![b];
        return b;
      };
      const tops = new Set(shape.jointBodies.map(top));
      this.robotBodies = new Set(Array.from({ length: shape.bodies }, (_, b) => b).filter((b) => b > 0 && tops.has(top(b))));
    }
    if (this.colors) this.setColors(this.colors);
    if (!this.grid && this.colors) this.setGrid(this.colors.grid);
  }

  private mesh(g: GeomShape, meshes: BufferGeometry[]): Object3D | null {
    const [r, gr, b, a] = g.rgba;
    const material = new MeshStandardMaterial({ color: new Color(r, gr, b), roughness: 0.6, metalness: 0.05, transparent: a < 1, opacity: a });
    let geometry: BufferGeometry;
    let turn = false; // three's capsule and cylinder run along y; MuJoCo's along z
    const [s0, s1, s2] = g.size;
    switch (g.kind) {
      case "mesh":
        if (g.mesh === null || !meshes[g.mesh]) return null;
        geometry = meshes[g.mesh];
        break;
      case "box":
        geometry = new BoxGeometry(2 * s0, 2 * s1, 2 * s2);
        break;
      case "sphere":
        geometry = new SphereGeometry(s0, 24, 16);
        break;
      case "ellipsoid":
        geometry = new SphereGeometry(1, 24, 16);
        geometry.scale(s0, s1, s2);
        break;
      case "capsule":
        geometry = new CapsuleGeometry(s0, 2 * s1, 8, 16);
        turn = true;
        break;
      case "cylinder":
        geometry = new CylinderGeometry(s0, s0, 2 * s1, 24);
        turn = true;
        break;
      case "plane": {
        // A size of 0 is an infinite plane in MuJoCo; drawn as a floor the size of the view's grid, in the theme's colour.
        geometry = new PlaneGeometry(s0 > 0 ? 2 * s0 : this.view.floor, s1 > 0 ? 2 * s1 : this.view.floor);
        material.roughness = 1;
        this.floors.push(material);
        break;
      }
    }
    if (g.kind !== "plane") this.solids.push(material);
    if (turn) geometry.rotateX(Math.PI / 2);
    const mesh = new Mesh(geometry, material);
    mesh.position.set(g.pos[0], g.pos[1], g.pos[2]);
    mesh.quaternion.set(g.quat[1], g.quat[2], g.quat[3], g.quat[0]);
    return mesh;
  }

  /** Each body's world pose from a frame: xpos (3 a body), xquat (w, x, y, z). */
  pose(xpos: Float32Array, xquat: Float32Array) {
    this.bodies.forEach((b, i) => {
      b.position.set(xpos[i * 3], xpos[i * 3 + 1], xpos[i * 3 + 2]);
      b.quaternion.set(xquat[i * 4 + 1], xquat[i * 4 + 2], xquat[i * 4 + 3], xquat[i * 4]);
    });
    // The first posed frame is the robot at home: measure it and frame it.
    if (this.needsFit) {
      this.needsFit = false;
      this.measure();
      this.fit();
    }
  }

  /** The boxes round everything drawn (not the floor, the axes or the marks), and round the robot's own bodies, in three's world. */
  private measure() {
    this.scene.updateMatrixWorld(true);
    const all = new Box3();
    const robot = new Box3();
    for (const [body, materials] of this.bodyMaterials) {
      const group = this.bodies[body];
      if (!group || materials.length === 0) continue;
      for (const child of group.children) {
        const mesh = child as Mesh;
        if (!mesh.isMesh || this.dots.includes(mesh) || !this.solids.includes(mesh.material as MeshStandardMaterial)) continue;
        all.expandByObject(mesh);
        if (this.robotBodies?.has(body)) robot.expandByObject(mesh);
      }
    }
    const of = (b: Box3) => (b.isEmpty() ? null : { min: b.min.toArray() as Vec3, max: b.max.toArray() as Vec3 });
    this.bounds = of(all);
    this.robotBounds = of(robot);
  }

  /** Puts the camera where the whole robot fits, from the side the view setup prefers. */
  private fit() {
    if (!this.bounds) return;
    const dir: Vec3 = [this.view.home[0] - this.view.target[0], this.view.home[1] - this.view.target[1], this.view.home[2] - this.view.target[2]];
    const padded = ({ min, max }: { min: Vec3; max: Vec3 }) => {
      const pad = (this.view.reach ?? 0) * Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
      return { min: [min[0] - pad, min[1], min[2] - pad] as Vec3, max: [max[0] + pad, max[1], max[2] + pad] as Vec3 };
    };
    const camera = (b: { min: Vec3; max: Vec3 }) => {
      const { min, max } = padded(b);
      return fitCamera(min, max, dir, this.camera.fov, this.camera.aspect);
    };
    // The robot fills the view. An object beside it (the arm's cube) is kept in frame only if that costs the robot little.
    let f = camera(this.robotBounds ?? this.bounds);
    if (this.robotBounds) {
      const withAll = camera(this.bounds);
      if (withAll.distance <= f.distance * FIT_WITH_OBJECTS) f = withAll;
    }
    this.camera.position.set(...f.position);
    this.controls.target.set(...f.target);
    this.controls.minDistance = Math.min(this.view.floor / 8, f.distance / 6);
    this.controls.maxDistance = Math.max(this.view.floor * 2.5, f.distance * 3);
    this.camera.near = Math.max(0.005, f.distance / 500);
    this.camera.far = Math.max(this.view.far, f.distance * 6);
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  /** Marks links that just got a new target: they glow for MOVED_MS and fade. */
  flash(bodies: readonly number[]) {
    const now = performance.now();
    for (const b of bodies) if (this.bodies[b]) this.flashes.set(b, now);
  }

  /** The link a joint row, or its servo part in the diagram, points at; null for none. */
  point(body: number | null) {
    this.pointed = body !== null && this.bodies[body] ? body : null;
  }

  /** Tints each marked link by how recently it moved, and the pointed one steadily; clears the rest. */
  private paintMarks() {
    const now = performance.now();
    const next = new Set<number>();
    const level = (b: number) => {
      const at = this.flashes.get(b);
      let v = 0;
      if (at !== undefined) {
        const t = (now - at) / MOVED_MS;
        if (t >= 1) this.flashes.delete(b);
        else v = 0.55 * (1 - t);
      }
      return b === this.pointed ? Math.max(v, 0.45) : v;
    };
    for (const b of [...this.flashes.keys(), ...(this.pointed !== null ? [this.pointed] : [])]) {
      const v = level(b);
      if (v > 0) next.add(b);
      for (const m of this.bodyMaterials.get(b) ?? []) {
        m.emissive.copy(this.markMaterial.color);
        m.emissiveIntensity = v;
      }
    }
    for (const b of this.marked)
      if (!next.has(b)) for (const m of this.bodyMaterials.get(b) ?? []) m.emissiveIntensity = 0;
    this.marked = next;
  }

  resetView() {
    this.userMoved = false;
    if (this.bounds) return this.fit();
    this.camera.position.set(...this.view.home);
    this.controls.target.set(...this.view.target);
    this.camera.far = this.view.far;
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  /** Keyboard orbit: turn around the target by `dAzimuth`/`dPolar` radians, and scale the distance by `zoom`. */
  orbit(dAzimuth: number, dPolar: number, zoom = 1) {
    this.userMoved = true;
    const offset = this.camera.position.clone().sub(this.controls.target);
    const s = new Spherical().setFromVector3(offset);
    s.theta += dAzimuth;
    s.phi = Math.min(Math.PI - 0.05, Math.max(0.05, s.phi + dPolar));
    s.radius = Math.min(this.controls.maxDistance, Math.max(this.controls.minDistance, s.radius * zoom));
    this.camera.position.copy(this.controls.target).add(new Vector3().setFromSpherical(s));
    this.controls.update();
  }

  /** Draws every animation frame while running; stopped while the tab is hidden. */
  setRunning(on: boolean) {
    if (on === this.running) return;
    this.running = on;
    if (!on) {
      cancelAnimationFrame(this.frame);
      return;
    }
    const loop = () => {
      if (!this.running) return;
      this.update();
      this.renderer.render(this.scene, this.camera);
      this.frame = requestAnimationFrame(loop);
    };
    this.frame = requestAnimationFrame(loop);
  }

  dispose() {
    this.setRunning(false);
    this.controls.dispose();
    const seen = new Set<unknown>();
    this.scene.traverse((o) => {
      const m = o as Mesh;
      if (m.geometry && !seen.has(m.geometry)) {
        seen.add(m.geometry);
        m.geometry.dispose();
      }
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const mat of mats)
        if (!seen.has(mat)) {
          seen.add(mat);
          mat.dispose();
        }
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
