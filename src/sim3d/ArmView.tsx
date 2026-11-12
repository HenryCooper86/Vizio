// The arm in 3D: the physics worker (./client.ts) and the three.js stage
// (./stage.ts), lazy-loaded by Sim3DPanel only for a design with an arm. The
// root carries the physics state for tests and tools: `data-sim3d` (loading,
// ready, failed) and `data-joints` (the arm's six joint angles in radians,
// MuJoCo's, in bus-ID order), so the physics can be checked without WebGL.

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { SIM3D } from "../i18n/sim3d";
import type { Lang } from "../i18n/lang";
import { useTheme } from "../ui/ThemeProvider";
import { ROBOTS, toDegrees, type RobotId } from "./arm";
import { startPhysics, type PhysicsHandle } from "./client";
import type { SceneShape } from "./protocol";
import { GO2_VIEW, LARGE_VIEW, OP3_VIEW, SMALL_VIEW, SO101_VIEW, Stage, webglAvailable, type Colors, type ViewSetup } from "./stage";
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
  /** Notes shown beside the drawing, under the joint readout. */
  children?: ReactNode;
};

/** How often the readout (and the data-joints attribute) follows the physics. */
const READOUT_MS = 100;
const STEP = Math.PI / 18; // 10° a key press

const token = (el: Element, name: string, fallback: string) => getComputedStyle(el).getPropertyValue(name).trim() || fallback;

/** Where the camera starts for each robot. */
const VIEWS: Record<RobotId, ViewSetup> = {
  "so-arm100": SMALL_VIEW,
  "so-101": SO101_VIEW,
  "low-cost-arm": SMALL_VIEW,
  "robotis-op3": OP3_VIEW,
  "unitree-go2": GO2_VIEW,
  "comau-n220": LARGE_VIEW,
};

/** A joint's name in the readout: the arms share the six SO-ARM100 roles, the Comau has numbered axes. */
function jointLabel(robot: RobotId, i: number, m: Sim3dMessages): string {
  if (robot === "comau-n220") return m.axis(i + 1);
  if (robot === "robotis-op3") return m.op3Joints[i];
  if (robot === "unitree-go2") return m.go2Joints[i];
  return m.joints[i];
}

export default function ArmView({ robot, targets, live, active, lang, children }: Props) {
  const m = SIM3D[lang];
  const { theme } = useTheme();
  const root = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const shape = useRef<SceneShape | null>(null);
  const physics = useRef<PhysicsHandle | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);
  const [webgl] = useState(webglAvailable);
  const [angles, setAngles] = useState<number[] | null>(null);
  const latest = useRef({ targets, live });
  latest.current = { targets, live };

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
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => s.resize()) : null;
    ro?.observe(holder.current);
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
    };
    stage.current.setColors(colors);
  }, [theme, webgl, robot]);

  useEffect(() => {
    stage.current?.setRunning(active && phase === "ready");
  }, [active, phase]);

  // The physics worker: started on mount, on Retry and for another robot; ended on unmount.
  useEffect(() => {
    setPhase("loading");
    setAngles(null);
    shape.current = null;
    root.current?.removeAttribute("data-joints");
    let lastReadout = 0;
    const h = startPhysics({
      onReady(scene) {
        shape.current = scene;
        stage.current?.build(scene);
        setPhase("ready");
      },
      onFrame(f) {
        stage.current?.pose(f.xpos, f.xquat);
        const now = performance.now();
        if (now - lastReadout < READOUT_MS) return;
        lastReadout = now;
        const q = Array.from(f.qpos);
        root.current?.setAttribute("data-joints", q.map((x) => x.toFixed(4)).join(","));
        setAngles(q);
      },
      onFailed() {
        setPhase("failed");
      },
    }, undefined, robot);
    physics.current = h;
    h.setTargets(latest.current.targets);
    h.setRunning(latest.current.live);
    return () => {
      h.dispose();
      physics.current = null;
    };
  }, [attempt, robot]);

  useEffect(() => {
    physics.current?.setTargets(targets);
  }, [targets]);
  useEffect(() => {
    physics.current?.setRunning(live);
  }, [live]);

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
    <div className="sim3d-arm" ref={root} data-sim3d={phase} data-robot={robot} data-webgl={webgl ? "yes" : "no"}>
      <div className="sim3d-stage">
        {webgl ? (
          <div className="sim3d-canvas" ref={holder} role="application" aria-label={m.view} tabIndex={0} onKeyDown={onKey} />
        ) : (
          <p className="sim3d-message">{m.noWebgl}</p>
        )}
        <div className="sim3d-tools">
          <button type="button" className="icon-btn" title={robot === "comau-n220" ? m.resetTitleComau : robot === "so-arm100" ? m.resetTitle : m.resetTitlePlain} disabled={phase !== "ready"} onClick={() => physics.current?.reset()}>
            {m.reset}
          </button>
          {webgl && (
            <button type="button" className="icon-btn" onClick={() => stage.current?.resetView()}>
              {m.resetView}
            </button>
          )}
        </div>
        {phase === "loading" && <p className="sim3d-status" role="status">{m.loading}</p>}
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
              <tr key={j.id}>
                <th scope="row">
                  <span className="sim3d-id">{j.id}</span> {jointLabel(robot, i, m)}
                </th>
                <td>{angles ? m.degrees(toDegrees(angles[i])) : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {children}
      </div>
    </div>
  );
}
