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
import go2Xml from "./model-go2/go2.xml?raw";
import go2SceneXml from "./model-go2/go2_scene.xml?raw";
import so101Xml from "./model-so101/so101.xml?raw";
import so101SceneXml from "./model-so101/so101_scene.xml?raw";
import lowcostXml from "./model-lowcost/low_cost_robot_arm.xml?raw";
import lowcostSceneXml from "./model-lowcost/lowcost_scene.xml?raw";
import fr3Xml from "./model-fr3/fr3v2_1.xml?raw";
import fr3SceneXml from "./model-fr3/fr3v2_1_scene.xml?raw";
import crxXml from "./model-crx10ia/crx10ia.xml?raw";
import crxSceneXml from "./model-crx10ia/crx10ia_scene.xml?raw";
import s18Xml from "./model-s18/comau_s18.xml?raw";
import s18SceneXml from "./model-s18/comau_s18_scene.xml?raw";
import asimovXml from "./model-asimov/asimov_1.xml?raw";
import asimovSceneXml from "./model-asimov/asimov_1_scene.xml?raw";
import lite3Xml from "./model-lite3/lite3.xml?raw";
import lite3SceneXml from "./model-lite3/lite3_scene.xml?raw";
import x30Xml from "./model-x30/x30.xml?raw";
import x30SceneXml from "./model-x30/x30_scene.xml?raw";
import m20Xml from "./model-m20/m20.xml?raw";
import m20SceneXml from "./model-m20/m20_scene.xml?raw";
import fr3duoXml from "./model-fr3duo/fr3_duo.xml?raw";
import fr3duoSceneXml from "./model-fr3duo/fr3_duo_scene.xml?raw";
import crx5Xml from "./model-crx5ia/crx5ia.xml?raw";
import crx5SceneXml from "./model-crx5ia/crx5ia_scene.xml?raw";
import crx20Xml from "./model-crx20ial/crx20ia_l.xml?raw";
import crx20SceneXml from "./model-crx20ial/crx20ia_l_scene.xml?raw";
import g2Xml from "./model-g2/g2_omnipicker.xml?raw";
import g2SceneXml from "./model-g2/g2_omnipicker_scene.xml?raw";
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
  // MuJoCo Menagerie's (R162).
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
  // From their makers' SimReady USD packages (R168), by tools/convert_simready.py.
  "franka-fr3": {
    main: "fr3v2_1_scene.xml",
    text: { "fr3v2_1.xml": fr3Xml, "fr3v2_1_scene.xml": fr3SceneXml },
    meshes: import.meta.glob<string>("./model-fr3/assets/*.stl", { query: "?url", import: "default", eager: true }),
    dir: "./model-fr3/",
  },
  "fanuc-crx10ia": {
    main: "crx10ia_scene.xml",
    text: { "crx10ia.xml": crxXml, "crx10ia_scene.xml": crxSceneXml },
    meshes: import.meta.glob<string>("./model-crx10ia/assets/*.stl", { query: "?url", import: "default", eager: true }),
    dir: "./model-crx10ia/",
  },
  "comau-s18": {
    main: "comau_s18_scene.xml",
    text: { "comau_s18.xml": s18Xml, "comau_s18_scene.xml": s18SceneXml },
    meshes: import.meta.glob<string>("./model-s18/assets/*.stl", { query: "?url", import: "default", eager: true }),
    dir: "./model-s18/",
  },
  "asimov-1": {
    main: "asimov_1_scene.xml",
    text: { "asimov_1.xml": asimovXml, "asimov_1_scene.xml": asimovSceneXml },
    meshes: import.meta.glob<string>("./model-asimov/assets/*.stl", { query: "?url", import: "default", eager: true }),
    dir: "./model-asimov/",
  },
  // More SimReady robots (R172).
  "deep-lite3": {
    main: "lite3_scene.xml",
    text: { "lite3.xml": lite3Xml, "lite3_scene.xml": lite3SceneXml },
    meshes: import.meta.glob<string>("./model-lite3/assets/*.stl", { query: "?url", import: "default", eager: true }),
    dir: "./model-lite3/",
  },
  "deep-x30": {
    main: "x30_scene.xml",
    text: { "x30.xml": x30Xml, "x30_scene.xml": x30SceneXml },
    meshes: import.meta.glob<string>("./model-x30/assets/*.stl", { query: "?url", import: "default", eager: true }),
    dir: "./model-x30/",
  },
  "deep-m20": {
    main: "m20_scene.xml",
    text: { "m20.xml": m20Xml, "m20_scene.xml": m20SceneXml },
    meshes: import.meta.glob<string>("./model-m20/assets/*.stl", { query: "?url", import: "default", eager: true }),
    dir: "./model-m20/",
  },
  "franka-fr3-duo": {
    main: "fr3_duo_scene.xml",
    text: { "fr3_duo.xml": fr3duoXml, "fr3_duo_scene.xml": fr3duoSceneXml },
    meshes: import.meta.glob<string>("./model-fr3duo/assets/*.stl", { query: "?url", import: "default", eager: true }),
    dir: "./model-fr3duo/",
  },
  "fanuc-crx5ia": {
    main: "crx5ia_scene.xml",
    text: { "crx5ia.xml": crx5Xml, "crx5ia_scene.xml": crx5SceneXml },
    meshes: import.meta.glob<string>("./model-crx5ia/assets/*.stl", { query: "?url", import: "default", eager: true }),
    dir: "./model-crx5ia/",
  },
  "fanuc-crx20ial": {
    main: "crx20ia_l_scene.xml",
    text: { "crx20ia_l.xml": crx20Xml, "crx20ia_l_scene.xml": crx20SceneXml },
    meshes: import.meta.glob<string>("./model-crx20ial/assets/*.stl", { query: "?url", import: "default", eager: true }),
    dir: "./model-crx20ial/",
  },
  "agibot-g2": {
    main: "g2_omnipicker_scene.xml",
    text: { "g2_omnipicker.xml": g2Xml, "g2_omnipicker_scene.xml": g2SceneXml },
    meshes: import.meta.glob<string>("./model-g2/assets/*.stl", { query: "?url", import: "default", eager: true }),
    dir: "./model-g2/",
  },
};

const scope = self as unknown as { postMessage(m: unknown, t: Transferable[]): void; onmessage: ((e: MessageEvent<ToPhysics>) => void) | null };
const post = (m: FromPhysics) => scope.postMessage(m, transferables(m));

// What the view's loading bar counts: the engine, then each mesh of the robot
// asked for. The engine is fetched once; another robot counts only its meshes.
const loaded = { engine: false, meshes: 0, of: 0 };
const progress = () => post({ type: "progress", done: loaded.meshes + (loaded.engine ? 1 : 0), total: loaded.of + 1 });

async function modelFiles(robot: RobotId) {
  const model = MODELS[robot];
  const files: Record<string, string | Uint8Array> = { ...model.text };
  const meshes = Object.entries(model.meshes);
  loaded.meshes = 0;
  loaded.of = meshes.length;
  progress();
  await Promise.all(
    meshes.map(async ([path, url]) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
      files[path.replace(model.dir, "")] = new Uint8Array(await res.arrayBuffer());
      loaded.meshes++;
      progress();
    }),
  );
  return { files, main: model.main };
}

const physics = createPhysics(post, {
  load: async () => {
    const engine = (await loadMujoco({ locateFile: () => new URL(wasmUrl, self.location.href).href })) as unknown as MujocoLike;
    loaded.engine = true;
    progress();
    return engine;
  },
  files: modelFiles,
  clock: () => performance.now(),
  every(ms, tick) {
    const id = setInterval(tick, ms);
    return () => clearInterval(id);
  },
});

scope.onmessage = (e) => physics.handle(e.data);
