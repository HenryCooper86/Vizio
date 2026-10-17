import type * as THREE from "three";
import type { Project } from "../model/types";
import type { RobotPartSelection } from "../robotics/types";
import type { CollisionFinding } from "../spatial/collisions";
import type { Editor } from "../editor/useEditor";

/**
 * The slice of the 3D stage the simulation panel drives. The stage owns the
 * rendered scene; while a run is active the panel pushes each evaluated step
 * through `update` before sampling `checkCollisions`, so findings always
 * describe the frame that is actually on screen.
 */
export type SimulationStage = {
  update(
    project: Project,
    selection: string | null,
    part?: RobotPartSelection | null,
    controlId?: string | null,
  ): void;
  /** Rendered world roots, mounted children included (physics compounds). */
  getCollisionRoots(): ReadonlyMap<string, THREE.Object3D>;
  /** Lock scene transforms and robot joint handles during a run. */
  setSimulationActive(active: boolean): void;
  /** Approximate mesh-bounds findings for the currently rendered frame. */
  checkCollisions(): CollisionFinding[];
  /** Resolves once authored/custom meshes for the current view are loaded. */
  ready(): Promise<void>;
  focusCollision?(finding: CollisionFinding): void;
  setCollisionIsolation?(finding: CollisionFinding | null): void;
};

export type SimulationPanelProps = {
  editor: Editor;
  getStage: () => SimulationStage | null;
  /** True while the panel owns scene previews; parents pause their updates. */
  onActiveChange: (active: boolean) => void;
};
