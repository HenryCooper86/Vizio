import * as T from "three";
import type {
  CollisionFinding,
  CollisionInspection,
  CollisionTarget,
} from "./collisions";
import { modelBounds } from "./explosion";
import { robotPartObject } from "./roboticsParts";
import { disposeObject } from "./models";

export function collisionPairBounds(
  finding: CollisionFinding,
  roots: ReadonlyMap<string, T.Object3D>,
): T.Box3 {
  const bounds = new T.Box3();
  for (const target of [finding.a, finding.b]) {
    const root = roots.get(target.itemId);
    const object =
      root && target.partId ? robotPartObject(root, target.partId) : root;
    if (object) bounds.union(modelBounds(object));
  }
  return bounds;
}

/** Editor-only overlays and layer isolation; source visibility and geometry stay intact. */
export class CollisionInspector {
  readonly object = new T.Group();
  private boxes = new Map<string, T.Box3Helper>();
  private layers = new Map<T.Object3D, number>();
  private wires: T.LineSegments[] = [];
  private wireGeometry?: T.EdgesGeometry;
  private wireMaterial?: T.LineBasicMaterial;
  isolated: CollisionFinding | null = null;
  showBounds = false;

  constructor(scene: T.Scene) {
    this.object.name = "collision-highlights";
    this.object.userData.noPick = true;
    this.object.userData.explosionExclude = true;
    this.object.visible = false;
    scene.add(this.object);
  }

  restoreIsolation() {
    for (const [object, mask] of this.layers) object.layers.mask = mask;
    this.layers.clear();
  }

  applyIsolation(roots: ReadonlyMap<string, T.Object3D>) {
    this.restoreIsolation();
    const pair = this.isolated;
    if (!pair) return;
    if (
      [pair.a, pair.b].some((target) => {
        const root = roots.get(target.itemId);
        return (
          !root || (target.partId && !robotPartObject(root, target.partId))
        );
      })
    ) {
      this.isolated = null;
      return;
    }
    for (const [id, root] of roots) {
      const targets = [pair.a, pair.b].filter((target) => target.itemId === id);
      if (targets.some((target) => !target.partId)) continue;
      const parts = new Set(targets.map((target) => target.partId));
      const visit = (object: T.Object3D, inherited?: string) => {
        const partId =
          typeof object.userData.robotPartId === "string"
            ? object.userData.robotPartId
            : inherited;
        this.layers.set(object, object.layers.mask);
        if (!partId || !parts.has(partId)) object.layers.disable(0);
        for (const child of object.children) visit(child, partId);
      };
      visit(root);
    }
  }

  update(
    roots: ReadonlyMap<string, T.Object3D>,
    snapshot: CollisionInspection,
  ) {
    this.applyIsolation(roots);
    const findings = this.isolated
      ? snapshot.findings.filter((finding) => finding.id === this.isolated!.id)
      : snapshot.findings;
    const targets = new Map<string, CollisionTarget>();
    for (const finding of findings)
      for (const target of [finding.a, finding.b])
        targets.set(
          JSON.stringify([target.itemId, target.partId ?? null]),
          target,
        );
    for (const [key, target] of targets) {
      const root = roots.get(target.itemId);
      const object =
        root && target.partId ? robotPartObject(root, target.partId) : root;
      if (!object) continue;
      let box = this.boxes.get(key);
      if (!box) {
        box = new T.Box3Helper(new T.Box3(), new T.Color("#cf4242"));
        (box.material as T.LineBasicMaterial).depthTest = false;
        box.renderOrder = 998;
        this.boxes.set(key, box);
        this.object.add(box);
      }
      box.box.copy(modelBounds(object));
    }
    for (const [key, box] of this.boxes) {
      if (targets.has(key)) continue;
      this.object.remove(box);
      disposeObject(box);
      this.boxes.delete(key);
    }
    let visible = 0;
    const boundTargets = this.isolated
      ? new Set(
          [this.isolated.a, this.isolated.b].map((t) =>
            JSON.stringify([t.itemId, t.partId ?? null]),
          ),
        )
      : new Set(targets.keys());
    if (this.showBounds) {
      for (const volume of snapshot.volumes) {
        if (
          !boundTargets.has(
            JSON.stringify([
              volume.target.itemId,
              volume.target.partId ?? null,
            ]),
          )
        )
          continue;
        let wire = this.wires[visible];
        if (!wire) {
          if (!this.wireGeometry) {
            const cube = new T.BoxGeometry(2, 2, 2);
            this.wireGeometry = new T.EdgesGeometry(cube);
            cube.dispose();
            this.wireMaterial = new T.LineBasicMaterial({
              color: "#db8a24",
              transparent: true,
              opacity: 0.65,
              depthTest: false,
            });
          }
          wire = new T.LineSegments(this.wireGeometry, this.wireMaterial!);
          wire.matrixAutoUpdate = false;
          wire.userData.noPick = true;
          wire.userData.collisionVolume = true;
          wire.renderOrder = 997;
          this.wires.push(wire);
          this.object.add(wire);
        }
        const { center, halfSize, rotation } = volume.obb;
        const r = rotation.elements;
        wire.matrix.set(
          r[0] * halfSize.x,
          r[3] * halfSize.y,
          r[6] * halfSize.z,
          center.x,
          r[1] * halfSize.x,
          r[4] * halfSize.y,
          r[7] * halfSize.z,
          center.y,
          r[2] * halfSize.x,
          r[5] * halfSize.y,
          r[8] * halfSize.z,
          center.z,
          0,
          0,
          0,
          1,
        );
        wire.matrixWorldNeedsUpdate = true;
        wire.visible = true;
        visible++;
      }
    }
    for (let i = visible; i < this.wires.length; i++)
      this.wires[i].visible = false;
  }

  dispose() {
    this.restoreIsolation();
    this.object.removeFromParent();
    disposeObject(this.object);
    this.boxes.clear();
    this.wires = [];
  }
}
