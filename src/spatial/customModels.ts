import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { disposeObject, type RenderStyle } from "./modeling";
import { cloneAuthoredModel } from "./authoredModels";
import type { CustomModelKind, ModelRepository } from "../assets/modelStore";

// Uploaded platforms are normalized to catalog-like envelopes so mounts,
// framing, and presentation tools treat them like built-in vehicles.
const TARGET_LONGEST: Record<CustomModelKind, number> = {
  vehicle: 4.5,
  component: 0.45,
};

/** Uploads are portable: neither stage loading nor thumbnailing may fetch dependencies. */
function embeddedModelLoader() {
  const manager = new T.LoadingManager();
  manager.setURLModifier((url) => {
    if (!/^(?:data:|blob:)/i.test(url))
      throw Error("Uploaded models must embed their buffers and images.");
    return url;
  });
  return new GLTFLoader(manager);
}

/** Ground, center, and scale an arbitrary upload: +Y up, −Z forward, min.y 0. */
export function normalizeUploadedModel(
  scene: T.Group,
  kind: CustomModelKind,
): T.Group {
  const bounds = new T.Box3().setFromObject(scene);
  const size = bounds.getSize(new T.Vector3());
  const scale = TARGET_LONGEST[kind] / Math.max(size.x, size.z, 0.001);
  const root = new T.Group();
  root.add(scene);
  root.scale.setScalar(Number.isFinite(scale) && scale > 0 ? scale : 1);
  const scaled = new T.Box3().setFromObject(root);
  const center = scaled.getCenter(new T.Vector3());
  root.position.set(-center.x, -scaled.min.y, -center.z);
  return root;
}

/**
 * Stage-owned cache for uploaded GLBs. Sources parse once per model id and
 * are normalized on first load; every displayed instance owns its cloned
 * geometry and materials, mirroring AuthoredModelLibrary. Ids that fail to
 * load are remembered so missing models never retry every frame.
 */
export class CustomModelLibrary {
  private pending = new Map<string, Promise<T.Group | null>>();
  private sources = new Map<string, T.Group>();
  private missing = new Set<string>();
  private disposed = false;
  constructor(
    private repository: Pick<ModelRepository, "load">,
    private loader = embeddedModelLoader,
  ) {}
  /** False only for ids known to be unavailable on this device. */
  available(id: string | undefined) {
    return !!id && !this.missing.has(id);
  }
  async load(
    id: string,
    kind: CustomModelKind,
    color: string,
    style: RenderStyle,
    isCurrent = () => true,
  ): Promise<T.Group | null> {
    if (!id || this.missing.has(id) || this.disposed) return null;
    let pending = this.pending.get(id);
    if (!pending) {
      pending = (async () => {
        const stored = await this.repository.load(id);
        const scene = await this.loader().parseAsync(stored.bytes, "");
        const source =
          kind in TARGET_LONGEST
            ? normalizeUploadedModel(scene.scene, kind)
            : scene.scene;
        if (this.disposed) {
          disposeObject(source);
          return null;
        }
        this.sources.set(id, source);
        return source;
      })().catch(() => {
        this.missing.add(id);
        return null;
      });
      this.pending.set(id, pending);
    }
    const source = await pending;
    return source && !this.disposed && isCurrent()
      ? cloneAuthoredModel(source, color, style)
      : null;
  }
  dispose() {
    this.disposed = true;
    this.sources.forEach(disposeObject);
    this.sources.clear();
    this.pending.clear();
  }
}

/** An isometric PNG snapshot of an upload for library cards and 2D art. */
export async function renderModelPreview(
  bytes: ArrayBuffer,
  kind: CustomModelKind,
): Promise<string | undefined> {
  let renderer: T.WebGLRenderer | undefined;
  let model: T.Group | undefined;
  try {
    const scene = await embeddedModelLoader().parseAsync(bytes, "");
    model = normalizeUploadedModel(scene.scene, kind);
    model.updateMatrixWorld(true);
    const bounds = new T.Box3().setFromObject(model);
    const size = bounds.getSize(new T.Vector3());
    const center = bounds.getCenter(new T.Vector3());
    const d = Math.max(size.x, size.y, size.z, 0.001);
    renderer = new T.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    renderer.setSize(256, 256);
    renderer.setPixelRatio(1);
    const three = new T.Scene();
    const camera = new T.PerspectiveCamera(30, 1, d / 60, d * 60);
    camera.position.set(
      center.x + d * 1.15,
      center.y + d * 0.85,
      center.z + d * 1.15,
    );
    camera.lookAt(center);
    three.add(new T.HemisphereLight(0xffffff, 0x9aa7b2, 1.35));
    const key = new T.DirectionalLight(0xffffff, 1.8);
    key.position.set(d * 2, d * 3, d * 2);
    three.add(key);
    const rim = new T.DirectionalLight(0xdfe9f0, 0.6);
    rim.position.set(-d * 2, d * 1.2, -d * 2);
    three.add(rim);
    three.add(model);
    renderer.render(three, camera);
    return renderer.domElement.toDataURL("image/png");
  } catch {
    // No WebGL, oversized mesh, or malformed glTF: the crate glyph covers it.
    return undefined;
  } finally {
    if (model) disposeObject(model);
    renderer?.dispose();
    renderer?.forceContextLoss();
  }
}
