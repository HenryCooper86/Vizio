// The three.js side of the 3D view: a scene built from the shapes the physics
// worker describes (MuJoCo's own meshes and primitives), posed from each
// frame it posts. No MuJoCo here, and no React: ArmView owns the lifecycle.
// MuJoCo's world is z-up; the scene's root turns it to three.js's y-up.

import {
  AmbientLight,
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
import type { GeomShape, SceneShape } from "./protocol";

/** Where the camera starts and how big the floor's grid is: each robot has its own, since one is 0.3 m tall and one 2.5 m. */
export type ViewSetup = { home: [number, number, number]; target: [number, number, number]; floor: number; far: number };
/** The SO-ARM100's: in front of the arm and to its right, looking at its middle. */
export const SMALL_VIEW: ViewSetup = { home: [0.62, 0.42, 0.5], target: [0, 0.12, 0.1], floor: 1.2, far: 20 };
/** The Comau's: far enough back to see a 2.5 m arm that reaches 1.85 m forward, from the side away from its crate's stand, so the stand is behind the arm and the crate's fall is in view. */
export const LARGE_VIEW: ViewSetup = { home: [5.2, 3.3, -3.4], target: [0.7, 1.1, 0.3], floor: 8, far: 120 };
/** The SO-101's: it reaches along +x from its base, so the camera looks at the middle of its reach. */
export const SO101_VIEW: ViewSetup = { home: [0.6, 0.42, 0.7], target: [0.16, 0.1, 0], floor: 1.2, far: 20 };
/** The OP3's: a 51 cm humanoid held with its feet just off the floor, seen from its front right. */
export const OP3_VIEW: ViewSetup = { home: [0.85, 0.5, 0.75], target: [0, 0.3, 0], floor: 1.6, far: 30 };
/** The Go2's: a 70 cm long quadruped on a stand, seen from its front right. */
export const GO2_VIEW: ViewSetup = { home: [1.25, 0.75, 1.05], target: [0, 0.32, 0], floor: 2.4, far: 40 };

/** Whether this browser gives a WebGL context, asked without three.js (which logs an error when it can't). */
export function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

export type Colors = { background: string; floor: string; grid: string };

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
  }

  setColors(c: Colors) {
    this.colors = c;
    this.renderer.setClearColor(new Color(c.background));
    for (const m of this.floors) m.color.set(c.floor);
    if (this.grid) this.setGrid(c.grid);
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
      if (made) this.bodies[geom.body]?.add(made);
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
  }

  resetView() {
    this.camera.position.set(...this.view.home);
    this.controls.target.set(...this.view.target);
    this.camera.far = this.view.far;
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  /** Keyboard orbit: turn around the target by `dAzimuth`/`dPolar` radians, and scale the distance by `zoom`. */
  orbit(dAzimuth: number, dPolar: number, zoom = 1) {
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
