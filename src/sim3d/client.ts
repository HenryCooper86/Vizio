// The view's handle on the physics worker (./worker.ts). Creating the worker
// is what first fetches MuJoCo's wasm and the model: nothing of either loads
// before the 3D view asks for it.

import { DEFAULT_ROBOT, type RobotId } from "./arm";
import type { FromPhysics, SceneShape, ToPhysics } from "./protocol";

export type PhysicsHooks = {
  onReady(scene: SceneShape): void;
  /** While loading: files arrived out of files needed. */
  onProgress?(done: number, total: number): void;
  onFrame(frame: Extract<FromPhysics, { type: "frame" }>): void;
  onFailed(message: string): void;
};

export interface PhysicsHandle {
  setTargets(ctrl: number[]): void;
  setRunning(on: boolean): void;
  reset(): void;
  /** Simulated seconds per real second. */
  setSpeed(factor: number): void;
  /** One display frame of simulated time. */
  step(): void;
  /** Joints set by hand (a number) or left to their targets (null), in the robot's joint order. */
  hold(ctrl: (number | null)[]): void;
  pull(body: number, local: [number, number, number], target: [number, number, number]): void;
  release(): void;
  showContacts(on: boolean): void;
  dispose(): void;
}

/** How long loading may take before the view gives up and offers a retry. */
export const LOAD_TIMEOUT_MS = 60_000;

/** Whether this browser can run the physics: a module worker and WebAssembly. */
export function physicsSupported(): boolean {
  return typeof Worker === "function" && typeof WebAssembly === "object";
}

export function startPhysics(
  hooks: PhysicsHooks,
  make: () => Worker = () => new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }),
  robot: RobotId = DEFAULT_ROBOT,
): PhysicsHandle {
  let worker: Worker | null = null;
  let done = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const send = (m: ToPhysics) => worker?.postMessage(m);
  const fail = (message: string) => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    worker?.terminate();
    worker = null;
    hooks.onFailed(message);
  };
  try {
    if (!physicsSupported()) throw new Error("no module worker or WebAssembly in this browser");
    worker = make();
  } catch (e) {
    queueMicrotask(() => fail(e instanceof Error ? e.message : String(e)));
    return { setTargets() {}, setRunning() {}, reset() {}, setSpeed() {}, step() {}, hold() {}, pull() {}, release() {}, showContacts() {}, dispose() { done = true; } };
  }
  worker.onmessage = (e: MessageEvent<FromPhysics>) => {
    const m = e.data;
    if (done) return;
    if (m.type === "ready") {
      clearTimeout(timer);
      hooks.onReady(m.scene);
    } else if (m.type === "progress") hooks.onProgress?.(m.done, m.total);
    else if (m.type === "frame") hooks.onFrame(m);
    else fail(m.message);
  };
  worker.onerror = (e) => {
    e.preventDefault?.();
    fail(e.message || "the physics worker stopped");
  };
  timer = setTimeout(() => fail("loading took too long"), LOAD_TIMEOUT_MS);
  send({ type: "start", robot });
  return {
    setTargets: (ctrl) => send({ type: "targets", ctrl }),
    setRunning: (on) => send({ type: "run", on }),
    reset: () => send({ type: "reset" }),
    setSpeed: (factor) => send({ type: "speed", factor }),
    step: () => send({ type: "step" }),
    hold: (ctrl) => send({ type: "hold", ctrl }),
    pull: (body, local, target) => send({ type: "pull", body, local, target }),
    release: () => send({ type: "release" }),
    showContacts: (on) => send({ type: "show", contacts: on }),
    dispose() {
      done = true;
      clearTimeout(timer);
      worker?.terminate();
      worker = null;
    },
  };
}
