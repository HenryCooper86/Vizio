import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  Play,
  Pause,
  SkipForward,
  RotateCcw,
  Save,
} from "lucide-react";
import { applyCommand, type Command } from "../editor/commands";
import type { MotionScenario, SimulationFrame } from "../model/prototyping";
import { resolvePhysicalProfile } from "../model/physicalMaterials";
import type { ComponentItem, Pose3D, Project } from "../model/types";
import { createId } from "../model/id";
import type { CollisionFinding } from "../spatial/collisions";
import { downloadBlob, safeFilename } from "../export/export";
import { NumberField } from "../components/Fields";
import {
  MAX_KEYFRAMES,
  SAMPLE_STEP,
  TIME_EPSILON,
  addKeyframe,
  captureFrameData,
  evaluateMotionFrame,
  motionContext,
  removeKeyframe,
  setKeyframeTime,
  sortedKeyframes,
  unloadedGeometry,
  updateKeyframe,
  validateDuration,
  validateName,
  type MotionContext,
} from "./motion";
import { MotionPlayer, Stepper, MAX_SEEK_STEPS } from "./player";
import {
  CollisionTimeline,
  timelineCSV,
  timelineJSON,
  type ContactInterval,
  type TimelineSnapshot,
} from "./timeline";
import {
  DEFAULT_PHYSICS_CONFIG,
  MAX_SIM_SECONDS,
  PhysicsWorld,
  validateGravity,
} from "./physics";
import type { SimulationPanelProps } from "./types";
import "./simulation.css";

const UI_SYNC_INTERVAL_MS = 120;

type RunState = {
  kind: "motion" | "physics";
  /** Gesture base: the committed project when the run started. */
  base: Project;
  expectedCommitted: Project;
  scenarioId?: string;
  /** Scenario label captured at run start; survives later scenario edits. */
  scenarioName?: string;
  player?: MotionPlayer;
  context: MotionContext;
  timeline: CollisionTimeline;
  physics?: PhysicsWorld;
  stepper: Stepper;
  time: number;
  playing: boolean;
  raf: number;
  lastFrameTime: number;
  lastUiSync: number;
  timelineVersion: number;
  /** Set once the editor gesture exists; cleared while stopping. */
  armed: boolean;
  /** Internal stop in progress; the watchdog must not fight it. */
  finishing: boolean;
};

const formatTime = (t: number) => `${t.toFixed(2)} s`;

/** Mass text with provenance-free rounding; exponential for huge estimates. */
const formatMass = (kg: number) =>
  kg >= 1e7 ? `${kg.toExponential(3)} kg` : `${Number(kg.toPrecision(4))} kg`;

/**
 * Immutable identity of the run a timeline snapshot came from. Reset, tool
 * switches and scenario edits must never relabel already-sampled evidence.
 */
type RunRecord = {
  kind: "motion" | "physics";
  /** Display label: the rigid-body run or the scenario name at run start. */
  label: string;
  /** Visited duration in seconds when the record was taken. */
  duration: number;
};

const recordOf = (run: RunState): RunRecord => ({
  kind: run.kind,
  label:
    run.kind === "physics"
      ? "Rigid-body run"
      : (run.scenarioName ?? "Motion run"),
  duration: run.time,
});

/**
 * Simulation workspace: motion scenarios (captured keyframes interpolated on a
 * fixed 1/60 s grid) and rigid-body physics (Rapier). While a run is active
 * the panel owns the scene preview through one editor gesture; nothing is
 * autosaved — only an explicit Keep pose commits, as a single undo step.
 */
export function SimulationPanel({
  editor,
  getStage,
  onActiveChange,
}: SimulationPanelProps) {
  const [open, setOpen] = useState(false);
  const [tool, setTool] = useState<"motion" | "physics">("motion");
  const [scenarioId, setScenarioId] = useState<string | null>(null);
  const [captureTime, setCaptureTime] = useState(0);
  const [message, setMessage] = useState("");
  const [gravityInput, setGravityInput] = useState(9.81);
  const [physicsStatus, setPhysicsStatus] = useState<"idle" | "loading">(
    "idle",
  );
  const [physicsNote, setPhysicsNote] = useState("");
  const [runActive, setRunActive] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [seeking, setSeeking] = useState(false);
  const [seekTarget, setSeekTarget] = useState(0);
  const [displayTime, setDisplayTime] = useState(0);
  const [snapshot, setSnapshot] = useState<TimelineSnapshot>({
    contacts: [],
    visited: [],
    capped: false,
  });
  /** Identity of the run that produced `snapshot`; survives Reset/switches. */
  const [record, setRecord] = useState<RunRecord | null>(null);
  const runtimeRef = useRef<RunState | null>(null);
  const physicsTokenRef = useRef<object | null>(null);
  /** Non-null while a motion start awaits stage readiness. */
  const motionTokenRef = useRef<object | null>(null);
  const motionStartRef = useRef<Promise<RunState | null> | null>(null);
  const seekTokenRef = useRef<object | null>(null);
  const editorRef = useRef(editor);
  editorRef.current = editor;
  const onActiveChangeRef = useRef(onActiveChange);
  onActiveChangeRef.current = onActiveChange;
  const getStageRef = useRef(getStage);
  getStageRef.current = getStage;

  const scenarios = editor.committedProject.motion?.scenarios ?? [];
  const scenario = useMemo(
    () => scenarios.find((s) => s.id === scenarioId) ?? scenarios[0] ?? null,
    [scenarios, scenarioId],
  );
  const scenarioIdRef = useRef(scenario?.id);
  scenarioIdRef.current = scenario?.id;

  useEffect(() => {
    if (scenario && scenario.id !== scenarioId) setScenarioId(scenario.id);
  }, [scenario, scenarioId]);

  const dynamicRoots = useMemo(() => {
    const project = editor.committedProject;
    return [
      ...(project.vehicle ? [project.vehicle] : []),
      ...project.items.filter(
        (i): i is ComponentItem => i.kind === "component" && !i.mount,
      ),
    ]
      .filter((i) => i.physical?.body === "dynamic")
      .map((i) => {
        const resolved = resolvePhysicalProfile(i.physical);
        return {
          id: i.id,
          label: i.label,
          massKg: resolved.massKg,
          massSource: resolved.massSource,
          presetLabel: resolved.preset?.label,
          locked: i.locked,
        };
      });
  }, [editor.committedProject]);

  /** Push one evaluated frame: stage first, then the editor preview state. */
  const applyStep = useCallback(
    (run: RunState, time: number, physicsPoses?: Map<string, Pose3D>) => {
      const stage = getStageRef.current();
      const current = editorRef.current;
      // `armed` survives the synchronous window where the editor's rendered
      // isGesturing state has not caught up with beginGesture yet; external
      // gesture loss is caught by the committed-project watchdog below.
      if (!stage || !run.armed || run.finishing) return false;
      let frame: SimulationFrame;
      if (run.kind === "motion" && run.player) {
        frame = evaluateMotionFrame(run.player.scenario, time, run.context);
      } else {
        frame = { poses: Object.fromEntries(physicsPoses ?? []), joints: {} };
      }
      const command: Command = { type: "applySimulation", frame };
      const next = applyCommand(run.base, command);
      stage.update(
        next,
        current.selectedIds,
        current.partSelection,
        current.activeRobotControlId,
      );
      const findings = stage.checkCollisions();
      run.timeline.sample(time, findings);
      current.previewGesture(command);
      run.time = time;
      return true;
    },
    [],
  );

  const syncUi = useCallback((run: RunState, force = false) => {
    const now = performance.now();
    const timelineChanged = run.timeline.version !== run.timelineVersion;
    if (
      !force &&
      !timelineChanged &&
      now - run.lastUiSync < UI_SYNC_INTERVAL_MS
    )
      return;
    run.lastUiSync = now;
    run.timelineVersion = run.timeline.version;
    setDisplayTime(run.time);
    setPlaying(run.playing);
    setRecord(recordOf(run));
    if (timelineChanged || force) setSnapshot(run.timeline.snapshot());
  }, []);

  const stopLoop = useCallback((run: RunState) => {
    cancelAnimationFrame(run.raf);
    run.raf = 0;
    run.playing = false;
    run.timeline.finalize();
  }, []);

  const restoreBaseline = useCallback(
    (run: RunState) => {
      run.finishing = true;
      seekTokenRef.current = null;
      setSeeking(false);
      stopLoop(run);
      run.physics?.dispose();
      const stage = getStageRef.current();
      const current = editorRef.current;
      try {
        stage?.setSimulationActive(false);
      } catch {
        // The stage may already be torn down; the baseline project still stands.
      }
      stage?.update(
        current.committedProject,
        current.selectedIds,
        current.partSelection,
        current.activeRobotControlId,
      );
      onActiveChangeRef.current(false);
      runtimeRef.current = null;
      setRunActive(false);
      setPlaying(false);
    },
    [stopLoop],
  );

  /** User Reset: drop the preview, keep the sampled contact record. */
  const resetRun = useCallback(() => {
    const run = runtimeRef.current;
    if (!run) return;
    const last = run.timeline.snapshot();
    const lastRecord = recordOf(run);
    editorRef.current.cancelGesture();
    restoreBaseline(run);
    setSnapshot(last);
    setRecord(lastRecord);
    setDisplayTime(0);
    setMessage("Preview reset; the saved design is unchanged.");
  }, [restoreBaseline]);

  /** Explicit commit of the current preview as one undo step. */
  const keepPose = useCallback(() => {
    const run = runtimeRef.current;
    if (!run) return;
    run.finishing = true;
    run.armed = false;
    seekTokenRef.current = null;
    setSeeking(false);
    stopLoop(run);
    // Free the native world exactly as Reset/error/unmount do.
    run.physics?.dispose();
    run.physics = undefined;
    const last = run.timeline.snapshot();
    const lastRecord = recordOf(run);
    editorRef.current.commitGesture();
    try {
      getStageRef.current()?.setSimulationActive(false);
    } catch {
      // Stage may be gone; the committed project still stands.
    }
    onActiveChangeRef.current(false);
    runtimeRef.current = null;
    setRunActive(false);
    setPlaying(false);
    setSnapshot(last);
    setRecord(lastRecord);
    setMessage("Pose kept. Undo reverts it in one step.");
  }, [stopLoop]);

  /** External history change or gesture loss: stop without touching history. */
  const hardStop = useCallback(
    (reason: string) => {
      const run = runtimeRef.current;
      if (!run || run.finishing) return;
      const last = run.timeline.snapshot();
      const lastRecord = recordOf(run);
      editorRef.current.cancelGesture();
      restoreBaseline(run);
      setSnapshot(last);
      setRecord(lastRecord);
      setMessage(reason);
    },
    [restoreBaseline],
  );

  /**
   * One fixed physics step. Solver output that is non-finite or out of range
   * throws; the run then stops with the native world disposed and the
   * baseline restored, never a silently clamped frame.
   */
  const stepPhysics = useCallback(
    (run: RunState, nextTime: number): boolean => {
      try {
        run.physics?.step();
        return applyStep(run, nextTime, run.physics?.poses());
      } catch (error) {
        hardStop(
          error instanceof Error
            ? error.message
            : "Rigid-body simulation failed; the design is unchanged.",
        );
        return false;
      }
    },
    [applyStep, hardStop],
  );

  const loop = useCallback(
    (now: number) => {
      const run = runtimeRef.current;
      if (!run || !run.playing || run.finishing) return;
      const delta = Math.min((now - run.lastFrameTime) / 1000, 0.25);
      run.lastFrameTime = now;
      const { steps, capped } = run.stepper.advance(delta);
      if (capped) run.timeline.markCapped();
      let done = false;
      for (let i = 0; i < steps; i++) {
        if (run.kind === "motion" && run.player) {
          const step = run.player.stepForward();
          if (!applyStep(run, step.time)) return;
          if (step.done) {
            done = true;
            break;
          }
        } else {
          const nextTime = run.time + SAMPLE_STEP;
          if (nextTime > MAX_SIM_SECONDS) {
            done = true;
            break;
          }
          if (!stepPhysics(run, nextTime)) return;
        }
      }
      if (done) {
        run.playing = false;
        run.timeline.finalize();
        if (run.kind === "physics")
          setPhysicsNote(
            `Simulation time bound reached (${MAX_SIM_SECONDS} s); the run paused.`,
          );
        syncUi(run, true);
        return;
      }
      syncUi(run);
      run.raf = requestAnimationFrame(loop);
    },
    [applyStep, stepPhysics, syncUi],
  );

  const beginRun = useCallback(
    (kind: "motion" | "physics"): RunState | null => {
      const stage = getStageRef.current();
      const current = editorRef.current;
      if (!stage || runtimeRef.current) return null;
      if (document.hidden) {
        setMessage("Return to the foreground before starting a preview.");
        return null;
      }
      if (current.isGesturing) {
        setMessage("Finish or cancel the edit in progress, then simulate.");
        return null;
      }
      const run: RunState = {
        kind,
        base: current.committedProject,
        expectedCommitted: current.committedProject,
        context: motionContext(current.committedProject),
        timeline: new CollisionTimeline(),
        stepper: new Stepper(),
        time: 0,
        playing: false,
        raf: 0,
        lastFrameTime: performance.now(),
        lastUiSync: 0,
        timelineVersion: -1,
        armed: false,
        finishing: false,
      };
      runtimeRef.current = run;
      if (!current.beginGesture()) {
        runtimeRef.current = null;
        setMessage("Finish or cancel the edit in progress, then simulate.");
        return null;
      }
      run.armed = true;
      try {
        stage.setSimulationActive(true);
      } catch (error) {
        current.cancelGesture();
        runtimeRef.current = null;
        setMessage(
          error instanceof Error
            ? error.message
            : "Simulation could not start.",
        );
        return null;
      }
      setRunActive(true);
      onActiveChangeRef.current(true);
      return run;
    },
    [],
  );

  /**
   * Arms (or resumes) a motion run at a playhead; applies the first frame.
   * Startup waits for stage readiness: samples must describe the finished
   * render, never loading or failed geometry. If the design, the selected
   * scenario, or the project changes while models load, the start aborts.
   */
  const ensureMotionRun = useCallback(
    (fromTime: number): Promise<RunState | null> => {
      const existing = runtimeRef.current;
      if (existing) return Promise.resolve(existing);
      if (motionStartRef.current) return motionStartRef.current;
      const pending = (async () => {
        if (physicsTokenRef.current) {
          setMessage("The physics engine is still loading; wait for it first.");
          return null;
        }
        const stage = getStageRef.current();
        if (!stage) return null;
        const active =
          editorRef.current.committedProject.motion?.scenarios.find(
            (s) => s.id === scenario?.id,
          );
        if (!active) {
          setMessage("Create a scenario first.");
          return null;
        }
        const token = {};
        motionTokenRef.current = token;
        const source = editorRef.current.committedProject;
        try {
          await stage.ready();
          if (motionTokenRef.current !== token) return null;
          if (runtimeRef.current) {
            setMessage(
              "Another preview started while models loaded; reset it first.",
            );
            return null;
          }
          const current = editorRef.current;
          if (
            current.committedProject !== source ||
            current.isGesturing ||
            scenarioIdRef.current !== active.id
          ) {
            setMessage(
              "The design changed while models loaded; start the preview again.",
            );
            return null;
          }
          const unloaded = unloadedGeometry(source, stage.getCollisionRoots());
          if (unloaded.length) {
            setMessage(
              `Preview stopped before sampling: ${unloaded.join(", ")}. Wait for the upload to finish or remove the placeholder — placeholder geometry is never sampled.`,
            );
            return null;
          }
          const run = beginRun("motion");
          if (!run || run.kind !== "motion") return null;
          run.player = new MotionPlayer(active);
          run.scenarioId = active.id;
          run.scenarioName = active.name;
          run.player.seek(fromTime);
          if (!applyStep(run, run.player.time)) {
            hardStop("Simulation stopped: the preview could not be applied.");
            return null;
          }
          syncUi(run, true);
          return run;
        } catch (error) {
          if (motionTokenRef.current === token)
            setMessage(
              error instanceof Error
                ? error.message
                : "Models failed to load; the preview was not started.",
            );
          return null;
        } finally {
          if (motionTokenRef.current === token) motionTokenRef.current = null;
        }
      })();
      motionStartRef.current = pending;
      const clear = () => {
        if (motionStartRef.current === pending) motionStartRef.current = null;
      };
      void pending.then(clear, clear);
      return pending;
    },
    [applyStep, beginRun, hardStop, scenario, syncUi],
  );

  const startMotion = useCallback(
    async (play: boolean, fromTime = 0) => {
      const run = await ensureMotionRun(fromTime);
      if (!run || run.kind !== "motion" || !run.player) return;
      if (play && !run.playing && !run.finishing) {
        run.playing = true;
        run.lastFrameTime = performance.now();
        run.raf = requestAnimationFrame(loop);
        syncUi(run, true);
      }
    },
    [ensureMotionRun, loop, syncUi],
  );

  const togglePlay = useCallback(() => {
    const run = runtimeRef.current;
    if (!run) {
      if (tool === "motion") void startMotion(true, displayTime);
      return;
    }
    if (run.playing) {
      stopLoop(run);
      syncUi(run, true);
      return;
    }
    const player = run.player;
    // Only a playhead that actually reached the scenario end restarts; the
    // retained last grid sample below the duration resumes forward instead.
    if (
      run.kind === "motion" &&
      player &&
      player.scenario.duration - player.time <= TIME_EPSILON
    ) {
      player.seek(0);
      run.stepper.reset();
      run.timeline.reset();
    }
    run.playing = true;
    run.lastFrameTime = performance.now();
    run.raf = requestAnimationFrame(loop);
    syncUi(run, true);
  }, [displayTime, loop, startMotion, stopLoop, syncUi, tool]);

  const stepOnce = useCallback(() => {
    const existing = runtimeRef.current;
    if (!existing) {
      if (tool !== "motion") return;
      void (async () => {
        const started = await ensureMotionRun(displayTime);
        if (!started || !started.player) return;
        applyStep(started, started.player.stepForward().time);
        syncUi(started, true);
      })();
      return;
    }
    if (existing.playing) stopLoop(existing);
    if (existing.kind === "motion" && existing.player) {
      applyStep(existing, existing.player.stepForward().time);
    } else {
      const next = existing.time + SAMPLE_STEP;
      if (next > MAX_SIM_SECONDS) {
        setMessage(`Simulation time bound reached (${MAX_SIM_SECONDS} s).`);
        return;
      }
      if (!stepPhysics(existing, next)) return;
    }
    syncUi(existing, true);
  }, [
    applyStep,
    displayTime,
    ensureMotionRun,
    stepPhysics,
    stopLoop,
    syncUi,
    tool,
  ]);

  /** Resample every traversed frame in cancellable, short work slices. */
  const seek = useCallback(
    async (target: number): Promise<boolean> => {
      const run = runtimeRef.current;
      const player = run?.player;
      if (!run || run.kind !== "motion" || !player) return false;
      const token = {};
      seekTokenRef.current = token;
      setSeeking(true);
      if (run.playing) stopLoop(run);
      run.stepper.reset();
      const clamped = Math.min(Math.max(target, 0), player.scenario.duration);
      setSeekTarget(clamped);
      try {
        if (clamped < run.time) {
          run.timeline.reset();
          player.seek(0);
          if (!applyStep(run, 0))
            throw new Error("Preview could not be applied.");
        }
        const sliceMs = 8;
        let deadline = performance.now() + sliceMs;
        let steps = 0;
        while (run.time < clamped - TIME_EPSILON) {
          if (
            seekTokenRef.current !== token ||
            runtimeRef.current !== run ||
            run.finishing
          )
            return false;
          const next = player.stepForward().time;
          const time = Math.min(next, clamped);
          if (next > clamped) player.seek(clamped);
          if (!applyStep(run, time))
            throw new Error("Preview could not be applied.");
          steps++;
          if (
            run.time < clamped - TIME_EPSILON &&
            (steps >= MAX_SEEK_STEPS || performance.now() >= deadline)
          ) {
            syncUi(run, true);
            // Yield to input and paint without dropping any collision samples.
            await new Promise<void>((resolve) => setTimeout(resolve, 0));
            deadline = performance.now() + sliceMs;
            steps = 0;
          }
        }
        if (
          seekTokenRef.current !== token ||
          runtimeRef.current !== run ||
          run.finishing
        )
          return false;
        syncUi(run, true);
        return true;
      } catch (error) {
        hardStop(
          `Simulation stopped: ${error instanceof Error ? error.message : String(error)}`,
        );
        return false;
      } finally {
        if (seekTokenRef.current === token) {
          seekTokenRef.current = null;
          setSeeking(false);
        }
      }
    },
    [applyStep, hardStop, stopLoop, syncUi],
  );

  /**
   * Keyframe jump: seeks a live motion run, or opens a paused preview at the
   * keyframe when idle so the pose actually appears on stage. Reset/Keep work
   * on the resulting run like any other.
   */
  const goToTime = useCallback(
    async (time: number) => {
      setCaptureTime(time);
      const request = {};
      seekTokenRef.current = request;
      if (!runtimeRef.current) await startMotion(false, 0);
      if (seekTokenRef.current !== request) return;
      if (runtimeRef.current?.kind === "motion") await seek(time);
      else seekTokenRef.current = null;
    },
    [seek, startMotion],
  );

  const startPhysics = useCallback(async () => {
    if (runtimeRef.current || physicsTokenRef.current) return;
    const stage = getStageRef.current();
    if (!stage) return;
    const gravity = validateGravity(gravityInput);
    if (gravity === null) {
      setMessage("Gravity must be a number between 0 and 100 m/s².");
      return;
    }
    if (!dynamicRoots.length) {
      setMessage(
        "No movable bodies: mark a root Dynamic with a positive total mass in the Inspector first.",
      );
      return;
    }
    const token = {};
    physicsTokenRef.current = token;
    // Capture the exact source document; every async completion re-validates
    // it so a stale world is rejected and disposed, never previewed.
    const source = editorRef.current.committedProject;
    setPhysicsStatus("loading");
    setPhysicsNote("");
    setMessage("");
    try {
      // Source geometry must be the finished render, not a placeholder.
      await stage.ready();
      if (physicsTokenRef.current !== token) return;
      if (
        editorRef.current.committedProject !== source ||
        editorRef.current.isGesturing
      ) {
        setMessage(
          "The design changed while the physics engine loaded; run again.",
        );
        return;
      }
      const world = await PhysicsWorld.create(
        source,
        stage.getCollisionRoots(),
        { ...DEFAULT_PHYSICS_CONFIG, gravity },
      );
      if (physicsTokenRef.current !== token) {
        world.dispose();
        return;
      }
      if (
        editorRef.current.committedProject !== source ||
        editorRef.current.isGesturing
      ) {
        world.dispose();
        setMessage(
          "The design changed while the physics engine initialized; run again.",
        );
        return;
      }
      const run = beginRun("physics");
      if (!run) {
        world.dispose();
        if (runtimeRef.current)
          setMessage(
            "A preview started while the engine loaded; reset it first.",
          );
        return;
      }
      run.physics = world;
      if (world.plan.blocked.length)
        setPhysicsNote(
          `Kept fixed: ${world.plan.blocked
            .map((b) => `${b.label} — ${b.reason}`)
            .join("; ")}.`,
        );
      applyStep(run, 0, world.poses());
      run.playing = true;
      run.lastFrameTime = performance.now();
      run.raf = requestAnimationFrame(loop);
      syncUi(run, true);
    } catch (error) {
      if (physicsTokenRef.current !== token) return;
      const reason =
        error instanceof Error
          ? error.message
          : "Rigid-body simulation failed to start; the design is unchanged.";
      // A failure after the run armed (e.g. an invalid initial pose) must
      // dispose the native world and restore the baseline, not just report.
      if (runtimeRef.current) hardStop(reason);
      else setMessage(reason);
    } finally {
      if (physicsTokenRef.current === token) {
        physicsTokenRef.current = null;
        setPhysicsStatus("idle");
      }
    }
  }, [applyStep, beginRun, dynamicRoots, gravityInput, hardStop, loop, syncUi]);

  // External history/cancel guard: never keep imperative updates after the
  // gesture underneath a run is gone.
  useEffect(() => {
    const run = runtimeRef.current;
    if (!run || run.finishing) return;
    if (
      editor.committedProject !== run.expectedCommitted ||
      !editor.isGesturing
    ) {
      hardStop("Simulation stopped: the design history changed underneath it.");
    }
  }, [editor.committedProject, editor.isGesturing, hardStop]);

  // Project switches (2D view, other concepts) must not strand a preview or a
  // half-initialized physics world.
  useEffect(() => {
    return () => {
      physicsTokenRef.current = null;
      motionTokenRef.current = null;
      motionStartRef.current = null;
      seekTokenRef.current = null;
      const run = runtimeRef.current;
      if (run && !run.finishing) {
        run.finishing = true;
        stopLoop(run);
        run.physics?.dispose();
        editorRef.current.cancelGesture();
        try {
          getStageRef.current()?.setSimulationActive(false);
        } catch {
          // Stage already gone.
        }
        onActiveChangeRef.current(false);
        runtimeRef.current = null;
      }
    };
  }, [stopLoop]);

  // While a run owns the gesture, Escape and undo reset the preview instead of
  // undoing unrelated authored history.
  useEffect(() => {
    if (!runActive) return;
    const onKey = (event: KeyboardEvent) => {
      const run = runtimeRef.current;
      if (!run || run.finishing) return;
      const undo =
        (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z";
      if (event.key === "Escape" || undo) {
        event.preventDefault();
        event.stopPropagation();
        resetRun();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [resetRun, runActive]);

  // Background tabs pause; the stepper bound already limits catch-up.
  useEffect(() => {
    const onVisibility = () => {
      const run = runtimeRef.current;
      if (document.hidden && run?.playing) {
        stopLoop(run);
        syncUi(run, true);
      }
      if (
        document.hidden &&
        (motionTokenRef.current || physicsTokenRef.current)
      ) {
        motionTokenRef.current = null;
        motionStartRef.current = null;
        physicsTokenRef.current = null;
        setPhysicsStatus("idle");
        setMessage(
          "Preview startup cancelled in the background. Start again when ready.",
        );
      }
      if (document.hidden && seekTokenRef.current) {
        seekTokenRef.current = null;
        setSeeking(false);
        setMessage(
          "Seek paused in the background. Seek again to continue sampling.",
        );
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [stopLoop, syncUi]);

  const updateScenarios = useCallback((next: MotionScenario[]) => {
    if (runtimeRef.current) return;
    editorRef.current.dispatch({ type: "setMotionScenarios", scenarios: next });
  }, []);

  const keyframes = scenario ? sortedKeyframes(scenario) : [];

  const onCapture = () => {
    if (!scenario) return;
    const time = captureTime;
    if (!Number.isFinite(time) || time < 0 || time > scenario.duration) {
      setMessage(
        `Capture time must be within 0–${scenario.duration.toFixed(2)} s.`,
      );
      return;
    }
    const result = addKeyframe(
      scenario,
      captureFrameData(editor.committedProject),
      time,
    );
    if (!result.ok) {
      setMessage(result.error);
      return;
    }
    setMessage("");
    updateScenarios(
      scenarios.map((s) => (s.id === scenario.id ? result.scenario : s)),
    );
  };

  const onKeyframeTime = (id: string, value: string) => {
    if (!scenario) return;
    const result = setKeyframeTime(scenario, id, Number(value));
    if (!result.ok) {
      setMessage(result.error);
      return;
    }
    setMessage("");
    updateScenarios(
      scenarios.map((s) => (s.id === scenario.id ? result.scenario : s)),
    );
  };

  const onRecapture = (id: string) => {
    if (!scenario) return;
    updateScenarios(
      scenarios.map((s) =>
        s.id === scenario.id
          ? updateKeyframe(s, id, captureFrameData(editor.committedProject))
          : s,
      ),
    );
  };

  const onRemoveKeyframe = (id: string) => {
    if (!scenario) return;
    updateScenarios(
      scenarios.map((s) => (s.id === scenario.id ? removeKeyframe(s, id) : s)),
    );
  };

  const onExport = (format: "json" | "csv") => {
    // Label exports with the run that produced the snapshot, not whatever
    // scenario/tool happens to be selected after a Reset or switch.
    const run = runtimeRef.current;
    const meta = run ? recordOf(run) : record;
    const source = meta?.label ?? scenario?.name ?? "Motion run";
    const duration = meta?.duration ?? displayTime;
    const slug = meta?.kind === "physics" ? "rigid-body" : source;
    const name = `${safeFilename(
      editor.committedProject.name,
    )}-${slug}-contacts.${format}`;
    const content =
      format === "json"
        ? timelineJSON(snapshot, {
            project: editor.committedProject.name,
            source,
            duration,
          })
        : timelineCSV(snapshot);
    downloadBlob(
      new Blob([content], {
        type: format === "json" ? "application/json" : "text/csv",
      }),
      name,
    );
  };

  const onSelectContact = async (contact: ContactInterval) => {
    // Focus only after the requested pose is actually displayed.
    const run = runtimeRef.current;
    if (run?.kind === "motion" && !(await seek(contact.start))) return;
    if (run && runtimeRef.current !== run) return;
    const stage = getStage();
    const finding: CollisionFinding = {
      id: contact.key,
      a: contact.a,
      b: contact.b,
    };
    stage?.focusCollision?.(finding);
    stage?.setCollisionIsolation?.(finding);
  };

  const canSeek = runtimeRef.current?.kind === "motion";
  const runDuration = scenario?.duration ?? 0;
  const liveRun = runActive && runtimeRef.current;

  return (
    <section className="simulation-panel" aria-label="Simulation">
      <button
        type="button"
        className="simulation-toggle"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Simulate
        {liveRun && <span className="simulation-live">· live</span>}
        <ChevronDown size={12} />
      </button>
      {open && (
        <div className="simulation-body">
          <div className="simulation-tabs" role="tablist">
            {(["motion", "physics"] as const).map((t) => (
              <button
                key={t}
                role="tab"
                aria-selected={tool === t}
                disabled={runActive}
                onClick={() => setTool(t)}
              >
                {t === "motion" ? "Motion" : "Rigid body"}
              </button>
            ))}
          </div>
          {message && (
            <p className="simulation-message" role="status">
              {message}
            </p>
          )}
          {liveRun && (
            <div className="simulation-runbar">
              <button
                type="button"
                onClick={togglePlay}
                aria-label={playing ? "Pause" : "Play"}
                disabled={seeking}
              >
                {playing ? <Pause size={13} /> : <Play size={13} />}
              </button>
              <button
                type="button"
                onClick={stepOnce}
                aria-label="Step one 1/60 s frame"
                disabled={playing || seeking}
              >
                <SkipForward size={13} />
              </button>
              <button
                type="button"
                onClick={resetRun}
                aria-label="Reset preview"
              >
                <RotateCcw size={13} />
              </button>
              <button
                type="button"
                onClick={keepPose}
                aria-label="Keep pose (one undo step)"
              >
                <Save size={13} /> Keep pose
              </button>
              <span className="simulation-clock">
                {formatTime(displayTime)}
                {tool === "motion"
                  ? ` / ${runDuration.toFixed(2)} s`
                  : ` / ${MAX_SIM_SECONDS} s bound`}
                {seeking && " · sampling…"}
              </span>
            </div>
          )}
          {tool === "motion" ? (
            <>
              <div className="simulation-row">
                <select
                  value={scenario?.id ?? ""}
                  onChange={(e) => setScenarioId(e.target.value)}
                  disabled={runActive}
                  aria-label="Motion scenario"
                >
                  {scenarios.length === 0 && (
                    <option value="">No scenarios</option>
                  )}
                  {scenarios.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} · {s.duration.toFixed(1)}s · {s.keyframes.length}{" "}
                      keys
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={runActive}
                  onClick={() => {
                    const id = createId();
                    updateScenarios([
                      ...scenarios,
                      {
                        id,
                        name: `Scenario ${scenarios.length + 1}`,
                        duration: 6,
                        keyframes: [],
                      },
                    ]);
                    setScenarioId(id);
                  }}
                >
                  New
                </button>
                <button
                  type="button"
                  disabled={runActive || !scenario}
                  onClick={() => {
                    if (!scenario) return;
                    const name = validateName(
                      window.prompt("Scenario name", scenario.name) ?? "",
                    );
                    if (!name) {
                      setMessage("Names are 1–80 characters.");
                      return;
                    }
                    updateScenarios(
                      scenarios.map((s) =>
                        s.id === scenario.id ? { ...s, name } : s,
                      ),
                    );
                  }}
                >
                  Rename
                </button>
                <button
                  type="button"
                  disabled={runActive || !scenario}
                  onClick={() => {
                    if (!scenario) return;
                    updateScenarios(
                      scenarios.filter((s) => s.id !== scenario.id),
                    );
                    setScenarioId(null);
                  }}
                >
                  Delete
                </button>
              </div>
              {scenario && (
                <>
                  <div className="simulation-row">
                    <label>
                      Duration s
                      <NumberField
                        label="Scenario duration in seconds"
                        value={scenario.duration}
                        precision={2}
                        min={0.1}
                        max={120}
                        step={0.1}
                        disabled={runActive}
                        onCommit={(value) => {
                          const next = validateDuration(value);
                          if (next === null) {
                            setMessage("Duration must be 0.1–120 s.");
                            return;
                          }
                          updateScenarios(
                            scenarios.map((s) =>
                              s.id === scenario.id
                                ? { ...s, duration: next }
                                : s,
                            ),
                          );
                        }}
                      />
                    </label>
                    <label>
                      Capture at s
                      <NumberField
                        label="Capture time in seconds"
                        value={captureTime}
                        precision={3}
                        min={0}
                        max={scenario.duration}
                        step={SAMPLE_STEP}
                        disabled={runActive}
                        onCommit={setCaptureTime}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={onCapture}
                      disabled={runActive}
                    >
                      Capture keyframe
                    </button>
                  </div>
                  <p className="simulation-note">
                    Captures free-root poses and robot joints ({MAX_KEYFRAMES}{" "}
                    keyframes max). Mounted parts follow their host; detach to
                    animate independently. Edit the design between captures —
                    keyframes store what was captured.
                  </p>
                  {keyframes.length > 0 && (
                    <ul className="simulation-keys">
                      {keyframes.map((k) => (
                        <li key={k.id}>
                          <NumberField
                            label={`Keyframe time at ${k.time.toFixed(2)} s`}
                            value={k.time}
                            precision={6}
                            min={0}
                            max={scenario.duration}
                            step={SAMPLE_STEP}
                            disabled={runActive}
                            onCommit={(value) =>
                              onKeyframeTime(k.id, String(value))
                            }
                          />
                          <button
                            type="button"
                            disabled={runActive}
                            onClick={() => onRecapture(k.id)}
                          >
                            Recapture
                          </button>
                          <button
                            type="button"
                            onClick={() => goToTime(k.time)}
                          >
                            Go to
                          </button>
                          <button
                            type="button"
                            disabled={runActive}
                            onClick={() => onRemoveKeyframe(k.id)}
                          >
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {!liveRun && (
                    <div className="simulation-row">
                      <button
                        type="button"
                        className="simulation-play"
                        onClick={togglePlay}
                      >
                        <Play size={13} /> Play
                      </button>
                      <button
                        type="button"
                        className="simulation-play"
                        onClick={stepOnce}
                      >
                        <SkipForward size={13} /> Step 1 frame
                      </button>
                    </div>
                  )}
                  {liveRun && canSeek && (
                    <input
                      type="range"
                      min={0}
                      max={runDuration}
                      step={SAMPLE_STEP}
                      value={Math.min(
                        seeking ? seekTarget : displayTime,
                        runDuration,
                      )}
                      aria-label="Scrub scenario time"
                      onChange={(e) => seek(Number(e.target.value))}
                    />
                  )}
                </>
              )}
            </>
          ) : (
            <>
              <div className="simulation-row">
                <label>
                  Gravity m/s²
                  <NumberField
                    label="Gravity magnitude in m/s²"
                    value={gravityInput}
                    precision={2}
                    min={0}
                    max={100}
                    step={0.01}
                    disabled={runActive}
                    onCommit={setGravityInput}
                  />
                </label>
                {!liveRun && (
                  <button
                    type="button"
                    onClick={startPhysics}
                    disabled={physicsStatus === "loading"}
                  >
                    {physicsStatus === "loading"
                      ? "Loading engine…"
                      : "Run physics"}
                  </button>
                )}
              </div>
              <p className="simulation-note">
                Real Rapier rigid bodies on a static ground. Mount trees become
                one rigid compound governed by the free host's profile —
                member masses, volumes and presets are never added in;
                articulated robots are frozen rigid shapes (no joint
                dynamics). Contact friction/bounce come from manual profile
                values, else the selected physical material preset, else the
                0.5/0 run defaults — per-collider tuning estimates that Rapier
                averages between contacting surfaces, not measured pair data.
                Dynamic roots need a positive total mass, declared or a
                material density times an explicit material volume (a labeled
                estimate); volume is never inferred from shape or scale.
              </p>
              {dynamicRoots.length > 0 && (
                <ul className="simulation-roots">
                  {dynamicRoots.map((root) => (
                    <li key={root.id}>
                      {root.label}:{" "}
                      {root.massKg !== undefined &&
                      Number.isFinite(root.massKg) &&
                      root.massKg > 0
                        ? root.massSource === "density-volume"
                          ? `≈${formatMass(root.massKg)} total (density × volume estimate)`
                          : `${formatMass(root.massKg)} total (declared)`
                        : "no positive total mass — running is blocked until one is set"}
                      {root.presetLabel
                        ? ` · ${root.presetLabel} preset selected`
                        : ""}
                      {root.locked
                        ? " · a locked member keeps this compound fixed"
                        : ""}
                    </li>
                  ))}
                </ul>
              )}
              {physicsNote && <p className="simulation-note">{physicsNote}</p>}
            </>
          )}
          {(snapshot.contacts.length > 0 || snapshot.visited.length > 0) && (
            <div className="simulation-contacts">
              <h4>
                Contact timeline
                {snapshot.capped && (
                  <span className="simulation-capped">
                    {" "}
                    sampling incomplete
                  </span>
                )}
              </h4>
              <p className="simulation-note">
                Sampled at fixed 1/60 s steps on visited spans; brief contacts
                between samples can be missed. Click a contact to focus it
                {canSeek ? " and seek to its first sampled time" : ""}.
              </p>
              {snapshot.contacts.length === 0 ? (
                <p className="simulation-note">
                  No contacts sampled on visited spans.
                </p>
              ) : (
                <ul>
                  {snapshot.contacts.map((c) => (
                    <li key={`${c.key}-${c.start}`}>
                      <button type="button" onClick={() => onSelectContact(c)}>
                        {c.a.label} ↔ {c.b.label}
                      </button>
                      <span>
                        {formatTime(c.start)}–{formatTime(c.end)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="simulation-row">
                <button type="button" onClick={() => onExport("json")}>
                  Export JSON
                </button>
                <button type="button" onClick={() => onExport("csv")}>
                  Export CSV
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
