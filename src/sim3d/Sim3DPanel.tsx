// The bottom panel's 3D tab (lazy-loaded from App the first time the tab
// opens, then kept mounted while another tab shows, as the console is). It
// shows the SO-ARM100 when the design has STS3215 servos with bus IDs 1–6,
// moving as the console's simulated servos move, and otherwise says what it
// needs. three.js, MuJoCo and the model load only with ArmView, so a design
// without an arm fetches none of them.

import { lazy, Suspense, useMemo } from "react";
import type { Design } from "../design/types";
import { CONSOLE } from "../i18n/console";
import type { Lang } from "../i18n/lang";
import { SIM3D } from "../i18n/sim3d";
import type { SimVisual } from "../sim/types";
import { armIn, jointTargets } from "./arm";
import { moveHelp } from "./commands";
import "./sim3d.css";

const ArmView = lazy(() => import("./ArmView"));

type Props = {
  design: Design;
  /** The console's simulated devices' visuals, by part id; null while the console isn't running. */
  visuals: ReadonlyMap<string, SimVisual> | null;
  lang: Lang;
  /** The 3D tab is showing. */
  active: boolean;
  /** The console is running (its tab or this one is showing): the physics steps. */
  live: boolean;
};

export default function Sim3DPanel({ design, visuals, lang, active, live }: Props) {
  const m = SIM3D[lang];
  const arm = useMemo(() => armIn(design), [design]);
  const targets = useMemo(() => jointTargets(design, visuals), [design, visuals]);
  const help = useMemo(() => moveHelp(design), [design]);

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
    <div className="sim3d" role="region" aria-label={m.region}>
      {arm.kind === "none" ? (
        <div className="sim3d-empty">
          <p>{m.needs}</p>
          {howToMove}
        </div>
      ) : (
        <Suspense fallback={<p className="sim3d-status" role="status">{m.loading}</p>}>
          <ArmView targets={targets} live={live} active={active} lang={lang}>
            {arm.missing.length > 0 && <p className="sim3d-note">{m.missing(arm.missing)}</p>}
            {arm.shared.length > 0 && <p className="sim3d-note">{m.shared(arm.shared)}</p>}
            {howToMove}
            <p className="sim3d-fine">{m.note}</p>
            <p className="sim3d-fine">{m.credit}</p>
          </ArmView>
        </Suspense>
      )}
    </div>
  );
}
