// Offline product photography of the bench models, on transparent film.
// The app loads the resulting WebP files without starting WebGL.
import {
  Box3, DirectionalLight, HemisphereLight, InstancedMesh, Mesh, NeutralToneMapping, OrthographicCamera,
  PCFSoftShadowMap, PMREMGenerator, Scene, Vector3, WebGLRenderer, type MeshStandardMaterial,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildShape, ShapeMaterials } from "../../bench/shapeMesh";
import { SHAPES } from "../shapeData";
import { rdkBoardPage } from "../rdkBoardPages";
import { PCB_ART } from "../shapeData/pcbArt";

export const partIds = Object.keys(SHAPES).sort();
const renderer = new WebGLRenderer({ alpha: true, antialias: true });
renderer.setClearColor(0, 0);
renderer.setSize(1024, 1024);
renderer.toneMapping = NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFSoftShadowMap;

const scene = new Scene();
const studio = new RoomEnvironment();
const pmrem = new PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(studio, 0.035).texture;
scene.environmentIntensity = 0.8;
studio.dispose();
pmrem.dispose();

const key = new DirectionalLight(0xfff5e6, 2.5);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
scene.add(key, key.target, new HemisphereLight(0xeaf4ff, 0x9e8e7f, 0.65));
const camera = new OrthographicCamera();
camera.up.set(0, 0, 1);

// Tight optical framing lets a thin board or long strip use the width of the tile.
function packFrame(scaleFactor: number): string {
  const frame = document.createElement("canvas");
  frame.width = frame.height = renderer.domElement.width;
  const ctx = frame.getContext("2d")!;
  ctx.drawImage(renderer.domElement, 0, 0);
  const { data } = ctx.getImageData(0, 0, frame.width, frame.height);
  let left = frame.width, right = 0, top = frame.height, bottom = 0;
  for (let y = 0; y < frame.height; y++) {
    for (let x = 0; x < frame.width; x++) {
      if (data[(y * frame.width + x) * 4 + 3] < 8) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right <= left || bottom <= top) throw new Error("Empty part render");
  const tile = document.createElement("canvas");
  tile.width = 420 * scaleFactor;
  tile.height = 240 * scaleFactor;
  const w = right - left + 1, h = bottom - top + 1;
  const scale = Math.min((tile.width - 14 * scaleFactor) / w, (tile.height - 14 * scaleFactor) / h);
  const dest = tile.getContext("2d")!;
  dest.imageSmoothingQuality = "high";
  dest.drawImage(frame, left, top, w, h, (tile.width - w * scale) / 2, (tile.height - h * scale) / 2, w * scale, h * scale);
  return tile.toDataURL("image/webp", 0.91);
}

export function renderPart(id: string): string {
  const mats = new ShapeMaterials("real");
  const group = buildShape(SHAPES[id], mats, PCB_ART[id] ?? null);
  scene.add(group);
  group.traverse((o) => {
    if (o instanceof Mesh) o.castShadow = o.receiveShadow = true;
  });
  const bounds = new Box3().setFromObject(group);
  const mid = bounds.getCenter(new Vector3());
  const radius = bounds.getSize(new Vector3()).length() * 0.55;
  // Show the connector bank on the right-hand edge of the large SBCs.
  const rdkBoard = Boolean(rdkBoardPage(id));
  const rightBank = id === "raspberry-pi-5" || (rdkBoard && id !== "rdk-x3-module");
  const view = id === "realsense-d457"
    ? new Vector3(0.36, 1.4, 0.58)
    : new Vector3(rightBank ? 0.58 : -0.56, -1.2, 1.35);
  if (rdkBoard) {
    // Expose the USB mouths and keep the compute module and fan visible above them.
    view.set(rightBank ? 0.83 : -0.44, -1.45, id === "rdk-s100" ? 1.9 : 1.72);
  }
  view.normalize();
  camera.position.copy(mid).addScaledVector(view, radius * 3);
  camera.lookAt(mid);
  camera.left = camera.bottom = -radius;
  camera.right = camera.top = radius;
  camera.near = 0.01;
  camera.far = radius * 6;
  camera.updateProjectionMatrix();

  key.position.copy(mid).addScaledVector(new Vector3(-1.3, -0.7, 2.5), radius);
  key.target.position.copy(mid);
  const shadow = key.shadow.camera;
  shadow.left = shadow.bottom = -radius;
  shadow.right = shadow.top = radius;
  shadow.near = radius * 0.05;
  shadow.far = radius * 6;
  shadow.updateProjectionMatrix();
  key.shadow.normalBias = radius * 0.001;
  renderer.render(scene, camera);
  const tile = packFrame(rdkBoard ? 2 : 1);
  group.removeFromParent();
  group.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    o.geometry.dispose();
    const materials: MeshStandardMaterial[] = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of materials) {
      m.map?.dispose();
      m.dispose();
    }
    if (o instanceof InstancedMesh) o.dispose();
  });
  mats.dispose();
  return tile;
}
