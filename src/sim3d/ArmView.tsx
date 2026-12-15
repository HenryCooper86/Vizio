// The arm in 3D: the physics worker (./client.ts) and the three.js stage
// (./stage.ts), lazy-loaded by Sim3DPanel only for a design with an arm. The
// root carries the physics state for tests and tools: `data-sim3d` (loading,
// ready, failed) and `data-joints` (the arm's six joint angles in radians,
// MuJoCo's, in bus-ID order), so the physics can be checked without WebGL.

import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { SIM3D } from "../i18n/sim3d";
import { UI } from "../i18n/ui";
import type { Lang } from "../i18n/lang";
import { useTheme } from "../ui/ThemeProvider";
import { ROBOTS, toDegrees, type RobotId } from "./arm";
import { jointLabel } from "./jointNames";
import { MOVED_MS, movedJoints } from "./link";
import { startPhysics, type PhysicsHandle } from "./client";
import { SPEEDS, type SceneShape } from "./protocol";
import { DUO_VIEW, G2_VIEW, LITE3_VIEW, X30_VIEW, ASIMOV_VIEW, CRX_VIEW, FR3_VIEW, GO2_VIEW, LARGE_VIEW, S18_VIEW, SMALL_VIEW, SO101_VIEW, Stage, webglAvailable, type Colors, type ViewSetup } from "./stage";
import type { Sim3dMessages } from "../i18n/sim3d";

type Props = {
  /** Which robot to load and draw. Changing it starts the physics over with that robot's model. */
  robot: RobotId;
  /** Actuator targets, radians, in the robot's joint order. */
  targets: number[];
  /** Step the physics (the console is running). */
  live: boolean;
  /** The tab is showing: draw. */
  active: boolean;
  lang: Lang;
  /** The part that drives each joint (the diagram's servo), in joint order; null where none does. */
  jointParts?: readonly (string | null)[];
  /** The joint the diagram's selected part drives, or -1: its row and its link are marked. */
  selectedJoint?: number;
  /** The parts the view is pointing at (a joint that just moved, or one a row is over): the diagram marks them. */
  onMarkParts?(parts: string[]): void;
  /** Notes shown beside the drawing, under the joint readout. */
  children?: ReactNode;
};

/** Below this height (px) the drawing is too small to grab a link easily, and Grab says so (R167). */
const SMALL_VIEW_PX = 300;
/** How long the "fixed in place" note stays after a press on a fixed part. */
const FIXED_NOTE_MS = 3500;

/** How often the readout (and the data-joints attribute) follows the physics. */
const READOUT_MS = 100;
const STEP = Math.PI / 18; // 10° a key press

/** The view options, remembered on this device (R164). */
export const VIEW_KEY = "vizio-maker-v1:sim3d-view";
type Options = { wireframe: boolean; axes: boolean; contacts: boolean; follow: boolean };
const NO_OPTIONS: Options = { wireframe: false, axes: false, contacts: false, follow: false };
const OPTION_KEYS = ["wireframe", "axes", "contacts", "follow"] as const;

function storedOptions(): Options {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(VIEW_KEY) ?? "null");
    if (!raw || typeof raw !== "object") return NO_OPTIONS;
    const o = raw as Record<string, unknown>;
    return { wireframe: o.wireframe === true, axes: o.axes === true, contacts: o.contacts === true, follow: o.follow === true };
  } catch {
    return NO_OPTIONS;
  }
}

const toRadians = (deg: number) => (deg * Math.PI) / 180;

const token = (el: Element, name: string, fallback: string) => getComputedStyle(el).getPropertyValue(name).trim() || fallback;

/** Where the camera starts for each robot. */
const VIEWS: Record<RobotId, ViewSetup> = {
  "so-arm100": SMALL_VIEW,
  "so-101": SO101_VIEW,
  "low-cost-arm": SMALL_VIEW,
  "unitree-go2": GO2_VIEW,
  "comau-n220": LARGE_VIEW,
  "franka-fr3": FR3_VIEW,
  "fanuc-crx10ia": CRX_VIEW,
  "comau-s18": S18_VIEW,
  "asimov-1": ASIMOV_VIEW,
  "deep-lite3": LITE3_VIEW,
  "deep-x30": X30_VIEW,
  "deep-m20": X30_VIEW,
  "franka-fr3-duo": DUO_VIEW,
  "fanuc-crx5ia": FR3_VIEW,
  "fanuc-crx20ial": CRX_VIEW,
  "agibot-g2": G2_VIEW,
};

export default function ArmView({ robot, targets, live, active, lang, jointParts = [], selectedJoint = -1, onMarkParts, children }: Props) {
  const m = SIM3D[lang];
  const { theme } = useTheme();
  const root = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const shape = useRef<SceneShape | null>(null);
  const physics = useRef<PhysicsHandle | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "failed">("loading");
  /** While loading: files arrived out of files needed, once the worker has said. */
  const [loaded, setLoaded] = useState<{ done: number; total: number } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [webgl] = useState(webglAvailable);
  const [angles, setAngles] = useState<number[] | null>(null);
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [grab, setGrab] = useState(false);
  const [options, setOptions] = useState<Options>(storedOptions);
  /** Joints set by hand, radians, in the robot's joint order; null follows the servo. Kept per robot. */
  const [hold, setHold] = useState<{ robot: RobotId; ctrl: (number | null)[] }>({ robot, ctrl: [] });
  const held = hold.robot === robot ? hold.ctrl : [];
  const [time, setTime] = useState(0);
  /** The body last grabbed, which Follow keeps in view; the pull under way. */
  const [grabbed, setGrabbed] = useState<{ robot: RobotId; body: number } | null>(null);
  const pulling = useRef<{ body: number; local: [number, number, number]; pointer: number } | null>(null);
  /** What the pointer is over in Grab mode (R167): a part a pull moves, one fixed in place, or neither; "pulling" during a pull. */
  const [over, setOver] = useState<"movable" | "fixed" | "pulling" | null>(null);
  const [fixedNote, setFixedNote] = useState(false);
  const fixedTimer = useRef(0);
  const hoverFrame = useRef(0);
  /** The drawing is short enough that the robot's parts are hard to hit. */
  const [small, setSmall] = useState(false);
  /** Joints whose target just changed (their row and link are marked for MOVED_MS), and the row the pointer or focus is on. */
  const [moving, setMoving] = useState<ReadonlySet<number>>(new Set());
  const [overRow, setOverRow] = useState(-1);
  const lastTargets = useRef<number[] | null>(null);
  const movedTimers = useRef(new Map<number, number>());
  const speedId = useId();
  const running = live && !paused;
  const latest = useRef({ targets, running, speed, held, contacts: options.contacts });
  latest.current = { targets, running, speed, held, contacts: options.contacts };

  // The stage: made once, when WebGL is there, and freed on unmount.
  useEffect(() => {
    if (!webgl || !holder.current) return;
    let s: Stage;
    try {
      s = new Stage(holder.current, VIEWS[robot]);
    } catch {
      return;
    }
    stage.current = s;
    const el = holder.current;
    const ro =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(() => {
            s.resize();
            setSmall(el.clientHeight > 0 && el.clientHeight < SMALL_VIEW_PX);
          })
        : null;
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      s.dispose();
      stage.current = null;
    };
    // A new stage for a new robot: the physics effect below builds the scene into it when the worker is ready.
  }, [webgl, robot]);

  // The theme's colours, read from the page's own tokens.
  useEffect(() => {
    const el = root.current;
    if (!el || !stage.current) return;
    const colors: Colors = {
      background: token(el, "--panel-2", "#f4f6f8"),
      floor: token(el, "--panel", "#ffffff"),
      grid: token(el, "--line", "#d3d9de"),
      mark: token(el, "--accent", ""),
    };
    stage.current.setColors(colors);
  }, [theme, webgl, robot]);

  useEffect(() => {
    stage.current?.setRunning(active && phase === "ready");
  }, [active, phase]);

  // The physics worker: started on mount, on Retry and for another robot; ended on unmount.
  useEffect(() => {
    setPhase("loading");
    setLoaded(null);
    setAngles(null);
    shape.current = null;
    root.current?.removeAttribute("data-joints");
    let lastReadout = 0;
    let pending: { q: number[]; time: number } | null = null;
    let flush: ReturnType<typeof setTimeout> | undefined;
    const readout = () => {
      clearTimeout(flush);
      flush = undefined;
      if (!pending) return;
      lastReadout = performance.now();
      root.current?.setAttribute("data-joints", pending.q.map((x) => x.toFixed(4)).join(","));
      root.current?.setAttribute("data-time", pending.time.toFixed(3));
      setAngles(pending.q);
      setTime(pending.time);
      pending = null;
    };
    const h = startPhysics({
      onReady(scene) {
        shape.current = scene;
        stage.current?.build(scene);
        setPhase("ready");
      },
      onFrame(f) {
        stage.current?.pose(f.xpos, f.xquat);
        if (f.contacts) stage.current?.setContacts(f.contacts);
        // The readout follows at most every READOUT_MS, and always ends on the latest frame (the one a pause or a step leaves).
        pending = { q: Array.from(f.qpos), time: f.time };
        const wait = READOUT_MS - (performance.now() - lastReadout);
        if (wait <= 0) readout();
        else flush ??= setTimeout(readout, wait);
      },
      onProgress(done, total) {
        setLoaded({ done, total });
      },
      onFailed() {
        setPhase("failed");
      },
    }, undefined, robot);
    physics.current = h;
    h.setTargets(latest.current.targets);
    h.setSpeed(latest.current.speed);
    h.hold(latest.current.held);
    h.showContacts(latest.current.contacts);
    h.setRunning(latest.current.running);
    pulling.current = null;
    return () => {
      clearTimeout(flush);
      h.dispose();
      physics.current = null;
    };
  }, [attempt, robot]);

  useEffect(() => {
    physics.current?.setTargets(targets);
    // Which servos were just told something new: their rows, links and diagram parts are marked for a moment.
    const moved = phase === "ready" ? movedJoints(lastTargets.current, targets) : [];
    lastTargets.current = targets;
    if (moved.length === 0) return;
    const bodies = shape.current?.jointBodies ?? [];
    stage.current?.flash(moved.map((i) => bodies[i]).filter((b): b is number => typeof b === "number" && b >= 0));
    setMoving((was) => new Set([...was, ...moved]));
    for (const i of moved) {
      window.clearTimeout(movedTimers.current.get(i));
      movedTimers.current.set(
        i,
        window.setTimeout(() => {
          movedTimers.current.delete(i);
          setMoving((was) => {
            const next = new Set(was);
            next.delete(i);
            return next;
          });
        }, MOVED_MS),
      );
    }
  }, [targets, phase]);
  useEffect(() => () => movedTimers.current.forEach((t) => window.clearTimeout(t)), []);

  // The joint pointed at (a row under the pointer or focus, else the diagram's selected servo) is tinted in 3D; the parts
  // of every marked joint go to the diagram.
  const pointedJoint = overRow >= 0 ? overRow : selectedJoint;
  useEffect(() => {
    const bodies = shape.current?.jointBodies ?? [];
    stage.current?.point(phase === "ready" && pointedJoint >= 0 ? (bodies[pointedJoint] ?? null) : null);
  }, [pointedJoint, phase]);
  const markedParts = [...new Set([...moving, ...(overRow >= 0 ? [overRow] : [])].map((i) => jointParts[i]).filter((x): x is string => !!x))].sort().join(",");
  useEffect(() => {
    onMarkParts?.(markedParts ? markedParts.split(",") : []);
  }, [markedParts, onMarkParts]);
  useEffect(() => () => onMarkParts?.([]), [onMarkParts]);
  useEffect(() => {
    physics.current?.setRunning(running);
  }, [running]);
  useEffect(() => {
    physics.current?.setSpeed(speed);
  }, [speed]);
  const heldKey = held.map((x) => (x === null || x === undefined ? "" : x.toFixed(4))).join(",");
  useEffect(() => {
    physics.current?.hold(latest.current.held);
  }, [heldKey]);

  // The view options: what the stage draws, whether frames carry contacts, and the body the camera follows.
  const tip = phase === "ready" ? (shape.current?.jointBodies.at(-1) ?? null) : null;
  const followed = options.follow ? (grabbed?.robot === robot ? grabbed.body : tip) : null;
  useEffect(() => {
    if (phase !== "ready") return;
    stage.current?.setOptions(options);
    stage.current?.setFollow(followed);
    physics.current?.showContacts(options.contacts);
  }, [options, followed, phase]);
  useEffect(() => {
    stage.current?.setOrbit(!grab);
  }, [grab, phase, robot]);

  const setOption = (key: keyof Options, on: boolean) => {
    const next = { ...options, [key]: on };
    setOptions(next);
    try {
      localStorage.setItem(VIEW_KEY, JSON.stringify(next));
    } catch {
      /* storage is off: the choice lasts for this visit */
    }
  };

  const setJoint = (i: number, degrees: number) => {
    const ctrl = Array.from({ length: ROBOTS[robot].joints.length }, (_, k) => held[k] ?? null);
    const [lo, hi] = ROBOTS[robot].joints[i].range;
    ctrl[i] = Math.min(hi, Math.max(lo, toRadians(degrees)));
    setHold({ robot, ctrl });
  };
  const heldCount = held.filter((x) => typeof x === "number").length;

  // Grab: a press on a link starts a pull, the drag moves its target, and letting go ends it.
  const endPull = () => {
    if (!pulling.current) return;
    pulling.current = null;
    setOver(null);
    physics.current?.release();
    stage.current?.setPull(null);
  };
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!grab || phase !== "ready" || !stage.current) return;
    const hit = stage.current.pick(e.clientX, e.clientY);
    if (!hit) return;
    // A part welded to the world (an arm's base, the held humanoid's body) can't be pulled: say so, and pull nothing.
    if (shape.current?.movable && !shape.current.movable[hit.body]) {
      setOver("fixed");
      setFixedNote(true);
      window.clearTimeout(fixedTimer.current);
      fixedTimer.current = window.setTimeout(() => setFixedNote(false), FIXED_NOTE_MS);
      return;
    }
    setFixedNote(false);
    setOver("pulling");
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* a pointer that is already gone */
    }
    pulling.current = { body: hit.body, local: hit.local, pointer: e.pointerId };
    setGrabbed({ robot, body: hit.body });
    physics.current?.pull(hit.body, hit.local, hit.world);
    stage.current.setPull({ body: hit.body, local: hit.local, target: hit.world });
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const p = pulling.current;
    // Not pulling: what is under the pointer sets the cursor, once a frame at most.
    if (!p && grab && phase === "ready" && stage.current && e.pointerType !== "touch" && !hoverFrame.current) {
      const { clientX, clientY } = e;
      hoverFrame.current = requestAnimationFrame(() => {
        hoverFrame.current = 0;
        const hit = stage.current?.pick(clientX, clientY);
        setOver(!hit ? null : shape.current?.movable && !shape.current.movable[hit.body] ? "fixed" : "movable");
      });
    }
    if (!p || p.pointer !== e.pointerId || !stage.current) return;
    const target = stage.current.dragTo(e.clientX, e.clientY);
    if (!target) return;
    physics.current?.pull(p.body, p.local, target);
    stage.current.setPull({ body: p.body, local: p.local, target });
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (pulling.current?.pointer === e.pointerId) endPull();
  };
  useEffect(
    () => () => {
      cancelAnimationFrame(hoverFrame.current);
      window.clearTimeout(fixedTimer.current);
    },
    [],
  );
  useEffect(() => {
    if (!grab) {
      setOver(null);
      setFixedNote(false);
    }
    if (!grab) endPull();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grab]);

  const onKey = (e: KeyboardEvent) => {
    const s = stage.current;
    if (!s) return;
    if (e.key === "ArrowLeft") s.orbit(-STEP, 0);
    else if (e.key === "ArrowRight") s.orbit(STEP, 0);
    else if (e.key === "ArrowUp") s.orbit(0, -STEP);
    else if (e.key === "ArrowDown") s.orbit(0, STEP);
    else if (e.key === "+" || e.key === "=") s.orbit(0, 0, 0.85);
    else if (e.key === "-" || e.key === "_") s.orbit(0, 0, 1 / 0.85);
    else return;
    e.preventDefault();
  };

  return (
    <div className="sim3d-arm" ref={root} data-sim3d={phase} data-robot={robot} data-webgl={webgl ? "yes" : "no"} data-paused={paused ? "yes" : "no"} data-held={heldCount}>
      <div className="sim3d-stage">
        {webgl ? (
          <div
            className={grab ? `sim3d-canvas is-grab${over ? ` is-${over}` : ""}` : "sim3d-canvas"}
            data-grab-over={grab ? (over ?? "") : undefined}
            ref={holder}
            role="application"
            aria-label={m.view}
            tabIndex={0}
            onKeyDown={onKey}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onPointerLeave={() => !pulling.current && setOver(null)}
          />
        ) : (
          <p className="sim3d-message">{m.noWebgl}</p>
        )}
        <div className="sim3d-tools">
          <button type="button" className="icon-btn" aria-pressed={paused} disabled={phase !== "ready"} onClick={() => setPaused((p) => !p)}>
            {paused ? m.play : m.pause}
          </button>
          <button type="button" className="icon-btn" title={m.stepTitle} disabled={phase !== "ready" || !paused} onClick={() => physics.current?.step()}>
            {m.step}
          </button>
          <span className="sim3d-speed">
            <label htmlFor={speedId}>{m.speed}</label>
            <select id={speedId} data-sim3d-speed="" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
              {SPEEDS.map((f) => (
                <option key={f} value={f}>
                  {m.speedOption(f)}
                </option>
              ))}
            </select>
          </span>
          <button type="button" className="icon-btn" title={robot === "comau-n220" ? m.resetTitleComau : robot === "so-arm100" ? m.resetTitle : m.resetTitlePlain} disabled={phase !== "ready"} onClick={() => physics.current?.reset()}>
            {m.reset}
          </button>
          {webgl && (
            <button type="button" className="icon-btn" onClick={() => stage.current?.resetView()}>
              {m.resetView}
            </button>
          )}
          {webgl && (
            <button type="button" className="icon-btn" aria-pressed={grab} title={m.grabTitle} disabled={phase !== "ready"} onClick={() => setGrab((g) => !g)}>
              {m.grab}
            </button>
          )}
          {webgl && (
            <details className="sim3d-options">
              <summary className="icon-btn">{m.viewOptions}</summary>
              <div>
                {OPTION_KEYS.map((key) => (
                  <label key={key} title={key === "follow" ? m.followTitle : undefined}>
                    <input type="checkbox" data-sim3d-option={key} checked={options[key]} onChange={(e) => setOption(key, e.target.checked)} /> {m[key]}
                  </label>
                ))}
              </div>
            </details>
          )}
        </div>
        {phase === "ready" && <p className="sim3d-time" data-sim3d-time="">{m.time(time.toFixed(1))}</p>}
        {grab && phase === "ready" && (
          <p className="sim3d-hint" data-grab-hint="">
            {fixedNote ? m.grabFixed : small ? `${m.grabHint} ${m.grabSmall(UI[lang].panel.larger)}` : m.grabHint}
          </p>
        )}
        {phase === "loading" && (
          <div className="sim3d-status sim3d-loading" role="status" data-sim3d-loading={loaded ? `${loaded.done}/${loaded.total}` : ""}>
            <p>{m.loading}</p>
            {/* No value yet: the bar runs without an end until the worker says how much there is. */}
            <progress aria-label={m.loading} max={loaded?.total} value={loaded?.done} />
            {loaded && <p className="sim3d-loading-count">{m.loadingFiles(loaded.done, loaded.total)}</p>}
          </div>
        )}
        {phase === "failed" && (
          <div className="sim3d-status" role="alert">
            <p>{m.failed}</p>
            <button type="button" className="icon-btn" onClick={() => setAttempt((n) => n + 1)}>
              {m.retry}
            </button>
          </div>
        )}
      </div>
      <div className="sim3d-side">
        <table className="sim3d-readout" aria-label={m.readout}>
          <tbody>
            {ROBOTS[robot].joints.map((j, i) => (
              <tr
                key={j.id}
                className={[moving.has(i) ? "is-moving" : "", pointedJoint === i ? "is-pointed" : ""].filter(Boolean).join(" ") || undefined}
                data-joint-part={jointParts[i] ?? undefined}
                data-moving={moving.has(i) ? "yes" : undefined}
                onPointerEnter={() => setOverRow(i)}
                onPointerLeave={() => setOverRow(-1)}
                onFocus={() => setOverRow(i)}
                onBlur={() => setOverRow(-1)}
              >
                <th scope="row">
                  <span className="sim3d-id">{j.id}</span> {jointLabel(robot, i, m)}
                </th>
                <td>
                  <input
                    type="range"
                    className={typeof held[i] === "number" ? "sim3d-slider is-held" : "sim3d-slider"}
                    aria-label={m.setJoint(jointLabel(robot, i, m))}
                    min={Math.ceil((j.range[0] * 180) / Math.PI)}
                    max={Math.floor((j.range[1] * 180) / Math.PI)}
                    step={1}
                    disabled={phase !== "ready"}
                    value={typeof held[i] === "number" ? toDegrees(held[i]!) : angles && Number.isFinite(angles[i]) ? toDegrees(angles[i]) : 0}
                    onChange={(e) => setJoint(i, Number(e.target.value))}
                  />
                </td>
                <td>{angles && Number.isFinite(angles[i]) ? m.degrees(toDegrees(angles[i])) : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {heldCount > 0 && (
          <p className="sim3d-note" data-sim3d-held="">
            {m.heldNote(heldCount)}{" "}
            <button type="button" className="icon-btn" onClick={() => setHold({ robot, ctrl: [] })}>
              {m.release}
            </button>
          </p>
        )}
        {children}
      </div>
    </div>
  );
}
