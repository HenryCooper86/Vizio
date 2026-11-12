// The 3D view's module worker: loads MuJoCo's WebAssembly build (the
// single-threaded one, which needs no cross-origin isolation headers, R156)
// and the SO-ARM100 model, then runs `createPhysics` (./physics.ts) on
// messages from the view. The model's meshes are fetched from this site's own
// hashed assets; nothing else goes over the network.

import loadMujoco from "@mujoco/mujoco";
import wasmUrl from "@mujoco/mujoco/mujoco.wasm?url";
import { createPhysics, type MujocoLike } from "./physics";
import { transferables, type FromPhysics, type ToPhysics } from "./protocol";
import armXml from "./model/so_arm100.xml?raw";
import sceneXml from "./model/vizio_scene.xml?raw";

import comauXml from "./model-comau/comau_n220.xml?raw";
import comauSceneXml from "./model-comau/comau_scene.xml?raw";
import op3Xml from "./model-op3/op3.xml?raw";
import op3SceneXml from "./model-op3/op3_scene.xml?raw";
import go2Xml from "./model-go2/go2.xml?raw";
import go2SceneXml from "./model-go2/go2_scene.xml?raw";
import so101Xml from "./model-so101/so101.xml?raw";
import so101SceneXml from "./model-so101/so101_scene.xml?raw";
import lowcostXml from "./model-lowcost/low_cost_robot_arm.xml?raw";
import lowcostSceneXml from "./model-lowcost/lowcost_scene.xml?raw";
import type { RobotId } from "./arm";

// Each robot's files by their path inside its model folder. Only the chosen robot's meshes are fetched.
const MODELS: Record<RobotId, { main: string; text: Record<string, string>; meshes: Record<string, string>; dir: string }> = {
  "so-arm100": {
    main: "vizio_scene.xml",
    text: { "so_arm100.xml": armXml, "vizio_scene.xml": sceneXml },
    meshes: import.meta.glob<string>("./model/assets/*.stl", { query: "?url", import: "default", eager: true }),
    dir: "./model/",
  },
  "comau-n220": {
    main: "comau_scene.xml",
    text: { "comau_n220.xml": comauXml, "comau_scene.xml": comauSceneXml },
    meshes: import.meta.glob<string>("./model-comau/assets/*.stl", { query: "?url", import: "default", eager: true }),
    dir: "./model-comau/",
  },
  // MuJoCo Menagerie's (R162); the OP3's collision meshes are in a folder of their own.
  "robotis-op3": {
    main: "op3_scene.xml",
    text: { "op3.xml": op3Xml, "op3_scene.xml": op3SceneXml },
    meshes: import.meta.glob<string>("./model-op3/assets/**/*.stl", { query: "?url", import: "default", eager: true }),
    dir: "./model-op3/",
  },
  "unitree-go2": {
    main: "go2_scene.xml",
    text: { "go2.xml": go2Xml, "go2_scene.xml": go2SceneXml },
    meshes: import.meta.glob<string>("./model-go2/assets/*.stl", { query: "?url", import: "default", eager: true }),
    dir: "./model-go2/",
  },
  "so-101": {
    main: "so101_scene.xml",
    text: { "so101.xml": so101Xml, "so101_scene.xml": so101SceneXml },
    meshes: import.meta.glob<string>("./model-so101/assets/*.stl", { query: "?url", import: "default", eager: true }),
    dir: "./model-so101/",
  },
  "low-cost-arm": {
    main: "lowcost_scene.xml",
    text: { "low_cost_robot_arm.xml": lowcostXml, "lowcost_scene.xml": lowcostSceneXml },
    meshes: import.meta.glob<string>("./model-lowcost/assets/*.stl", { query: "?url", import: "default", eager: true }),
    dir: "./model-lowcost/",
  },
};

async function modelFiles(robot: RobotId) {
  const model = MODELS[robot];
  const files: Record<string, string | Uint8Array> = { ...model.text };
  await Promise.all(
    Object.entries(model.meshes).map(async ([path, url]) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
      files[path.replace(model.dir, "")] = new Uint8Array(await res.arrayBuffer());
    }),
  );
  return { files, main: model.main };
}

const scope = self as unknown as { postMessage(m: unknown, t: Transferable[]): void; onmessage: ((e: MessageEvent<ToPhysics>) => void) | null };
const post = (m: FromPhysics) => scope.postMessage(m, transferables(m));

const physics = createPhysics(post, {
  load: async () => (await loadMujoco({ locateFile: () => new URL(wasmUrl, self.location.href).href })) as unknown as MujocoLike,
  files: modelFiles,
  clock: () => performance.now(),
  every(ms, tick) {
    const id = setInterval(tick, ms);
    return () => clearInterval(id);
  },
});

scope.onmessage = (e) => physics.handle(e.data);
