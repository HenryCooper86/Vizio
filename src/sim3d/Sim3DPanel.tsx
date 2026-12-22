// The bottom panel's 3D tab (lazy-loaded from App the first time the tab
// opens, then kept mounted while another tab shows, as the console is). It
// shows the SO-ARM100 when the design has STS3215 servos with bus IDs 1–6,
// moving as the console's simulated servos move, and otherwise says what it
// needs. three.js, MuJoCo and the model load only with ArmView, so a design
// without an arm fetches none of them.

import { lazy, useId, useMemo, useState } from "react";
import { Loaded } from "../ui/Loaded";
import type { Design } from "../design/types";
import { CONSOLE } from "../i18n/console";
import { exampleText } from "../i18n/examples";
import type { Lang } from "../i18n/lang";
import { BENCH } from "../i18n/bench";
import { SIM3D, type Sim3dMessages } from "../i18n/sim3d";
import type { Run } from "../picture/useHands";
import type { SimVisual } from "../sim/types";
import { jointOfPart, jointParts } from "./link";
import { ARM_JOINTS, ROBOT_IDS, ROBOTS, armIn, defaultRobotFor, isRobotId, jointTargets, type RobotId } from "./arm";
import { moveHelp } from "./commands";
import "./sim3d.css";

/** The example whose design has every joint of the arm. */
export const ARM_EXAMPLE = "esp32-bus-arm";
/** The example with a servo for every joint of the robots that have more than six (R163). */
export const HUMANOID_EXAMPLE = "pi5-humanoid";
/** How many servos that example has: bus IDs 1 to 20. */
const HUMANOID_SERVOS = 20;
export type RobotExample = typeof ARM_EXAMPLE | typeof HUMANOID_EXAMPLE;

/** Each robot's attribution line. */
const CREDIT: Record<RobotId, (m: Sim3dMessages) => string> = {
  "so-arm100": (m) => m.credit,
  "so-101": (m) => m.so101Credit,
  "low-cost-arm": (m) => m.lowCostCredit,
  "unitree-go2": (m) => m.go2Credit,
  "comau-n220": (m) => m.comauCredit,
  "franka-fr3": (m) => m.fr3Credit,
  "fanuc-crx10ia": (m) => m.crxCredit,
  "comau-s18": (m) => m.s18Credit,
  "asimov-1": (m) => m.asimovCredit,
  "deep-lite3": (m) => m.deepCredit("Lite3"),
  "deep-x30": (m) => m.deepCredit("X30"),
  "deep-m20": (m) => m.deepCredit("M20"),
  "franka-fr3-duo": (m) => m.duoCredit,
  "fanuc-crx5ia": (m) => m.crxOtherCredit("CRX-5iA"),
  "fanuc-crx20ial": (m) => m.crxOtherCredit("CRX-20iA/L"),
  "agibot-g2": (m) => m.g2Credit,
};

/** The arms from their makers' SimReady packages (R168): each gets the same note, with its name and joint count. */
const SIMREADY_ARMS: RobotId[] = ["franka-fr3", "fanuc-crx10ia", "comau-s18", "franka-fr3-duo", "fanuc-crx5ia", "fanuc-crx20ial"];
/** DEEP Robotics' quadrupeds (R172). */
const DOGS: RobotId[] = ["deep-lite3", "deep-x30", "deep-m20"];

const ArmView = lazy(() => import("./ArmView"));
const BenchView = lazy(() => import("../bench/BenchView"));

/** What the tab shows (R165): the bench, or a robot. Unset: a robot when the design has an arm, else the bench. */
export type Scene3d = "bench" | "robot";
export const SCENE_KEY = "vizio-maker-v1:sim3d-scene";
function storedScene(): Scene3d | null {
  try {
    const v = localStorage.getItem(SCENE_KEY);
    return v === "bench" || v === "robot" ? v : null;
  } catch {
    return null;
  }
}

/**
 * The robot the maker chose for each design (R167), by design id: a convenience kept on this device,
 * never part of a design. One choice for every design made an arm open on the humanoid; now a design
 * without a choice opens on its own default (`defaultRobotFor`).
 */
export const ROBOTS_KEY = "vizio-maker-v1:sim3d-robots";
/** The old single choice for every design (R162), read no more and removed. */
export const ROBOT_KEY = "vizio-maker-v1:sim3d-robot";
/** How many designs' choices are kept; the oldest go first. */
export const ROBOT_CHOICES_MAX = 100;

function storedChoices(): Record<string, RobotId> {
  try {
    localStorage.removeItem(ROBOT_KEY);
    const raw: unknown = JSON.parse(localStorage.getItem(ROBOTS_KEY) ?? "null");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw as Record<string, unknown>).filter((e): e is [string, RobotId] => isRobotId(e[1])));
  } catch {
    return {};
  }
}

function storeChoice(designId: string, robot: RobotId) {
  try {
    const all = storedChoices();
    delete all[designId];
    all[designId] = robot;
    const ids = Object.keys(all);
    for (const id of ids.slice(0, Math.max(0, ids.length - ROBOT_CHOICES_MAX))) delete all[id];
    localStorage.setItem(ROBOTS_KEY, JSON.stringify(all));
  } catch {
    /* storage is off: the choice lasts for this visit */
  }
}

type Props = {
  design: Design;
  /** The console's simulated devices' visuals, by part id; null while the console isn't running. */
  visuals: ReadonlyMap<string, SimVisual> | null;
  lang: Lang;
  /** The 3D tab is showing. */
  active: boolean;
  /** The console is running (its tab or this one is showing): the physics steps. */
  live: boolean;
  /** Opens the example that has a whole arm (R160); left out where a design can't be opened. */
  onOpenArm?(example: RobotExample): void;
  /** The part selected in the diagram: when it is a servo that drives a joint, that joint is marked here. */
  selectedPart?: string | null;
  /** Says which parts the view is pointing at (a joint that just moved, or one a row is over), so the diagram can mark them. */
  onMarkParts?(parts: string[]): void;
  /** The console's hands for the bench's controls (R215); absent without a board. */
  run?: Run;
};

export default function Sim3DPanel({ design, visuals, lang, active, live, onOpenArm, selectedPart, onMarkParts, run }: Props) {
  const m = SIM3D[lang];
  // This design's choice, else its default; a choice made this visit is kept here too, for when storage is off.
  const [picked, setPicked] = useState<Record<string, RobotId>>(storedChoices);
  const robot: RobotId = picked[design.id] ?? defaultRobotFor(design);
  const arm = useMemo(() => armIn(design, ROBOTS[robot]), [design, robot]);
  const pickId = useId();
  const pick = (id: RobotId) => {
    setPicked((all) => ({ ...all, [design.id]: id }));
    storeChoice(design.id, id);
  };
  const partsOfJoints = useMemo(() => (arm.kind === "arm" ? jointParts(ROBOTS[robot].joints, arm.parts) : []), [arm, robot]);
  const selectedJoint = arm.kind === "arm" ? jointOfPart(ROBOTS[robot].joints, arm.parts, selectedPart) : -1;
  const comau = robot === "comau-n220";
  const targets = useMemo(() => jointTargets(design, visuals, ROBOTS[robot]), [design, visuals, robot]);
  const help = useMemo(() => moveHelp(design), [design]);
  const b = BENCH[lang];
  const [scene, setScene] = useState<Scene3d | null>(storedScene);
  const shown: Scene3d = scene ?? (arm.kind === "none" ? "bench" : "robot");
  const pickScene = (next: Scene3d) => {
    setScene(next);
    try {
      localStorage.setItem(SCENE_KEY, next);
    } catch {
      /* storage is off: the choice lasts for this visit */
    }
  };

  const howToMove = help.length > 0 && (
    <div className="sim3d-help">
      {help.some((h) => h.kind === "code") && <p>{m.moveIntro(CONSOLE[lang].title)}</p>}
      {help.map((h, i) =>
        h.kind === "code" ? (
          <pre key={i} className="sim3d-code">
            <code>{h.lines.join("\n")}</code>
          </pre>
        ) : (
          <p key={i}>{m.avrOnly}</p>
        ),
      )}
    </div>
  );

  return (
    <div className="sim3d" role="region" aria-label={m.region} data-scene={shown}>
      <div className="sim3d-scene" role="group" aria-label={b.show}>
        {(["bench", "robot"] as const).map((id) => (
          <button key={id} type="button" aria-pressed={shown === id} data-sim3d-scene={id} onClick={() => pickScene(id)}>
            {b.scenes[id]}
          </button>
        ))}
      </div>
      {shown === "bench" ? (
        <Loaded fallback={<p className="sim3d-status" role="status">{b.loading}</p>}>
          <BenchView design={design} visuals={visuals} active={active} lang={lang} run={run} />
        </Loaded>
      ) : arm.kind === "none" ? (
        <div className="sim3d-empty">
          <p>{m.needs}</p>
          <p>{m.needsHobby}</p>
          {onOpenArm && (
            <p>
              <button type="button" className="icon-btn primary" data-sim3d-open-arm="" onClick={() => onOpenArm(ARM_EXAMPLE)}>
                {m.openArm(exampleText(lang, ARM_EXAMPLE).title)}
              </button>{" "}
              <button type="button" className="icon-btn" data-sim3d-open-humanoid="" onClick={() => onOpenArm(HUMANOID_EXAMPLE)}>
                {m.openArm(exampleText(lang, HUMANOID_EXAMPLE).title)}
              </button>
            </p>
          )}
          {howToMove}
        </div>
      ) : (
        <Loaded fallback={<p className="sim3d-status" role="status">{m.loading}</p>}>
          <ArmView robot={robot} targets={targets} live={live} active={active} lang={lang} jointParts={partsOfJoints} selectedJoint={selectedJoint} onMarkParts={onMarkParts}>
            <div className="sim3d-pick">
              <label htmlFor={pickId}>{m.robot}</label>
              <select id={pickId} data-sim3d-robot="" value={robot} onChange={(e) => isRobotId(e.target.value) && pick(e.target.value)}>
                {ROBOT_IDS.map((id) => (
                  <option key={id} value={id}>
                    {m.robots[id]}
                  </option>
                ))}
              </select>
            </div>
            {comau && <p className="sim3d-note" data-comau-note="">{m.comauNote}</p>}
            {robot === "so-101" && <p className="sim3d-note" data-robot-note="">{m.so101Note}</p>}
            {robot === "low-cost-arm" && <p className="sim3d-note" data-robot-note="">{m.lowCostNote}</p>}
            {robot === "unitree-go2" && <p className="sim3d-note" data-robot-note="">{m.go2Note}</p>}
            {SIMREADY_ARMS.includes(robot) && (
              <p className="sim3d-note" data-robot-note="">
                {m.simreadyArmNote(m.robots[robot], ROBOTS[robot].joints.length)}
              </p>
            )}
            {robot === "asimov-1" && <p className="sim3d-note" data-robot-note="">{m.asimovNote}</p>}
            {DOGS.includes(robot) && (
              <p className="sim3d-note" data-robot-note="">
                {m.dogNote(m.robots[robot], ROBOTS[robot].joints.length, robot === "deep-m20")}
              </p>
            )}
            {robot === "agibot-g2" && <p className="sim3d-note" data-robot-note="">{m.g2Note}</p>}
            {comau && <p className="sim3d-note" data-comau-crate="">{m.comauCrate}</p>}
            {arm.hobby && <p className="sim3d-note" data-hobby-note="">{m.hobbyNote}</p>}
            {arm.missing.length > 0 && <p className="sim3d-note">{arm.hobby ? m.missingJoints(arm.missing) : m.missing(arm.missing)}</p>}
            {arm.shared.length > 0 && <p className="sim3d-note">{arm.hobby ? m.sharedJoints(arm.shared) : m.shared(arm.shared)}</p>}
            {/* Offered while a joint the humanoid example has a servo for (1 to 20) has none here. */}
            {onOpenArm && arm.missing.some((id) => id <= HUMANOID_SERVOS) && ROBOTS[robot].joints.length > ARM_JOINTS.length && (
              <p className="sim3d-note">
                <button type="button" className="icon-btn" data-sim3d-open-humanoid="" onClick={() => onOpenArm(HUMANOID_EXAMPLE)}>
                  {m.openArm(exampleText(lang, HUMANOID_EXAMPLE).title)}
                </button>
              </p>
            )}
            {howToMove}
            <p className="sim3d-fine">{m.note}</p>
            <p className="sim3d-fine">{CREDIT[robot](m)}</p>
          </ArmView>
        </Loaded>
      )}
    </div>
  );
}
