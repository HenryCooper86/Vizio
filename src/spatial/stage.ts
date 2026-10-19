import { applyRobotPose, robotPartObject } from "./roboticsParts";
import { robotAssembly } from "../robotics/registry";
import { evaluateRobot } from "../robotics/kinematics";
import {
  createRobotJointControls,
  type JointCallbacks,
} from "./robotJointControls";
import type { RobotPartSelection } from "../robotics/types";
import { inspectCollisions, type CollisionFinding } from "./collisions";
import { CollisionInspector, collisionPairBounds } from "./collisionInspection";
import { AuthoredModelLibrary } from "./authoredModels";
import { CustomModelLibrary } from "./customModels";
import {
  browserModelRepository,
  type ModelRepository,
} from "../assets/modelStore";
import { fitSceneDistance } from "./framing";
import { PresentationTransition } from "./presentationTransition";
import {
  ExplosionLayout,
  modelBounds,
  normalizedExplosion,
  type ExplosionMode,
} from "./explosion";
import { fullCircleCoverage } from "../assets/catalog";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import type {
  Project,
  Pose3D,
  Item,
  Connection,
  PresentationView,
} from "../model/types";
import { allItems } from "../editor/commands";
import { marqueeSelection } from "./selection";
import { selectionBounds } from "../editor/selection";
import { poseFor } from "./layout";
import { componentModel, vehicleModel, disposeObject } from "./models";
import { StageMaterials } from "./materials";
import type { MaterialRegion, MaterialRegionMap } from "../model/materials";
/** Reuse GPU resources as presentation moves endpoints; labels do not affect 3D lines. */
function mediumLabel(text: string, color: string): T.Sprite | undefined {
  const canvas = document.createElement("canvas");
  const font =
    "600 28px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  const probe = canvas.getContext("2d");
  if (!probe) return undefined;
  probe.font = font;
  canvas.width = Math.ceil(probe.measureText(text).width) + 30;
  canvas.height = 46;
  const context = canvas.getContext("2d")!;
  context.font = font;
  context.fillStyle = "rgba(255,255,255,0.92)";
  context.beginPath();
  context.roundRect(0.5, 0.5, canvas.width - 1, canvas.height - 1, 12);
  context.fill();
  context.strokeStyle = "rgba(38,55,70,0.2)";
  context.lineWidth = 1.5;
  context.stroke();
  context.fillStyle = color;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text, canvas.width / 2, canvas.height / 2 + 1);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  const sprite = new T.Sprite(
    new T.SpriteMaterial({ map: texture, transparent: true, depthTest: false }),
  );
  sprite.userData.noPick = true;
  sprite.renderOrder = 5;
  return sprite;
}
export function createConnectionLayer() {
  const object = new T.Group();
  let signature = "";
  let visuals: {
    edge: Connection;
    line: T.Line<T.BufferGeometry, T.LineBasicMaterial | T.LineDashedMaterial>;
    twin?: T.Line<T.BufferGeometry, T.LineBasicMaterial>;
    badge?: T.Mesh<T.SphereGeometry, T.MeshBasicMaterial>;
    label?: T.Sprite;
    arrow?: T.ArrowHelper;
    from: T.Vector3;
    to: T.Vector3;
  }[] = [];
  const direction = new T.Vector3();
  const perpendicular = new T.Vector3();
  const up = new T.Vector3(0, 1, 0);
  return {
    object,
    update(
      edges: Connection[],
      position: (id: string) => T.Vector3 | undefined,
    ) {
      const visible = edges.filter(
        (edge) => position(edge.source) && position(edge.target),
      );
      const next = JSON.stringify(
        visible.map(
          ({ id, source, target, color, arrow, kind, technology }) => [
            id,
            source,
            target,
            color,
            arrow,
            kind,
            technology ?? null,
          ],
        ),
      );
      if (next !== signature) {
        disposeObject(object);
        object.clear();
        visuals = visible.map((edge) => {
          const color = edge.kind === "power" ? "#E48937" : edge.color;
          const pointCount = edge.kind === "wireless" ? 16 : 2;
          const line = new T.Line(
            new T.BufferGeometry().setFromPoints(
              Array.from({ length: pointCount }, () => new T.Vector3()),
            ),
            edge.kind === "data" || edge.kind === "control"
              ? new T.LineDashedMaterial({ color })
              : new T.LineBasicMaterial({ color }),
          );
          object.add(line);
          const twin =
            edge.kind === "mechanical"
              ? new T.Line(
                  new T.BufferGeometry().setFromPoints([
                    new T.Vector3(),
                    new T.Vector3(),
                  ]),
                  new T.LineBasicMaterial({ color }),
                )
              : undefined;
          if (twin) object.add(twin);
          const badge =
            edge.kind === "power" || edge.kind === "wireless"
              ? new T.Mesh(
                  new T.SphereGeometry(1, 10, 8),
                  new T.MeshBasicMaterial({
                    color: edge.kind === "power" ? "#E48937" : edge.color,
                  }),
                )
              : undefined;
          if (badge) {
            badge.userData.noPick = true;
            object.add(badge);
          }
          const label = edge.technology
            ? mediumLabel(
                edge.technology,
                edge.kind === "power" ? "#A8601B" : "#33506E",
              )
            : undefined;
          if (label) object.add(label);
          const arrow = edge.arrow
            ? new T.ArrowHelper(
                new T.Vector3(0, 1, 0),
                new T.Vector3(),
                1,
                color,
              )
            : undefined;
          if (arrow) object.add(arrow);
          return {
            edge,
            line,
            twin,
            badge,
            label,
            arrow,
            from: new T.Vector3(NaN, NaN, NaN),
            to: new T.Vector3(NaN, NaN, NaN),
          };
        });
        signature = next;
      }
      for (const visual of visuals) {
        const from = position(visual.edge.source)!,
          to = position(visual.edge.target)!;
        if (visual.from.equals(from) && visual.to.equals(to)) continue;
        visual.from.copy(from);
        visual.to.copy(to);
        direction.copy(to).sub(from);
        const rawLength = direction.length(),
          length = rawLength || 1;
        perpendicular.copy(direction).cross(up);
        if (perpendicular.lengthSq() < 1e-6) perpendicular.set(1, 0, 0);
        perpendicular.normalize();
        const points = visual.line.geometry.getAttribute(
          "position",
        ) as T.BufferAttribute;
        if (visual.edge.kind === "wireless") {
          for (let i = 0; i < points.count; i++) {
            const t = i / (points.count - 1),
              bow = Math.sin(Math.PI * t) * length * 0.14;
            points.setXYZ(
              i,
              from.x + direction.x * t + perpendicular.x * bow,
              from.y + direction.y * t + perpendicular.y * bow,
              from.z + direction.z * t + perpendicular.z * bow,
            );
          }
        } else {
          points.setXYZ(0, from.x, from.y, from.z);
          points.setXYZ(1, to.x, to.y, to.z);
        }
        points.needsUpdate = true;
        visual.line.geometry.computeBoundingSphere();
        const material = visual.line.material;
        if (material instanceof T.LineDashedMaterial) {
          material.dashSize =
            length * (visual.edge.kind === "data" ? 0.055 : 0.02) + 0.004;
          material.gapSize =
            length * (visual.edge.kind === "data" ? 0.04 : 0.05) + 0.004;
          visual.line.computeLineDistances();
        }
        if (visual.twin) {
          const offset = length * 0.014 + 0.004;
          const twinPoints = visual.twin.geometry.getAttribute(
            "position",
          ) as T.BufferAttribute;
          twinPoints.setXYZ(
            0,
            from.x + perpendicular.x * offset,
            from.y + perpendicular.y * offset,
            from.z + perpendicular.z * offset,
          );
          twinPoints.setXYZ(
            1,
            to.x + perpendicular.x * offset,
            to.y + perpendicular.y * offset,
            to.z + perpendicular.z * offset,
          );
          twinPoints.needsUpdate = true;
          visual.twin.geometry.computeBoundingSphere();
        }
        if (visual.badge) {
          const t = 0.5,
            bow =
              visual.edge.kind === "wireless"
                ? Math.sin(Math.PI * t) * length * 0.14
                : 0;
          visual.badge.position.set(
            from.x + direction.x * t + perpendicular.x * bow,
            from.y + direction.y * t + perpendicular.y * bow,
            from.z + direction.z * t + perpendicular.z * bow,
          );
          visual.badge.scale.setScalar(length * 0.016 + 0.003);
        }
        if (visual.label) {
          const t = 0.5,
            bow =
              visual.edge.kind === "wireless"
                ? Math.sin(Math.PI * t) * length * 0.14
                : 0;
          const height = length * 0.05 + 0.01;
          const image = (visual.label.material as T.SpriteMaterial).map!
            .image as { width: number; height: number };
          visual.label.position.set(
            from.x + direction.x * t + perpendicular.x * bow,
            from.y + direction.y * t + perpendicular.y * bow + height,
            from.z + direction.z * t + perpendicular.z * bow,
          );
          visual.label.scale.set(
            (height * image.width) / image.height,
            height,
            1,
          );
        }
        if (visual.arrow) {
          visual.arrow.visible = rawLength > 0.001;
          visual.arrow.position.copy(from);
          if (visual.arrow.visible) {
            visual.arrow.setDirection(direction.clone().normalize());
            visual.arrow.setLength(
              length,
              Math.min(0.16, length * 0.15),
              Math.min(0.09, length * 0.085),
            );
          }
        }
      }
    },
  };
}

export type StageCallbacks = {
  selectPart?: (selection: RobotPartSelection | null) => void;
  joint?: JointCallbacks;
  beforePointer: () => void;
  select: (id: string | null) => void;
  selectItems: (ids: readonly string[], additive: boolean) => void;
  begin: () => boolean;
  preview: (id: string, pose: Pose3D) => void;
  commit: () => void;
  cancel: () => void;
  failure: (message: string) => void;
  loading?: (loading: boolean) => void;
  collisions?: (findings: readonly CollisionFinding[]) => void;
  isolation?: (findingId: string | null) => void;
  materialRegions?: (regions: MaterialRegionMap) => void;
};
/** The concrete stage contract, shared by scene consumers and capture tools. */
export interface Stage {
  update(project: Project, ids: readonly string[], part?: RobotPartSelection | null, controlId?: string | null): void;
  getCollisionRoots(): Map<string, T.Group>;
  checkCollisions(): CollisionFinding[];
  setCollisionIsolation(finding: CollisionFinding | null): void;
  setCollisionBounds(show: boolean): void;
  focusCollision(finding: CollisionFinding): void;
  setSimulationActive(active: boolean): void;
  setCollisionChecking(enabled: boolean): void;
  fit(view?: "perspective" | "top" | "front" | "side"): void;
  screenshot(): Promise<void>;
  capturePng(): Promise<Blob>;
  ready(): Promise<void>;
  capturePresentationView(): PresentationView;
  applyPresentationView(view: PresentationView, durationMs?: number): void;
  getCanvas(): HTMLCanvasElement;
  setBoxSelectMode(enabled: boolean): void;
  setAutoRotate(enabled: boolean): void;
  setPresenting(active: boolean): void;
  setRecording(active: boolean): void;
  setExplosion(amount: number, mode?: ExplosionMode): void;
  setMode(mode: "translate" | "rotate" | "scale"): void;
  setGrid(show: boolean): void;
  dispose(): void;
}
export function createStage(
  host: HTMLDivElement,
  callbacks: StageCallbacks,
  models: Pick<ModelRepository, "load"> = browserModelRepository(),
): Stage {
  const scene = new T.Scene();
  scene.background = new T.Color("#eef3f7");
  const renderer = new T.WebGLRenderer({
    antialias: true,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  const room = new RoomEnvironment();
  const pmrem = new T.PMREMGenerator(renderer);
  const studio = pmrem.fromScene(room, 0.04);
  scene.environment = studio.texture;
  scene.environmentIntensity = 0.75;
  room.dispose();
  pmrem.dispose();
  renderer.domElement.setAttribute("aria-label", "Interactive 3D scene");
  renderer.domElement.setAttribute("role", "application");
  renderer.domElement.tabIndex = 0;
  host.appendChild(renderer.domElement);
  const camera = new T.PerspectiveCamera(40, 1, 0.001, 20000);
  camera.position.set(7, 5, 8);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.09;
  orbit.target.set(0, 0.7, 0);
  orbit.minDistance = 0.005;
  orbit.maxDistance = 10000;
  orbit.maxPolarAngle = Math.PI * 0.49;
  const transform = new TransformControls(camera, renderer.domElement);
  const helper = transform.getHelper();
  scene.add(helper);
  transform.setSize(0.8);
  scene.add(new T.HemisphereLight("#ffffff", "#748493", 1.3));
  const key = new T.DirectionalLight("#fff8ec", 2.6);
  key.position.set(-3, 7, -4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -10;
  key.shadow.camera.right = 10;
  key.shadow.camera.top = 10;
  key.shadow.camera.bottom = -10;
  key.shadow.normalBias = 0.04;
  scene.add(key);
  const floor = new T.Mesh(
    new T.PlaneGeometry(200, 200),
    new T.ShadowMaterial({ opacity: 0.13 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.002;
  floor.receiveShadow = true;
  scene.add(floor);
  const grid = new T.GridHelper(30, 60, "#a9becf", "#d9e3eb");
  grid.position.y = -0.001;
  scene.add(grid);
  const selectionBox = new T.Box3Helper(new T.Box3(), new T.Color("#246bce"));
  scene.add(selectionBox);
  selectionBox.visible = false;
  const collisionInspector = new CollisionInspector(scene);
  const collisionLayer = collisionInspector.object;
  let collisionChecking = false,
    collisionsDirty = true,
    collisionSignature = "";
  let collisionResults: CollisionFinding[] = [];
  let simulationActive = false;
  const authoredModels = new AuthoredModelLibrary();
  const customModels = new CustomModelLibrary(models);
  const pendingModels = new Set<Promise<void>>();
  const explosion = new ExplosionLayout();
  let explosionAmount = 0;
  let explosionMode: ExplosionMode = "materials";
  let recording = false;
  let presenting = false;
  let autoRotate = false;
  let boxSelectMode = false,
    spaceOrbit = false,
    jointGestureActive = false,
    marqueeProjectId: string | undefined;
  type MarqueeGesture = {
    pointer: number;
    start: { x: number; y: number };
    current: { x: number; y: number };
    additive: boolean;
    active: boolean;
  };
  let marquee: MarqueeGesture | null = null;
  const viewTransition = new PresentationTransition();
  let backgroundTimer: ReturnType<typeof setInterval> | undefined;
  const nodes = new Map<string, { object: T.Group; signature: string }>();
  const stageMaterials = new StageMaterials();
  let materialRegionsSignature = "";
  const connections = createConnectionLayer();
  scene.add(connections.object);
  let partSelection: RobotPartSelection | null = null,
    activeControlId: string | null = null;
  // A live joint drag must block marquee starts; the stage observes the
  // gesture callbacks instead of reaching into the controls' internals.
  const jointCallbacks: JointCallbacks = callbacks.joint
    ? {
        begin: (itemId, controlId) => {
          const allowed = callbacks.joint!.begin(itemId, controlId);
          if (allowed) jointGestureActive = true;
          return allowed;
        },
        preview: (value) => callbacks.joint!.preview(value),
        commit: () => {
          jointGestureActive = false;
          callbacks.joint!.commit();
        },
        cancel: () => {
          jointGestureActive = false;
          callbacks.joint!.cancel();
        },
      }
    : { begin: () => false, preview: () => {}, commit: () => {}, cancel: () => {} };
  const jointControls = createRobotJointControls(
    scene,
    camera,
    renderer.domElement,
    jointCallbacks,
    (enabled) => {
      orbit.enabled = enabled;
    },
  );
  let project: Project,
    selectedIds: readonly string[] = [],
    raf = 0,
    disposed = false,
    dragged = false,
    dragId: string | null = null;
  const resize = () => {
    cancelMarquee();
    const w = Math.max(host.clientWidth, 1),
      h = Math.max(host.clientHeight, 1);
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  function applyPose(object: T.Object3D, p: Pose3D) {
    object.position.set(p.x, p.y, p.z);
    object.rotation.set(
      T.MathUtils.degToRad(p.rx),
      T.MathUtils.degToRad(p.ry),
      T.MathUtils.degToRad(p.rz),
    );
    object.scale.setScalar(p.scale);
  }
  function currentPose(object: T.Object3D): Pose3D {
    return {
      x: object.position.x,
      y: object.position.y,
      z: object.position.z,
      rx: T.MathUtils.radToDeg(object.rotation.x),
      ry: T.MathUtils.radToDeg(object.rotation.y),
      rz: T.MathUtils.radToDeg(object.rotation.z),
      scale:
        transform.getMode() === "scale" && transform.axis === "Y"
          ? object.scale.y
          : transform.getMode() === "scale" && transform.axis === "Z"
            ? object.scale.z
            : object.scale.x,
    };
  }
  transform.addEventListener("mouseDown", () => {
    viewTransition.cancel();
    if (!callbacks.begin()) {
      // Another pointer owns a live preview; abort this gizmo drag in place.
      transform.reset();
      transform.dragging = false;
      return;
    }
    dragged = true;
    dragId = selectedIds.length === 1 ? selectedIds[0] : null;
    orbit.enabled = false;
  });
  transform.addEventListener("objectChange", () => {
    if (dragId && transform.object)
      callbacks.preview(dragId, currentPose(transform.object));
  });
  transform.addEventListener("mouseUp", () => {
    if (dragId) callbacks.commit();
    dragId = null;
    orbit.enabled = true;
  });
  const cancelViewTransition = () => viewTransition.cancel();
  orbit.addEventListener("start", cancelViewTransition);
  const hoverLabel = document.createElement("div");
  hoverLabel.className = "robot-hover-label";
  hoverLabel.hidden = true;
  host.appendChild(hoverLabel);
  const hoverBox = new T.Box3Helper(new T.Box3(), new T.Color("#8eaac2"));
  hoverBox.visible = false;
  scene.add(hoverBox);
  const hover = (e: PointerEvent) => {
    if (dragged || dragId || presenting || recording) {
      hoverLabel.hidden = true;
      hoverBox.visible = false;
      return;
    }
    const r = renderer.domElement.getBoundingClientRect(),
      ray = new T.Raycaster();
    ray.setFromCamera(
      new T.Vector2(
        ((e.clientX - r.left) / r.width) * 2 - 1,
        (-(e.clientY - r.top) / r.height) * 2 + 1,
      ),
      camera,
    );
    const hit = ray
      .intersectObjects(
        [...nodes.values()].map((n) => n.object),
        true,
      )
      .find((h) => !h.object.userData.noPick);
    const id = hit?.object.userData.robotPartId,
      itemId = hit?.object.userData.itemId;
    const item = project?.items.find((i) => i.id === itemId);
    const part =
      item?.kind === "component"
        ? robotAssembly(item.asset)?.parts.find((p) => p.id === id)
        : undefined;
    hoverLabel.hidden = !part;
    hoverBox.visible = !!part;
    if (part) {
      hoverLabel.textContent = part.label;
      hoverLabel.style.left =
        Math.min(e.clientX - r.left + 12, r.width - 160) + "px";
      hoverLabel.style.top = Math.max(4, e.clientY - r.top - 28) + "px";
      const root = nodes.get(itemId)!.object,
        object = robotPartObject(root, id)!;
      hoverBox.box.copy(modelBounds(object));
    }
  };
  const leave = () => {
    hoverLabel.hidden = true;
    hoverBox.visible = false;
  };
  renderer.domElement.addEventListener("pointermove", hover);
  renderer.domElement.addEventListener("pointerleave", leave);
  const pointerDown = (e: PointerEvent) => {
    viewTransition.cancel();
    callbacks.beforePointer();
    start = { x: e.clientX, y: e.clientY };
    dragged = false;
  };
  let start = { x: 0, y: 0 };
  function raycastHit(x: number, y: number) {
    const r = renderer.domElement.getBoundingClientRect();
    const ray = new T.Raycaster();
    ray.setFromCamera(
      new T.Vector2(
        ((x - r.left) / r.width) * 2 - 1,
        (-(y - r.top) / r.height) * 2 + 1,
      ),
      camera,
    );
    return ray
      .intersectObjects(
        [...nodes.values()].map((n) => n.object),
        true,
      )
      .find((h) => !h.object.userData.noPick);
  }
  const pointerUp = (e: PointerEvent) => {
    if (
      dragged ||
      Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4 ||
      e.button !== 0
    )
      return;
    const hit = raycastHit(e.clientX, e.clientY);
    const partId = hit?.object.userData.robotPartId,
      itemId = hit?.object.userData.itemId;
    if (partId && itemId && callbacks.selectPart)
      callbacks.selectPart({ itemId, partId });
    else callbacks.select(itemId ?? null);
  };
  // Capture observes movement before controls handle the same pointer event.
  renderer.domElement.addEventListener("pointerdown", pointerDown, true);
  renderer.domElement.addEventListener("pointerup", pointerUp);
  // Rectangle selection over whole assets. These listeners sit on the host in
  // the capture phase, ahead of every canvas listener, so a marquee pointer
  // never reaches OrbitControls, the transform gizmo or the joint controls.
  const marqueeElement = document.createElement("div");
  marqueeElement.className = "spatial-marquee";
  marqueeElement.hidden = true;
  host.appendChild(marqueeElement);
  // jsdom MouseEvents carry no pointerId; one coercion keeps owner checks exact.
  const pointerOf = (e: PointerEvent) => e.pointerId ?? 0;
  function drawMarquee(gesture: MarqueeGesture) {
    const hostRect = host.getBoundingClientRect();
    const rectangle = selectionBounds(gesture.start, gesture.current);
    marqueeElement.style.left = `${rectangle.x - hostRect.left}px`;
    marqueeElement.style.top = `${rectangle.y - hostRect.top}px`;
    marqueeElement.style.width = `${rectangle.width}px`;
    marqueeElement.style.height = `${rectangle.height}px`;
  }
  function marqueeClick(gesture: MarqueeGesture) {
    const hit = raycastHit(gesture.current.x, gesture.current.y);
    const partId = hit?.object.userData.robotPartId,
      itemId = hit?.object.userData.itemId;
    if (!boxSelectMode) {
      if (partId && itemId && callbacks.selectPart)
        callbacks.selectPart({ itemId, partId });
      else callbacks.select(itemId ?? null);
      return;
    }
    // Box mode picks the whole asset; body parts stay clickable outside it.
    callbacks.select(itemId ?? null);
  }
  function finishMarquee(gesture: MarqueeGesture, complete: boolean) {
    marquee = null;
    marqueeElement.hidden = true;
    if (
      typeof host.releasePointerCapture === "function" &&
      host.hasPointerCapture?.(gesture.pointer)
    ) {
      try {
        host.releasePointerCapture(gesture.pointer);
      } catch {
        // The pointer is already gone; owner checks kept the gesture exact.
      }
    }
    // The marquee held only transient ownership; releasing it first lets the
    // editor accept the resulting selection.
    callbacks.cancel();
    if (!complete) return;
    if (!gesture.active) {
      marqueeClick(gesture);
      return;
    }
    const r = renderer.domElement.getBoundingClientRect();
    callbacks.selectItems(
      marqueeSelection(
        collisionRoots(),
        camera,
        { left: r.left, top: r.top, width: r.width, height: r.height },
        selectionBounds(gesture.start, gesture.current),
      ),
      gesture.additive,
    );
  }
  function cancelMarquee() {
    if (marquee) finishMarquee(marquee, false);
  }
  const marqueeDown = (e: PointerEvent) => {
    if (marquee) {
      e.stopPropagation();
      return;
    }
    if (
      e.button !== 0 ||
      e.isPrimary === false ||
      (!boxSelectMode && !e.shiftKey) ||
      (boxSelectMode && spaceOrbit) ||
      simulationActive ||
      explosionAmount > 0 ||
      presenting ||
      recording ||
      dragId ||
      jointGestureActive
    )
      return;
    e.stopPropagation();
    viewTransition.cancel();
    callbacks.beforePointer();
    if (!callbacks.begin()) {
      // Another pointer already owns a live preview; consume the event so it
      // cannot orbit or drag geometry under that gesture.
      return;
    }
    marquee = {
      pointer: pointerOf(e),
      start: { x: e.clientX, y: e.clientY },
      current: { x: e.clientX, y: e.clientY },
      additive: e.shiftKey,
      active: false,
    };
    if (typeof host.setPointerCapture === "function") {
      try {
        host.setPointerCapture(marquee.pointer);
      } catch {
        // Capture is an optimisation; owner checks keep the gesture exact.
      }
    }
  };
  const marqueeMove = (e: PointerEvent) => {
    const gesture = marquee;
    if (!gesture) return;
    e.stopPropagation();
    if (gesture.pointer !== pointerOf(e)) return;
    gesture.current = { x: e.clientX, y: e.clientY };
    if (
      !gesture.active &&
      Math.hypot(
        gesture.current.x - gesture.start.x,
        gesture.current.y - gesture.start.y,
      ) >= 4
    ) {
      gesture.active = true;
      marqueeElement.hidden = false;
    }
    if (gesture.active) drawMarquee(gesture);
  };
  const marqueeUp = (e: PointerEvent) => {
    const gesture = marquee;
    if (!gesture) return;
    e.stopPropagation();
    if (gesture.pointer !== pointerOf(e)) return;
    gesture.current = { x: e.clientX, y: e.clientY };
    gesture.active ||= Math.hypot(
      gesture.current.x - gesture.start.x,
      gesture.current.y - gesture.start.y,
    ) >= 4;
    finishMarquee(gesture, true);
  };
  const marqueeLost = (e: PointerEvent) => {
    if (!marquee) return;
    e.stopPropagation();
    if (marquee.pointer === pointerOf(e)) cancelMarquee();
  };
  const spaceDown = (e: KeyboardEvent) => {
    if (e.key !== " " || e.repeat || !boxSelectMode || marquee) return;
    if (
      e.target instanceof Element &&
      e.target.closest("input, textarea, select, [contenteditable]")
    )
      return;
    spaceOrbit = true;
    if (e.target === renderer.domElement) e.preventDefault();
  };
  const spaceUp = (e: KeyboardEvent) => {
    if (e.key !== " ") return;
    spaceOrbit = false;
  };
  host.addEventListener("pointerdown", marqueeDown, true);
  host.addEventListener("pointermove", marqueeMove, true);
  host.addEventListener("pointerup", marqueeUp, true);
  host.addEventListener("pointercancel", marqueeLost, true);
  host.addEventListener("lostpointercapture", marqueeLost, true);
  window.addEventListener("keydown", spaceDown);
  window.addEventListener("keyup", spaceUp);
  function cancel() {
    cancelMarquee();
    jointControls.cancel();
    viewTransition.cancel();
    if (dragId) {
      transform.reset();
      callbacks.cancel();
      dragId = null;
      transform.detach();
      orbit.enabled = true;
    }
  }
  const keydown = (e: KeyboardEvent) => {
    if (e.key === "Escape") cancel();
  };
  const lost = () => {
    // Losing focus cancels edits, but a recorded presentation continues.
    spaceOrbit = false;
    if (dragId || marquee) cancel();
  };
  const contextLost = (e: Event) => {
    e.preventDefault();
    cancel();
    callbacks.failure(
      "The 3D graphics context was lost. Your concept is safe. Return to 2D or reload to retry.",
    );
  };
  renderer.domElement.addEventListener("pointercancel", lost);
  renderer.domElement.addEventListener("webglcontextlost", contextLost);
  window.addEventListener("keydown", keydown);
  window.addEventListener("blur", lost);
  function coverage(item: Item, g: T.Group) {
    if (item.kind !== "component" || !item.coverage?.visible) return;
    const c = item.coverage,
      r = c.radius / 100,
      angle = T.MathUtils.degToRad(
        fullCircleCoverage(item.asset) ? 360 : c.angle,
      );
    const disc = new T.Mesh(
      new T.CircleGeometry(r, 72, -Math.PI / 2 - angle / 2, angle),
      new T.MeshBasicMaterial({
        color: item.color,
        transparent: true,
        opacity: 0.09,
        side: T.DoubleSide,
        depthWrite: false,
      }),
    );
    disc.rotation.x = Math.PI / 2;
    disc.position.y = -0.02;
    disc.userData.noPick = true;
    disc.userData.explosionExclude = true;
    g.add(disc);
  }
  function update(
    p: Project,
    ids: readonly string[],
    part: RobotPartSelection | null = null,
    controlId: string | null = null,
  ) {
    partSelection = part;
    activeControlId = controlId;
    if (marqueeProjectId !== p.id) {
      marqueeProjectId = p.id;
      cancelMarquee();
    }
    if (explosionAmount > 0) explosion.restore();
    project = p;
    const style = p.visualStyle ?? "realistic";
    scene.environmentIntensity =
      style === "realistic" ? 0.75 : style === "stylized" ? 0.35 : 0.12;
    scene.background = new T.Color(style === "cad" ? "#edf2f5" : "#eef3f7");
    selectedIds = ids;
    const items = allItems(p).filter((i) => i.kind !== "note");
    const itemIds = new Set(items.map((i) => i.id));
    for (const [id, node] of nodes)
      if (!itemIds.has(id)) {
        if (transform.object === node.object) transform.detach();
        scene.remove(node.object);
        stageMaterials.invalidate(node.object);
        disposeObject(node.object);
        nodes.delete(id);
      }
    for (const item of items) {
      const signature = JSON.stringify([
        style,
        item.asset,
        item.color,
        item.kind === "component" ? item.coverage : null,
        item.asset === "custom" ? (item.customModelId ?? null) : null,
      ]);
      let node = nodes.get(item.id);
      if (!node || node.signature !== signature) {
        if (node) {
          if (transform.object === node.object) transform.detach();
          scene.remove(node.object);
          stageMaterials.invalidate(node.object);
          disposeObject(node.object);
        }
        // Keep a stable transform root while the preview is replaced.
        const object = new T.Group();
        object.userData.simulationGeometry =
          item.asset === "custom"
            ? customModels.available(item.customModelId)
              ? "pending"
              : "missing"
            : "illustrative";
        const preview =
          item.kind === "vehicle"
            ? vehicleModel(item.asset, item.color, style)
            : componentModel(item.asset, item.color, style);
        object.add(preview);
        object.traverse((o) => {
          o.userData.itemId = item.id;
        });
        coverage(item, object);
        node = { object, signature };
        nodes.set(item.id, node);
        scene.add(object);
        if (authoredModels.has(item.asset)) {
          const requestedNode = node;
          const isCurrent = () =>
            !disposed && nodes.get(item.id) === requestedNode;
          const pending = authoredModels
            .load(item.asset, item.color, style, isCurrent)
            .then((model) => {
              if (!model) return;
              // A style/asset edit or deletion may arrive between promise continuations.
              if (!isCurrent()) {
                disposeObject(model);
                return;
              }
              model.traverse((child) => {
                child.userData.itemId = item.id;
              });
              if (explosionAmount > 0) explosion.restore();
              stageMaterials.invalidate(object);
              for (const child of [...object.children]) {
                object.remove(child);
                disposeObject(child);
              }
              object.add(model);
              coverage(item, object);
              applyItemMaterials(item.id);
              reportMaterialRegions();
              // Placement stays on the stable root, including an in-progress drag.
              capturePresentation();
            })
            .finally(() => {
              pendingModels.delete(pending);
              if (!disposed) callbacks.loading?.(pendingModels.size > 0);
            });
          pendingModels.add(pending);
          callbacks.loading?.(true);
        }
        const customId = item.asset === "custom" ? item.customModelId : null;
        if (customId && customModels.available(customId)) {
          const requestedNode = node;
          const isCurrent = () =>
            !disposed && nodes.get(item.id) === requestedNode;
          const pending = customModels
            .load(
              customId,
              item.kind === "vehicle" ? "vehicle" : "component",
              item.color,
              style,
              isCurrent,
            )
            .then((model) => {
              if (!model) {
                if (isCurrent()) object.userData.simulationGeometry = "missing";
                return;
              }
              if (!isCurrent()) {
                disposeObject(model);
                return;
              }
              model.traverse((child) => {
                child.userData.itemId = item.id;
              });
              if (explosionAmount > 0) explosion.restore();
              stageMaterials.invalidate(object);
              for (const child of [...object.children]) {
                object.remove(child);
                disposeObject(child);
              }
              object.add(model);
              object.userData.simulationGeometry = "uploaded";
              coverage(item, object);
              applyItemMaterials(item.id);
              reportMaterialRegions();
              capturePresentation();
            })
            .finally(() => {
              pendingModels.delete(pending);
              if (!disposed) callbacks.loading?.(pendingModels.size > 0);
            });
          pendingModels.add(pending);
          callbacks.loading?.(true);
        }
      }
      if (item.kind === "component") {
        const rig = robotAssembly(item.asset);
        if (rig) applyRobotPose(node.object, rig, item.articulation);
      }
      applyPose(node.object, poseFor(item, p));
      stageMaterials.apply(
        node.object,
        item.materials,
        style,
        item.kind === "component" ? item.partMaterials : undefined,
      );
    }
    reportMaterialRegions();
    capturePresentation();
  }
  function applyItemMaterials(itemId: string) {
    const node = nodes.get(itemId);
    if (!node || !project) return;
    const item = allItems(project).find((i) => i.id === itemId);
    if (!item || item.kind === "note") return;
    stageMaterials.apply(
      node.object,
      item.materials,
      project.visualStyle ?? "realistic",
      item.kind === "component" ? item.partMaterials : undefined,
    );
  }
  function reportMaterialRegions() {
    if (!callbacks.materialRegions) return;
    const regions: Record<string, readonly MaterialRegion[]> = {};
    for (const id of selectedIds) {
      const node = nodes.get(id);
      if (!node) continue;
      const root = stageMaterials.regionsOf(node.object);
      // The selected part's regions ride along tagged with partId so the UI
      // can scope forms; untagged entries remain the whole-asset report.
      const part =
        partSelection?.itemId === id ? partSelection.partId : undefined;
      regions[id] =
        part === undefined
          ? root
          : [...root, ...stageMaterials.regionsOf(node.object, part)];
    }
    const signature = JSON.stringify(regions);
    if (signature === materialRegionsSignature) return;
    materialRegionsSignature = signature;
    callbacks.materialRegions(regions);
  }
  function capturePresentation() {
    collisionsDirty = true;
    if (simulationActive) {
      refreshSelection();
      refreshConnections();
    } else {
      explosion.capture([...nodes.values()].map((node) => node.object));
      applyPresentation();
    }
  }
  function applyPresentation() {
    explosion.apply(explosionAmount, explosionMode);
    refreshSelection();
    refreshConnections();
  }
  function collisionRoots() {
    return new Map([...nodes].map(([id, node]) => [id, node.object] as const));
  }
  function setCollisionIsolation(finding: CollisionFinding | null) {
    collisionInspector.isolated = finding;
    collisionInspector.applyIsolation(collisionRoots());
    connections.object.visible = !collisionInspector.isolated;
    collisionsDirty = true;
    callbacks.isolation?.(collisionInspector.isolated?.id ?? null);
    refreshCollisions();
    refreshSelection();
  }
  function refreshCollisions(force = false): CollisionFinding[] {
    collisionLayer.visible =
      collisionChecking && !explosionAmount && !recording && !presenting;
    if (
      !project ||
      explosionAmount ||
      recording ||
      presenting ||
      (!force && !collisionLayer.visible) ||
      !collisionsDirty
    )
      return collisionResults;
    collisionsDirty = false;
    const roots = collisionRoots();
    const snapshot = inspectCollisions(project, roots);
    const findings = snapshot.findings;
    collisionResults = findings;
    const isolatedId = collisionInspector.isolated?.id;
    collisionInspector.update(roots, snapshot);
    connections.object.visible = !collisionInspector.isolated;
    if (isolatedId && !collisionInspector.isolated) {
      callbacks.isolation?.(null);
      refreshSelection();
    }
    const signature = JSON.stringify(
      findings.map((finding) => [finding.id, finding.a.label, finding.b.label]),
    );
    if (signature !== collisionSignature) {
      collisionSignature = signature;
      callbacks.collisions?.(findings);
    }
    return findings;
  }
  function refreshConnections() {
    if (!project) return;
    connections.update(
      project.connections,
      (id) => nodes.get(id)?.object.position,
    );
  }
  function refreshSelection() {
    if (!project) return;
    leave();
    // Group expansion or notes can leave ids without rendered nodes; the
    // highlight unions every visible root it can, primary or not.
    const selectedNodes = selectedIds.flatMap((id) => {
      const node = nodes.get(id);
      if (!node) return [];
      const bounds = modelBounds(node.object, camera.layers);
      return bounds.isEmpty() ? [] : [{ id, node, bounds }];
    });
    const single =
      selectedIds.length === 1 && selectedNodes.length === 1
        ? selectedNodes[0]
        : undefined;
    const selectedItem = single
      ? allItems(project).find((i) => i.id === single.id)
      : undefined;
    if (selectedNodes.length) {
      const partObject =
        single && partSelection?.itemId === single.id
          ? robotPartObject(single.node.object, partSelection.partId)
          : undefined;
      if (partObject) selectionBox.box.copy(modelBounds(partObject, camera.layers));
      else {
        const union = new T.Box3();
        for (const { bounds } of selectedNodes) union.union(bounds);
        selectionBox.box.copy(union);
      }
      selectionBox.visible = !recording && !presenting;
      if (
        single &&
        !partSelection &&
        !recording &&
        !presenting &&
        !explosionAmount &&
        !simulationActive &&
        !selectedItem?.locked &&
        transform.object !== single.node.object
      )
        transform.attach(single.node.object);
      // A multi-selection never keeps a primary-only transform gizmo.
      if (
        !single ||
        partSelection ||
        recording ||
        presenting ||
        simulationActive ||
        explosionAmount > 0 ||
        selectedItem?.locked
      )
        transform.detach();
    } else {
      selectionBox.visible = false;
      transform.detach();
    }
    const rig =
      selectedItem?.kind === "component"
        ? robotAssembly(selectedItem.asset)
        : undefined;
    const control = rig?.controls.find((c) => c.id === activeControlId);
    const part = rig?.parts.find((p) => p.id === partSelection?.partId);
    if (
      single &&
      selectedItem?.kind === "component" &&
      rig &&
      control &&
      part?.drives.some((d) => d.controlId === control.id) &&
      !selectedItem.locked &&
      !recording &&
      !presenting &&
      !simulationActive &&
      !explosionAmount
    ) {
      const frame = evaluateRobot(rig, selectedItem.articulation).controls.get(
        control.id,
      )!;
      const origin = new T.Vector3(...frame.frame.position).applyMatrix4(
        single.node.object.matrixWorld,
      );
      const axis = new T.Vector3(...frame.axis)
        .applyQuaternion(new T.Quaternion(...frame.frame.rotation))
        .transformDirection(single.node.object.matrixWorld);
      const size = modelBounds(single.node.object)
        .getSize(new T.Vector3())
        .length();
      jointControls.update({
        itemId: selectedItem.id,
        controlId: control.id,
        unit: control.unit,
        value: selectedItem.articulation?.values[control.id] ?? control.neutral,
        min: control.min,
        max: control.max,
        origin,
        axis,
        radius: Math.max(0.035, Math.min(0.3, size * 0.13)),
        scale: single.node.object.scale.x,
        gain: part.drives.find((d) => d.controlId === control.id)!.gain,
      });
    } else jointControls.update(null);
  }
  function fit(view: "perspective" | "top" | "front" | "side" = "perspective") {
    cancel();
    const b = new T.Box3();
    for (const node of nodes.values()) b.union(modelBounds(node.object));
    if (b.isEmpty()) {
      b.min.set(-3, 0, -3);
      b.max.set(3, 2, 3);
    }
    const center = b.getCenter(new T.Vector3()),
      size = b.getSize(new T.Vector3());
    const distance = fitSceneDistance(size, camera.fov, camera.aspect);
    // Millimetre hardware needs contact shadows scaled to its scene, too.
    key.shadow.normalBias = Math.min(
      0.04,
      Math.max(size.x, size.y, size.z) * 0.002,
    );
    orbit.target.copy(center);
    const direction =
      view === "top"
        ? new T.Vector3(0, 1, 0.001)
        : view === "front"
          ? new T.Vector3(0, 0.1, -1)
          : view === "side"
            ? new T.Vector3(1, 0.1, 0)
            : new T.Vector3(1, 0.55, -1);
    camera.position
      .copy(center)
      .addScaledVector(direction.normalize(), distance);
    orbit.update();
  }
  async function ready() {
    // Exports include the finished models even when clicked during initial loading.
    while (pendingModels.size && !disposed)
      await Promise.all([...pendingModels]);
    if (disposed) throw Error("The 3D workspace has closed.");
  }
  async function capturePng(): Promise<Blob> {
    await ready();
    const oldHelper = helper.visible,
      oldSelection = selectionBox.visible,
      oldGrid = grid.visible,
      oldCollisions = collisionLayer.visible,
      oldConnections = connections.object.visible,
      oldJointHandle = jointControls.setVisible(false);
    collisionInspector.restoreIsolation();
    leave();
    let blob: Blob;
    try {
      helper.visible = false;
      selectionBox.visible = false;
      grid.visible = false;
      collisionLayer.visible = false;
      connections.object.visible = true;
      renderer.render(scene, camera);
      blob = await new Promise<Blob>((resolve, reject) =>
        renderer.domElement.toBlob(
          (value) =>
            value
              ? resolve(value)
              : reject(Error("Could not capture the 3D image.")),
          "image/png",
        ),
      );
    } finally {
      helper.visible = oldHelper;
      selectionBox.visible = oldSelection;
      grid.visible = oldGrid;
      collisionLayer.visible = oldCollisions;
      jointControls.setVisible(oldJointHandle);
      collisionInspector.applyIsolation(collisionRoots());
      connections.object.visible = oldConnections;
    }
    return blob;
  }
  async function screenshot() {
    const blob = await capturePng();
    const { downloadBlob, safeFilename } = await import("../export/export");
    downloadBlob(blob, `${safeFilename(project.name)}-3D.png`);
  }
  function capturePresentationView(): PresentationView {
    return {
      camera: {
        position: camera.position.toArray(),
        target: orbit.target.toArray(),
      },
      explosion: { amount: explosionAmount, mode: explosionMode },
      grid: grid.visible,
      orbit: autoRotate,
    };
  }
  function applyViewFrame(view: PresentationView) {
    camera.position.fromArray(view.camera.position);
    orbit.target.fromArray(view.camera.target);
    camera.lookAt(orbit.target);
    explosionAmount = normalizedExplosion(view.explosion.amount);
    explosionMode = view.explosion.mode;
    grid.visible = view.grid;
    autoRotate = view.orbit;
    applyPresentation();
  }
  function applyPresentationView(view: PresentationView, durationMs = 700) {
    if (disposed) return;
    cancel();
    const from = capturePresentationView();
    // Flush OrbitControls' pending damping without changing the captured start.
    orbit.autoRotate = false;
    orbit.enableDamping = false;
    orbit.update(0);
    orbit.enableDamping = true;
    camera.position.fromArray(from.camera.position);
    orbit.target.fromArray(from.camera.target);
    if (!explosionAmount)
      explosion.capture([...nodes.values()].map((node) => node.object));
    const time = performance.now();
    viewTransition.start(from, view, time, durationMs);
    applyViewFrame(viewTransition.sample(time)!);
    renderer.render(scene, camera);
  }
  let previousFrame: number | undefined;
  function renderFrame(time = performance.now()) {
    if (disposed) return;
    const delta =
      previousFrame === undefined
        ? 0
        : Math.min((time - previousFrame) / 1000, 0.1);
    previousFrame = time;
    const view = viewTransition.sample(time);
    orbit.autoRotate = autoRotate && !dragId && !view;
    if (view) applyViewFrame(view);
    else orbit.update(delta);
    refreshCollisions();
    renderer.render(scene, camera);
  }
  function animate(time = performance.now()) {
    if (disposed) return;
    renderFrame(time);
    raf = requestAnimationFrame(animate);
  }
  animate();
  return {
    update,
    getCollisionRoots: collisionRoots,
    checkCollisions: () => refreshCollisions(true),
    setCollisionIsolation,
    setCollisionBounds(show: boolean) {
      collisionInspector.showBounds = show;
      collisionsDirty = true;
      refreshCollisions();
    },
    focusCollision(finding: CollisionFinding) {
      if (!project || disposed) return;
      cancel();
      const bounds = collisionPairBounds(finding, collisionRoots());
      if (bounds.isEmpty()) return;
      const center = bounds.getCenter(new T.Vector3());
      const direction = camera.position.clone().sub(orbit.target);
      if (direction.lengthSq() < 1e-12) direction.set(1, 0.55, -1);
      const distance = fitSceneDistance(
        bounds.getSize(new T.Vector3()),
        camera.fov,
        camera.aspect,
      );
      orbit.target.copy(center);
      camera.position
        .copy(center)
        .addScaledVector(direction.normalize(), distance);
      orbit.update();
    },
    setSimulationActive(active: boolean) {
      if (disposed) return;
      if (active && (explosionAmount || recording || presenting))
        throw Error(
          "Reassemble and stop presentation or recording before simulation.",
        );
      if (active) cancel();
      simulationActive = active;
      refreshSelection();
      if (!active && project) capturePresentation();
    },
    setCollisionChecking(enabled: boolean) {
      collisionChecking = enabled;
      collisionsDirty = true;
      if (!enabled) {
        collisionSignature = "";
        setCollisionIsolation(null);
        callbacks.collisions?.([]);
      }
      refreshCollisions();
    },
    fit,
    screenshot,
    capturePng,
    ready,
    capturePresentationView,
    applyPresentationView,
    getCanvas: () => renderer.domElement,
    setBoxSelectMode(enabled: boolean) {
      if (enabled === boxSelectMode) return;
      cancelMarquee();
      boxSelectMode = enabled;
      spaceOrbit = false;
    },
    setAutoRotate: (enabled: boolean) => {
      if (enabled !== autoRotate) viewTransition.cancel();
      autoRotate = enabled;
      orbit.autoRotate = enabled && !dragId;
    },
    setPresenting: (active: boolean) => {
      if (disposed) return;
      if (active && dragId) cancel();
      if (active) {
        cancelMarquee();
        setCollisionIsolation(null);
      }
      presenting = active;
      refreshSelection();
      refreshCollisions();
      renderer.render(scene, camera);
    },
    setRecording: (active: boolean) => {
      if (disposed) return;
      if (active && dragId) cancel();
      if (active) {
        cancelMarquee();
        setCollisionIsolation(null);
      }
      recording = active;
      clearInterval(backgroundTimer);
      backgroundTimer = active
        ? setInterval(() => {
            // RAF is suspended in background tabs; keep the canvas stream alive.
            if (document.hidden) renderFrame();
          }, 1000 / 30)
        : undefined;
      refreshSelection();
      refreshCollisions();
      // Flush overlay changes before captureStream records its first frame.
      renderer.render(scene, camera);
    },
    setExplosion: (amount: number, mode: ExplosionMode = explosionMode) => {
      const next = normalizedExplosion(amount);
      if (next === explosionAmount && mode === explosionMode) return;
      if (next > 0) setCollisionIsolation(null);
      viewTransition.cancel();
      if (dragId) cancel();
      cancelMarquee();
      // Capture a completed gizmo edit before first entering presentation mode.
      if (!explosionAmount)
        explosion.capture([...nodes.values()].map((node) => node.object));
      explosionAmount = next;
      explosionMode = mode;
      applyPresentation();
    },
    setMode: (m: "translate" | "rotate" | "scale") => {
      cancel();
      transform.setMode(m);
    },
    setGrid: (show: boolean) => {
      viewTransition.cancel();
      grid.visible = show;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      materialRegionsSignature = "";
      callbacks.materialRegions?.({});
      authoredModels.dispose();
      customModels.dispose();
      cancelAnimationFrame(raf);
      clearInterval(backgroundTimer);
      observer.disconnect();
      cancel();
      collisionInspector.dispose();
      orbit.removeEventListener("start", cancelViewTransition);
      orbit.dispose();
      jointControls.dispose();
      transform.dispose();
      scene.traverse((o) => {
        if ((o as T.Light).isLight) (o as T.DirectionalLight).shadow?.dispose();
      });
      for (const node of nodes.values()) stageMaterials.invalidate(node.object);
      disposeObject(scene);
      studio.dispose();
      scene.environment = null;
      renderer.dispose();
      renderer.domElement.removeEventListener("pointerdown", pointerDown, true);
      renderer.domElement.removeEventListener("pointerup", pointerUp);
      renderer.domElement.removeEventListener("pointercancel", lost);
      renderer.domElement.removeEventListener("webglcontextlost", contextLost);
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("blur", lost);
      window.removeEventListener("keydown", spaceDown);
      window.removeEventListener("keyup", spaceUp);
      host.removeEventListener("pointerdown", marqueeDown, true);
      host.removeEventListener("pointermove", marqueeMove, true);
      host.removeEventListener("pointerup", marqueeUp, true);
      host.removeEventListener("pointercancel", marqueeLost, true);
      host.removeEventListener("lostpointercapture", marqueeLost, true);
      renderer.domElement.removeEventListener("pointermove", hover);
      renderer.domElement.removeEventListener("pointerleave", leave);
      hoverLabel.remove();
      marqueeElement.remove();
      renderer.domElement.remove();
    },
  };
}
