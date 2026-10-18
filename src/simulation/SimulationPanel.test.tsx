import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from "vitest";
import * as T from "three";
import { SimulationPanel } from "./SimulationPanel";
import type { SimulationStage } from "./types";
import type { Editor } from "../editor/useEditor";
import { useEditor } from "../editor/useEditor";
import { createProject, makeComponent, makeVehicle } from "../model/projects";
import type { Pose3D, Project } from "../model/types";
import type { CollisionFinding } from "../spatial/collisions";
import { SAMPLE_STEP } from "./motion";
import { PhysicsWorld } from "./physics";
import { downloadBlob } from "../export/export";

// The controller owns PhysicsWorld lifecycle; the WASM engine itself is
// covered by physics tests. Here a fake world exposes step/poses/dispose so
// error and transition boundaries are observable.
vi.mock("./physics", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./physics")>();
  return { ...actual, PhysicsWorld: { create: vi.fn() } };
});

vi.mock("../export/export", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../export/export")>();
  return { ...actual, downloadBlob: vi.fn() };
});

const createWorld = vi.mocked(PhysicsWorld.create);
const downloads = vi.mocked(downloadBlob);

type StageMock = SimulationStage & {
  update: Mock;
  setSimulationActive: Mock;
  checkCollisions: Mock;
  focusCollision: Mock;
  setCollisionIsolation: Mock;
  ready: Mock;
};

type WorldMock = {
  plan: { blocked: { label: string; reason: string }[] };
  poses: Mock;
  step: Mock;
  dispose: Mock;
};

type Mounted = {
  stage: StageMock;
  active: boolean[];
  editor: () => Editor;
  lidarId: string;
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function fakeWorld(): WorldMock {
  return {
    plan: { blocked: [] },
    poses: vi.fn(() => new Map<string, Pose3D>()),
    step: vi.fn(),
    dispose: vi.fn(),
  };
}

function stageStub(): StageMock {
  return {
    update: vi.fn(),
    getCollisionRoots: () => new Map(),
    setSimulationActive: vi.fn(),
    checkCollisions: vi.fn(() => []),
    focusCollision: vi.fn(),
    setCollisionIsolation: vi.fn(),
    ready: vi.fn(async () => {}),
  };
}

function fixture(): Project {
  const p = createProject("Panel");
  const vehicle = makeVehicle("car", "top");
  vehicle.pose3d = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, scale: 1 };
  p.vehicle = vehicle;
  const lidar = makeComponent("lidar", { x: 100, y: 100 });
  p.items = [lidar];
  return p;
}

function dynamicFixture(): Project {
  const p = fixture();
  const lidar = p.items[0];
  if (lidar.kind === "component")
    lidar.physical = { body: "dynamic", massKg: 2 };
  return p;
}

const pose = (x: number): Pose3D => ({
  x,
  y: 1.05,
  z: 0,
  rx: 0,
  ry: 0,
  rz: 0,
  scale: 1,
});

function mount(
  project: Project,
  stageOverrides: Partial<SimulationStage> = {},
): Mounted {
  const stage: StageMock = Object.assign(stageStub(), stageOverrides);
  const active: boolean[] = [];
  let editor: Editor | null = null;
  const other = createProject("Other concept");
  function Harness() {
    const e = useEditor(project);
    editor = e;
    return (
      <>
        <SimulationPanel
          editor={e}
          getStage={() => stage}
          onActiveChange={(value) => active.push(value)}
        />
        <button type="button" onClick={() => e.undo()}>
          TestUndo
        </button>
        <button
          type="button"
          onClick={() => {
            // Intentional cancel-and-switch: the guarded replaceProject
            // refuses to take over a live preview, so cancel first.
            e.cancelGesture();
            e.replaceProject(other, e.committedProject);
          }}
        >
          TestReplace
        </button>
      </>
    );
  }
  render(<Harness />);
  return {
    stage,
    active,
    editor: () => editor!,
    lidarId: project.items[0].id,
  };
}

function openPanel() {
  fireEvent.click(screen.getByRole("button", { name: /simulate/i }));
}

function newScenario() {
  fireEvent.click(screen.getByRole("button", { name: "New" }));
}

function capture(at: string) {
  const field = screen.getByLabelText("Capture time in seconds");
  fireEvent.change(field, { target: { value: at } });
  fireEvent.blur(field);
  fireEvent.click(screen.getByRole("button", { name: "Capture keyframe" }));
}
function armMovingScenario(set: Mounted) {
  openPanel();
  newScenario();
  capture("0");
  set.editor().dispatch({ type: "spatial", id: set.lidarId, pose: pose(2) });
  capture("1");
  return set.editor().committedProject.motion!.scenarios[0];
}

beforeEach(() => {
  // Physics runs auto-play; keep the loop inert so steps stay explicit.
  vi.stubGlobal(
    "requestAnimationFrame",
    vi.fn(() => 1),
  );
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  createWorld.mockReset();
  downloads.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SimulationPanel motion authoring", () => {
  it("persists captured keyframes through editor commands and rejects duplicates", () => {
    const set = mount(fixture());
    armMovingScenario(set);
    const scenario = set.editor().committedProject.motion!.scenarios[0];
    expect(scenario.keyframes).toHaveLength(2);
    expect(scenario.keyframes.map((k) => k.time)).toEqual([0, 1]);
    expect(Object.keys(scenario.keyframes[0].poses)).toContain(set.lidarId);
    capture("1");
    expect(
      set.editor().committedProject.motion!.scenarios[0].keyframes,
    ).toHaveLength(2);
    expect(screen.getByRole("status").textContent).toMatch(/already exists/i);
  });

  it("removes keyframes on demand", () => {
    const set = mount(fixture());
    armMovingScenario(set);
    fireEvent.click(screen.getAllByRole("button", { name: "Remove" })[1]);
    expect(
      set.editor().committedProject.motion!.scenarios[0].keyframes,
    ).toHaveLength(1);
  });
});

describe("SimulationPanel run lifecycle", () => {
  it("steps one fixed frame, keeps the pose as one undo step, and undoes to baseline", async () => {
    const set = mount(fixture());
    armMovingScenario(set);
    const scenario = set.editor().committedProject.motion!.scenarios[0];
    const startX = scenario.keyframes[0].poses[set.lidarId].x;
    const endX = scenario.keyframes[1].poses[set.lidarId].x;
    fireEvent.click(screen.getByRole("button", { name: /step 1 frame/i }));
    await waitFor(() => expect(set.editor().isGesturing).toBe(true));
    const editor = set.editor();
    const previewX = editor.project.items[0].pose3d!.x;
    expect(previewX).toBeCloseTo(startX + (endX - startX) * SAMPLE_STEP, 4);
    expect(set.active).toEqual([true]);
    expect(set.stage.setSimulationActive).toHaveBeenCalledWith(true);
    expect(set.stage.update).toHaveBeenCalled();
    expect(set.stage.checkCollisions).toHaveBeenCalled();
    const applied = set.stage.update.mock.calls.at(-1)![0] as Project;
    expect(applied.items[0].pose3d!.x).toBeCloseTo(
      startX + (endX - startX) * SAMPLE_STEP,
      4,
    );

    fireEvent.click(screen.getByRole("button", { name: /keep pose/i }));
    // The editor object is a per-render snapshot; re-read after state settles.
    const kept = set.editor();
    expect(kept.isGesturing).toBe(false);
    expect(kept.committedProject.items[0].pose3d!.x).toBeCloseTo(
      startX + (endX - startX) * SAMPLE_STEP,
      4,
    );
    expect(set.active.at(-1)).toBe(false);
    expect(set.stage.setSimulationActive).toHaveBeenLastCalledWith(false);
    expect(kept.canUndo).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "TestUndo" }));
    expect(set.editor().committedProject.items[0].pose3d?.x ?? 0).not.toBe(
      startX + (endX - startX) * SAMPLE_STEP,
    );
  });

  it("reset drops the preview and restores the baseline without history changes", async () => {
    const set = mount(fixture());
    armMovingScenario(set);
    fireEvent.click(screen.getByRole("button", { name: /step 1 frame/i }));
    await waitFor(() => expect(set.editor().isGesturing).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: /reset preview/i }));
    const editor = set.editor();
    expect(editor.isGesturing).toBe(false);
    expect(editor.project.items[0].pose3d!.x).toBe(2);
    expect(editor.committedProject.items[0].pose3d!.x).toBe(2);
    // The authored spatial move remains real history; only the preview is gone.
    expect(editor.canUndo).toBe(true);
    expect(set.active.at(-1)).toBe(false);
    expect(screen.getByRole("status").textContent).toMatch(/reset/i);
    const restored = set.stage.update.mock.calls.at(-1)![0] as Project;
    expect(restored.items[0].pose3d!.x).toBe(2);
  });

  it("stops runs when the project is replaced underneath", async () => {
    const set = mount(fixture());
    armMovingScenario(set);
    fireEvent.click(screen.getByRole("button", { name: /step 1 frame/i }));
    await waitFor(() => expect(set.editor().isGesturing).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "TestReplace" }));
    const editor = set.editor();
    expect(editor.isGesturing).toBe(false);
    expect(set.active.at(-1)).toBe(false);
    expect(set.stage.setSimulationActive).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole("status").textContent).toMatch(/history changed/i);
  });
});

describe("SimulationPanel readiness gating", () => {
  it("does not sample or arm a preview until the stage reports ready", async () => {
    const gate = deferred<void>();
    const set = mount(fixture(), { ready: vi.fn(() => gate.promise) });
    armMovingScenario(set);
    fireEvent.click(screen.getByRole("button", { name: /step 1 frame/i }));
    // The start is pending: no gesture, no scene ownership, no sampling.
    expect(set.editor().isGesturing).toBe(false);
    expect(set.stage.setSimulationActive).not.toHaveBeenCalledWith(true);
    expect(set.stage.checkCollisions).not.toHaveBeenCalled();
    gate.resolve();
    await waitFor(() => expect(set.editor().isGesturing).toBe(true));
    expect(set.stage.setSimulationActive).toHaveBeenCalledWith(true);
    expect(set.stage.checkCollisions).toHaveBeenCalled();
  });

  it("reports a failed load instead of recording an all-clear timeline", async () => {
    const gate = deferred<void>();
    const set = mount(fixture(), { ready: vi.fn(() => gate.promise) });
    armMovingScenario(set);
    fireEvent.click(screen.getByRole("button", { name: /step 1 frame/i }));
    gate.reject(new Error("model GLB failed to load"));
    const status = await screen.findByRole("status");
    expect(status.textContent).toContain("model GLB failed to load");
    expect(set.editor().isGesturing).toBe(false);
    expect(set.stage.setSimulationActive).not.toHaveBeenCalledWith(true);
    expect(set.stage.checkCollisions).not.toHaveBeenCalled();
    // No run means no misleading "no contacts" record.
    expect(screen.queryByText(/contact timeline/i)).toBeNull();
  });

  it("aborts the start when the design changes while models load", async () => {
    const gate = deferred<void>();
    const set = mount(fixture(), { ready: vi.fn(() => gate.promise) });
    armMovingScenario(set);
    fireEvent.click(screen.getByRole("button", { name: /step 1 frame/i }));
    act(() => {
      set
        .editor()
        .dispatch({ type: "spatial", id: set.lidarId, pose: pose(9) });
    });
    gate.resolve();
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toMatch(
        /changed while models loaded/i,
      ),
    );
    expect(set.editor().isGesturing).toBe(false);
    expect(set.stage.setSimulationActive).not.toHaveBeenCalledWith(true);
    expect(set.stage.checkCollisions).not.toHaveBeenCalled();
  });

  it("aborts the start when the selected scenario changes while models load", async () => {
    const gate = deferred<void>();
    const set = mount(fixture(), { ready: vi.fn(() => gate.promise) });
    const first = armMovingScenario(set);
    newScenario(); // creates and selects a second scenario
    const second = set.editor().committedProject.motion!.scenarios[1];
    const select = screen.getByLabelText("Motion scenario");
    fireEvent.change(select, { target: { value: first.id } });
    fireEvent.click(screen.getByRole("button", { name: /step 1 frame/i }));
    fireEvent.change(select, { target: { value: second.id } });
    gate.resolve();
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toMatch(
        /changed while models loaded/i,
      ),
    );
    expect(set.editor().isGesturing).toBe(false);
    expect(set.stage.setSimulationActive).not.toHaveBeenCalledWith(true);
  });

  it("refuses to sample while referenced custom geometry is pending or missing", async () => {
    const project = fixture();
    const lidarId = project.items[0].id;
    const pending = new T.Object3D();
    pending.userData.simulationGeometry = "pending";
    const missing = new T.Object3D();
    missing.userData.simulationGeometry = "missing";
    const set = mount(project, {
      getCollisionRoots: () =>
        new Map([
          [project.vehicle!.id, missing],
          [lidarId, pending],
        ]),
    });
    armMovingScenario(set);
    fireEvent.click(screen.getByRole("button", { name: /step 1 frame/i }));
    const status = await screen.findByRole("status");
    expect(status.textContent).toMatch(/pending/);
    expect(status.textContent).toMatch(/missing/);
    // No gesture, no scene ownership, and no placeholder-based clear record.
    expect(set.editor().isGesturing).toBe(false);
    expect(set.stage.setSimulationActive).not.toHaveBeenCalledWith(true);
    expect(set.stage.checkCollisions).not.toHaveBeenCalled();
    expect(screen.queryByText(/contact timeline/i)).toBeNull();
  });
});

describe("SimulationPanel keyframe Go to", () => {
  it("opens a paused preview at the keyframe when idle, honoring Reset and Keep", async () => {
    const set = mount(fixture());
    const scenario = armMovingScenario(set);
    const startX = scenario.keyframes[0].poses[set.lidarId].x;
    // The fixture moves the lidar to x=2 after the first capture, so the
    // keyframe-0 pose must differ from the current design pose.
    expect(startX).not.toBeCloseTo(2, 4);
    fireEvent.click(screen.getAllByRole("button", { name: "Go to" })[0]);
    await waitFor(() => expect(set.editor().isGesturing).toBe(true));
    expect(set.editor().project.items[0].pose3d!.x).toBeCloseTo(startX, 4);
    // Paused: the playhead sits at the keyframe and playback did not start.
    expect(screen.getByText(/0\.00 s \/ 6\.00 s/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /reset preview/i }));
    expect(set.editor().project.items[0].pose3d!.x).toBe(2);
    expect(set.editor().canUndo).toBe(true);

    // Go to again and Keep: the pose commits as exactly one undo step.
    fireEvent.click(screen.getAllByRole("button", { name: "Go to" })[0]);
    await waitFor(() => expect(set.editor().isGesturing).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: /keep pose/i }));
    expect(set.editor().committedProject.items[0].pose3d!.x).toBeCloseTo(
      startX,
      4,
    );
    fireEvent.click(screen.getByRole("button", { name: "TestUndo" }));
    expect(set.editor().committedProject.items[0].pose3d!.x).toBe(2);
  });

  it("seeks a live motion run instead of staying disabled", async () => {
    const set = mount(fixture());
    const scenario = armMovingScenario(set);
    const endX = scenario.keyframes[1].poses[set.lidarId].x;
    fireEvent.click(screen.getByRole("button", { name: /step 1 frame/i }));
    await waitFor(() => expect(set.editor().isGesturing).toBe(true));
    const goTos = screen.getAllByRole("button", { name: "Go to" });
    expect((goTos[1] as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(goTos[1]);
    await waitFor(() =>
      expect(set.editor().project.items[0].pose3d!.x).toBeCloseTo(endX, 4),
    );
    // Still one gesture, still the same run — no re-arm, no history write.
    expect(set.editor().isGesturing).toBe(true);
    expect(set.editor().canUndo).toBe(true);
  });

  it("honors the latest keyframe request while geometry is still loading", async () => {
    const gate = deferred<void>();
    const set = mount(fixture(), { ready: vi.fn(() => gate.promise) });
    const scenario = armMovingScenario(set);
    fireEvent.click(screen.getAllByRole("button", { name: "Go to" })[0]);
    fireEvent.click(screen.getAllByRole("button", { name: "Go to" })[1]);
    gate.resolve();
    const endX = scenario.keyframes[1].poses[set.lidarId].x;
    await waitFor(() =>
      expect(set.editor().project.items[0].pose3d?.x).toBeCloseTo(endX, 4),
    );
    expect(set.editor().isGesturing).toBe(true);
  });

  it("does not arm a pending preview after the page becomes hidden", async () => {
    const gate = deferred<void>();
    const project = fixture();
    const set = mount(project, { ready: vi.fn(() => gate.promise) });
    armMovingScenario(set);
    const baseline = set.editor().committedProject;
    fireEvent.click(screen.getAllByRole("button", { name: "Go to" })[1]);
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    try {
      document.dispatchEvent(new Event("visibilitychange"));
      await act(async () => {
        gate.resolve();
        await gate.promise;
      });
      expect(set.editor().project).toBe(baseline);
      expect(set.editor().isGesturing).toBe(false);
    } finally {
      vi.restoreAllMocks();
    }
  });
});

describe("SimulationPanel seek sampling", () => {
  function longScenario() {
    const project = fixture();
    const id = project.items[0].id;
    project.motion = {
      scenarios: [
        {
          id: "long",
          name: "Long sweep",
          duration: 15,
          keyframes: [
            { id: "start", time: 0, poses: { [id]: pose(0) }, joints: {} },
            {
              id: "fractional",
              time: 0.12,
              poses: { [id]: pose(0.12) },
              joints: {},
            },
            { id: "end", time: 15, poses: { [id]: pose(15) }, joints: {} },
          ],
        },
      ],
    };
    return project;
  }

  it("samples a contact beyond the old catch-up limit and reaches the exact target", async () => {
    const project = longScenario();
    const set = mount(project);
    set.stage.checkCollisions.mockImplementation(() => {
      const staged = set.stage.update.mock.calls.at(-1)![0] as Project;
      return Math.abs(staged.items[0].pose3d!.x - 12) < 0.001
        ? [
            {
              id: "late-contact",
              a: { itemId: set.lidarId, label: "LIDAR" },
              b: { itemId: project.vehicle!.id, label: "CAR" },
            },
          ]
        : [];
    });
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: /step 1 frame/i }));
    await waitFor(() => expect(set.editor().isGesturing).toBe(true));
    fireEvent.change(screen.getByLabelText("Scrub scenario time"), {
      target: { value: "15" },
    });
    await waitFor(() =>
      expect(set.editor().project.items[0].pose3d!.x).toBe(15),
    );
    fireEvent.click(screen.getByRole("button", { name: /export json/i }));
    const result = JSON.parse(
      await (downloads.mock.calls.at(-1)![0] as Blob).text(),
    );
    expect(result.contacts).toEqual([
      expect.objectContaining({ firstSampledContact: expect.closeTo(12, 8) }),
    ]);
    expect(result.samplingComplete).toBe(true);
    expect(result.sampledSpans).toEqual([{ from: 0, to: 15 }]);
    fireEvent.click(screen.getAllByRole("button", { name: "Go to" })[1]);
    await waitFor(() =>
      expect(set.editor().project.items[0].pose3d!.x).toBeCloseTo(0.12, 8),
    );
    fireEvent.click(
      screen.getByRole("button", { name: /step one 1\/60 s frame/i }),
    );
    expect(set.editor().project.items[0].pose3d!.x).toBeCloseTo(
      8 * SAMPLE_STEP,
      8,
    );
  });

  it("Reset cancels a yielded seek without allowing late preview writes", async () => {
    const project = longScenario();
    const set = mount(project);
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: /step 1 frame/i }));
    await waitFor(() => expect(set.editor().isGesturing).toBe(true));
    vi.useFakeTimers();
    try {
      fireEvent.change(screen.getByLabelText("Scrub scenario time"), {
        target: { value: "15" },
      });
      fireEvent.click(screen.getByRole("button", { name: /reset preview/i }));
      await act(() => vi.runAllTimersAsync());
      expect(set.editor().project).toBe(project);
      expect(set.editor().committedProject).toBe(project);
      expect(set.editor().isGesturing).toBe(false);
      expect(set.editor().canUndo).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("SimulationPanel contact focus", () => {
  it("seeks to the contact's first sample before focusing it", async () => {
    const contact: CollisionFinding = {
      id: "car|lidar",
      a: { itemId: "car", label: "CAR" },
      b: { itemId: "lidar", label: "LIDAR" },
    };
    const set = mount(fixture(), {
      checkCollisions: vi.fn(() => [contact]),
    });
    const scenario = armMovingScenario(set);
    const startX = scenario.keyframes[0].poses[set.lidarId].x;
    fireEvent.click(screen.getByRole("button", { name: /step 1 frame/i }));
    await waitFor(() => expect(set.editor().isGesturing).toBe(true));
    const stagedX = () =>
      (set.stage.update.mock.calls.at(-1)![0] as Project).items[0].pose3d!.x;
    // Move the playhead away from the contact's first sampled time.
    fireEvent.click(screen.getAllByRole("button", { name: "Go to" })[1]);
    await waitFor(() => expect(stagedX()).toBeCloseTo(2, 4));

    const focusedPoses: number[] = [];
    set.stage.focusCollision.mockImplementation(() =>
      focusedPoses.push(stagedX()),
    );
    fireEvent.click(screen.getByRole("button", { name: "CAR ↔ LIDAR" }));
    await waitFor(() =>
      expect(focusedPoses).toEqual([expect.closeTo(startX, 4)]),
    );
    expect(stagedX()).toBeCloseTo(startX, 4);
  });
});

describe("SimulationPanel physics lifecycle", () => {
  const runPhysics = async (set: Mounted, world: WorldMock) => {
    createWorld.mockResolvedValue(world as unknown as PhysicsWorld);
    openPanel();
    fireEvent.click(screen.getByRole("tab", { name: "Rigid body" }));
    fireEvent.click(screen.getByRole("button", { name: /run physics/i }));
    await waitFor(() => expect(set.editor().isGesturing).toBe(true));
  };

  it("keep pose frees the native world exactly once", async () => {
    const world = fakeWorld();
    const set = mount(dynamicFixture());
    await runPhysics(set, world);
    fireEvent.click(screen.getByRole("button", { name: /keep pose/i }));
    expect(world.dispose).toHaveBeenCalledTimes(1);
    expect(set.editor().isGesturing).toBe(false);
  });

  it("reset frees the native world exactly once", async () => {
    const world = fakeWorld();
    const set = mount(dynamicFixture());
    await runPhysics(set, world);
    fireEvent.click(screen.getByRole("button", { name: /reset preview/i }));
    expect(world.dispose).toHaveBeenCalledTimes(1);
    expect(set.editor().isGesturing).toBe(false);
  });

  it("can start another physics preview after Reset", async () => {
    const set = mount(dynamicFixture());
    const world = fakeWorld();
    await runPhysics(set, world);
    fireEvent.click(screen.getByRole("button", { name: /reset preview/i }));
    fireEvent.click(screen.getByRole("button", { name: /run physics/i }));
    await waitFor(() => expect(set.editor().isGesturing).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: /reset preview/i }));
    expect(set.editor().isGesturing).toBe(false);
  });

  it("rejects the run when the design changes while the engine loads", async () => {
    const gate = deferred<void>();
    const set = mount(dynamicFixture(), { ready: vi.fn(() => gate.promise) });
    openPanel();
    fireEvent.click(screen.getByRole("tab", { name: "Rigid body" }));
    fireEvent.click(screen.getByRole("button", { name: /run physics/i }));
    act(() => {
      set
        .editor()
        .dispatch({ type: "spatial", id: set.lidarId, pose: pose(9) });
    });
    gate.resolve();
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toMatch(
        /changed while the physics engine loaded/i,
      ),
    );
    // The world must never be built from geometry the author already left.
    expect(createWorld).not.toHaveBeenCalled();
    expect(set.editor().isGesturing).toBe(false);
    expect(set.stage.setSimulationActive).not.toHaveBeenCalledWith(true);
  });

  it("disposes a stale world built while the design changed mid-initialization", async () => {
    const worldGate = deferred<PhysicsWorld>();
    const world = fakeWorld();
    createWorld.mockImplementation(() => worldGate.promise);
    const set = mount(dynamicFixture());
    openPanel();
    fireEvent.click(screen.getByRole("tab", { name: "Rigid body" }));
    fireEvent.click(screen.getByRole("button", { name: /run physics/i }));
    await waitFor(() => expect(createWorld).toHaveBeenCalled());
    act(() => {
      set
        .editor()
        .dispatch({ type: "spatial", id: set.lidarId, pose: pose(9) });
    });
    worldGate.resolve(world as unknown as PhysicsWorld);
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toMatch(
        /changed while the physics engine initialized/i,
      ),
    );
    expect(world.dispose).toHaveBeenCalledTimes(1);
    expect(set.editor().isGesturing).toBe(false);
    expect(set.stage.setSimulationActive).not.toHaveBeenCalledWith(true);
  });

  it("disposes the world and restores the baseline when the initial pose is invalid", async () => {
    const world = fakeWorld();
    world.poses.mockImplementation(() => {
      throw new Error("Solver pose outside the ±10000 scene bounds");
    });
    const set = mount(dynamicFixture());
    createWorld.mockResolvedValue(world as unknown as PhysicsWorld);
    openPanel();
    fireEvent.click(screen.getByRole("tab", { name: "Rigid body" }));
    fireEvent.click(screen.getByRole("button", { name: /run physics/i }));
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain(
        "Solver pose outside the ±10000 scene bounds",
      ),
    );
    expect(world.dispose).toHaveBeenCalledTimes(1);
    expect(set.editor().isGesturing).toBe(false);
    expect(set.stage.setSimulationActive).toHaveBeenLastCalledWith(false);
    // The preview never became history.
    expect(set.editor().canUndo).toBe(false);
  });

  it("stops and disposes when solver output diverges during a step", async () => {
    const world = fakeWorld();
    const set = mount(dynamicFixture());
    await runPhysics(set, world);
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    world.poses.mockImplementation(() => {
      throw new Error("Solver produced a non-finite pose");
    });
    fireEvent.click(
      screen.getByRole("button", { name: /step one 1\/60 s frame/i }),
    );
    expect(screen.getByRole("status").textContent).toContain(
      "Solver produced a non-finite pose",
    );
    expect(world.dispose).toHaveBeenCalledTimes(1);
    expect(set.editor().isGesturing).toBe(false);
    expect(set.stage.setSimulationActive).toHaveBeenLastCalledWith(false);
    expect(set.active.at(-1)).toBe(false);
  });
});

describe("SimulationPanel contact export identity", () => {
  const lastExportJSON = async () => {
    const blob = downloads.mock.calls.at(-1)![0] as Blob;
    return JSON.parse(await blob.text());
  };

  it("labels a motion export with the recorded run after Reset and scenario deletion", async () => {
    const set = mount(fixture());
    const scenario = armMovingScenario(set);
    fireEvent.click(screen.getByRole("button", { name: /step 1 frame/i }));
    await waitFor(() => expect(set.editor().isGesturing).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: /reset preview/i }));
    // Scenario edits are possible again; they must not relabel old evidence.
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(set.editor().committedProject.motion?.scenarios ?? []).toHaveLength(
      0,
    );
    fireEvent.click(screen.getByRole("button", { name: /export json/i }));
    const json = await lastExportJSON();
    expect(json.source).toBe(scenario.name);
    expect(json.duration).toBeCloseTo(SAMPLE_STEP, 6);
    expect(json.sampledSpans).toHaveLength(1);
  });

  it("labels a rigid-body export as the physics run after Reset", async () => {
    const world = fakeWorld();
    createWorld.mockResolvedValue(world as unknown as PhysicsWorld);
    const set = mount(dynamicFixture());
    openPanel();
    fireEvent.click(screen.getByRole("tab", { name: "Rigid body" }));
    fireEvent.click(screen.getByRole("button", { name: /run physics/i }));
    await waitFor(() => expect(set.editor().isGesturing).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    fireEvent.click(
      screen.getByRole("button", { name: /step one 1\/60 s frame/i }),
    );
    fireEvent.click(screen.getByRole("button", { name: /reset preview/i }));
    fireEvent.click(screen.getByRole("button", { name: /export json/i }));
    const json = await lastExportJSON();
    expect(json.source).toBe("Rigid-body run");
    expect(json.duration).toBeCloseTo(SAMPLE_STEP, 6);
  });
});

describe("SimulationPanel rigid-body guard", () => {
  it("refuses to start without dynamic bodies and keeps the panel usable", async () => {
    const set = mount(fixture());
    openPanel();
    fireEvent.click(screen.getByRole("tab", { name: "Rigid body" }));
    fireEvent.click(screen.getByRole("button", { name: /run physics/i }));
    const status = await screen.findByRole("status");
    expect(status.textContent).toMatch(/no movable bodies/i);
    expect(set.active).toEqual([]);
    expect(set.stage.setSimulationActive).not.toHaveBeenCalledWith(true);
  });
});

describe("SimulationPanel physical material labels", () => {
  const openPhysicsTab = () => {
    openPanel();
    fireEvent.click(screen.getByRole("tab", { name: "Rigid body" }));
  };

  const rootLine = () =>
    document
      .querySelector(".simulation-roots li")
      ?.textContent?.replace(/\s+/g, " ");

  it("labels a density × volume mass as an estimate with its preset", () => {
    const p = fixture();
    const lidar = p.items[0];
    if (lidar.kind === "component")
      lidar.physical = {
        body: "dynamic",
        materialPreset: { id: "aluminium", version: 1 },
        volumeM3: 2,
      };
    mount(p);
    openPhysicsTab();
    const line = rootLine();
    expect(line).toContain("5400 kg");
    expect(line).toContain("density × volume estimate");
  });

  it("labels a declared mass without estimate wording", () => {
    mount(dynamicFixture());
    openPhysicsTab();
    const line = rootLine();
    expect(line).toContain("2 kg total (declared)");
    expect(line).not.toContain("estimate");
    expect(line).not.toContain("preset");
  });

});
