// The arm in 3D: the physics worker (./client.ts) and the three.js stage
// (./stage.ts), lazy-loaded by Sim3DPanel only for a design with an arm. The
// root carries the physics state for tests and tools: `data-sim3d` (loading,
// ready, failed) and `data-joints` (the arm's six joint angles in radians,
// MuJoCo's, in bus-ID order), so the physics can be checked without WebGL.

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { SIM3D } from "../i18n/sim3d";
import type { Lang } from "../i18n/lang";
import { useTheme } from "../ui/ThemeProvider";
import { ARM_JOINTS, toDegrees } from "./arm";
import { startPhysics, type PhysicsHandle } from "./client";
import type { SceneShape } from "./protocol";
import { Stage, webglAvailable, type Colors } from "./stage";

type Props = {
  /** Actuator targets, radians, in ARM_JOINTS order. */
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

export default function ArmView({ targets, live, active, lang, children }: Props) {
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
      s = new Stage(holder.current);
    } catch {
      return;
    }
    stage.current = s;
    if (shape.current) s.build(shape.current);
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => s.resize()) : null;
    ro?.observe(holder.current);
    return () => {
      ro?.disconnect();
      s.dispose();
      stage.current = null;
    };
  }, [webgl]);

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
  }, [theme, webgl]);

  useEffect(() => {
    stage.current?.setRunning(active && phase === "ready");
  }, [active, phase]);

  // The physics worker: started on mount and on Retry, ended on unmount.
  useEffect(() => {
    setPhase("loading");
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
    });
    physics.current = h;
    h.setTargets(latest.current.targets);
    h.setRunning(latest.current.live);
    return () => {
      h.dispose();
      physics.current = null;
    };
  }, [attempt]);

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
    <div className="sim3d-arm" ref={root} data-sim3d={phase} data-webgl={webgl ? "yes" : "no"}>
      <div className="sim3d-stage">
        {webgl ? (
          <div className="sim3d-canvas" ref={holder} role="application" aria-label={m.view} tabIndex={0} onKeyDown={onKey} />
        ) : (
          <p className="sim3d-message">{m.noWebgl}</p>
        )}
        <div className="sim3d-tools">
          <button type="button" className="icon-btn" title={m.resetTitle} disabled={phase !== "ready"} onClick={() => physics.current?.reset()}>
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
            {ARM_JOINTS.map((j, i) => (
              <tr key={j.id}>
                <th scope="row">
                  <span className="sim3d-id">{j.id}</span> {m.joints[i]}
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
