// The card a running challenge shows: the brief, "this robot has one fault",
// two hints taken one at a time (the check's name, then the app's own warning,
// which ends the hiding) and "Check my wiring". A solved challenge gets one
// plain line. A small non-modal card like the tutorial's: beside the diagram
// on a wide window (in a corner clear of the assistant and the selection
// card), docked above the bottom panel on a phone, where its text folds
// away. It never handles Escape, and every control is a native button.

import { ASSISTANT_MOVED } from "../ui/assistantPlace";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { Warning } from "../checks/types";
import type { Design } from "../design/types";
import { challengeText } from "../i18n/challenges";
import { useLang, useUi } from "../i18n/LangProvider";
import { getPart } from "../parts/catalog";
import { boxOf, DOCK_AT, placeInCorner, type Box } from "../ui/tourTargets";
import { challengeDef } from "./defs";
import { hintWarning, judge, missingTypes, type Verdict } from "./engine";
import { CHALLENGE_IDS, SHARED_ID, type ChallengeId } from "./ids";
import type { ChallengeRun } from "./memory";
import type { SolvedRun } from "./useChallenge";
import "./challenges.css";

type Props = {
  /** The challenge running in this design, or null once it is solved. */
  run: ChallengeRun | null;
  /** The challenge just solved here, until its card is closed. */
  solved: SolvedRun | null;
  design: Design;
  /** The real warnings, whether or not they are shown. */
  warnings: Warning[];
  assistantOpen?: boolean;
  /** Moves focus here when it changes (a challenge was just started). */
  focusToken?: number;
  onHint(): void;
  onSolve(): void;
  onStop(): void;
  onDismiss(): void;
  /** Opens the challenges list. */
  onMore(): void;
};

type Place = { docked: boolean; dockBottom: number; pos: { left: number; top: number } | null };
const NONE: Place = { docked: false, dockBottom: 0, pos: null };
const FALLBACK = { w: 320, h: 200 };
const PANEL_SHOWN = ".assistant-panel:not([hidden])";

export default function ChallengeCard(p: Props) {
  const { lang } = useLang();
  const warnLabels = useUi().warnings;
  const names = challengeText(lang);
  const t = names.card;
  const ref = useRef<HTMLElement>(null);
  const active = p.run ?? p.solved;
  const id = active?.id ?? null;
  const shared = active?.shared ?? null;
  const def = id && id !== SHARED_ID ? challengeDef(id) : null;
  const startTypes = useMemo(() => (shared ? shared.types : def ? def.build("en").parts.map((x) => x.type) : []), [def, shared]);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [folded, setFolded] = useState(false);

  // A verdict is stale as soon as the design changes.
  useEffect(() => setVerdict(null), [p.design]);
  useEffect(() => {
    if ((p.focusToken ?? 0) > 0) ref.current?.focus();
  }, [p.focusToken]);
  // Solved: the card says so and takes focus, so the change is read out.
  const wasSolved = !!p.solved;
  useEffect(() => {
    if (wasSolved) ref.current?.focus();
  }, [wasSolved]);

  // Placement: measured after every render and on resize.
  const [place, setPlace] = useState<Place>(NONE);
  const [, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    window.addEventListener("resize", bump);
    // The floating assistant moved or folded: the card keeps off it.
    window.addEventListener(ASSISTANT_MOVED, bump);
    return () => {
      window.removeEventListener("resize", bump);
      window.removeEventListener(ASSISTANT_MOVED, bump);
    };
  }, []);
  useLayoutEffect(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const docked = vw <= DOCK_AT;
    let next: Place;
    if (docked) {
      const bottom = document.querySelector(".bottom-panel");
      next = { docked, dockBottom: bottom ? Math.max(0, Math.round(vh - bottom.getBoundingClientRect().top)) : 0, pos: null };
    } else {
      const area = document.querySelector("section.diagram");
      const avoid = [PANEL_SHOWN, ".diagram .selection-card"].flatMap((q) => {
        const el = document.querySelector(q);
        return el ? [boxOf(el)] : [];
      });
      const size = { w: ref.current?.offsetWidth || FALLBACK.w, h: ref.current?.offsetHeight || FALLBACK.h };
      const zone: Box = area ? boxOf(area) : { left: 0, top: 0, width: vw, height: vh };
      next = { docked, dockBottom: 0, pos: placeInCorner(zone, avoid, size, vw, vh) };
    }
    setPlace((cur) =>
      cur.docked === next.docked && cur.dockBottom === next.dockBottom && cur.pos?.left === next.pos?.left && cur.pos?.top === next.pos?.top ? cur : next,
    );
  });

  if (!active || !id || (!def && !shared)) return null;
  const title = shared ? shared.title : names.challenges[id as ChallengeId].title;
  const hints = p.run?.hints ?? p.solved?.hints ?? 0;
  const last = shared ? 3 : 2;
  const shown = shared ? (p.warnings[0] ?? null) : hintWarning(p.warnings, def!.rule);
  // A teacher's challenge: the author's hint (else the check's name), then the part, then the warning.
  const firstRule = p.warnings[0]?.rule;
  const partNames = (p.warnings[0]?.parts ?? []).flatMap((pid) => {
    const x = p.design.parts.find((q) => q.id === pid);
    return x ? [x.name] : [];
  });
  const compact = place.docked;
  const open = !compact || !folded;

  const check = () => {
    const v = judge(startTypes, p.design, p.warnings);
    setVerdict(v);
    if (v.kind === "solved") p.onSolve();
  };
  const verdictLine = (v: Verdict): string | null => {
    if (v.kind === "wrong") return t.notYet;
    // The names of the parts that are gone, as the catalog prints them.
    if (v.kind === "missing") return t.missing(v.types.map((type) => getPart(type)?.name ?? type));
    return null;
  };

  const style: CSSProperties | undefined = place.docked
    ? { ...(place.dockBottom > 0 ? { bottom: place.dockBottom } : {}), maxHeight: "40vh", overflowY: "auto" }
    : place.pos
      ? { left: place.pos.left, top: place.pos.top, right: "auto", bottom: "auto" }
      : undefined;
  // A docked card waits behind a full-screen assistant panel, as the tutorial's does.
  const behind = place.docked && !!p.assistantOpen && !!document.querySelector(PANEL_SHOWN);

  return (
    <section
      ref={ref}
      className={`challenge-card${place.docked ? " is-docked" : ""}${behind ? " is-behind" : ""}`}
      style={style}
      role="region"
      aria-label={t.region}
      tabIndex={-1}
      data-challenge-card={shared ? "shared" : id}
    >
      <div className="challenge-head">
        <p className="challenge-step">{shared ? t.shared : t.step(CHALLENGE_IDS.indexOf(id as ChallengeId) + 1, CHALLENGE_IDS.length)}</p>
        {compact && (
          <button
            type="button"
            className="icon-btn challenge-fold"
            aria-expanded={open}
            aria-label={open ? t.hideText : t.showText}
            onClick={() => setFolded(open)}
          >
            {open ? <ChevronUp aria-hidden size={16} /> : <ChevronDown aria-hidden size={16} />}
          </button>
        )}
        {p.solved && (
          <button type="button" className="icon-btn challenge-close" aria-label={t.close} title={t.close} onClick={p.onDismiss}>
            <X aria-hidden size={16} />
          </button>
        )}
      </div>
      <h2 className="challenge-title">{title}</h2>
      {open && p.solved && (
        <>
          <p className="challenge-solved" role="status">
            {t.solved}
          </p>
          <p className="challenge-hints">{t.hintsUsed(hints)}</p>
          <div className="challenge-actions">
            <button type="button" className="icon-btn" onClick={p.onMore}>
              {t.next}
            </button>
            <button type="button" className="icon-btn" onClick={p.onDismiss}>
              {t.finish}
            </button>
          </div>
        </>
      )}
      {open && p.run && (
        <>
          {!shared && <p className="challenge-brief">{names.challenges[id as ChallengeId].brief}</p>}
          <p className="challenge-fault">{t.fault}</p>
          {hints >= 1 && !shared && <p className="challenge-hint">{t.checkIs(names.checks[def!.rule])}</p>}
          {hints >= 1 && shared && (
            <p className="challenge-hint">{shared.hint ? t.authorHint(shared.hint) : firstRule ? t.checkIs(names.checks[firstRule]) : ""}</p>
          )}
          {hints >= 2 && shared && <p className="challenge-hint">{partNames.length > 0 ? t.partsAre(partNames) : t.partsNone}</p>}
          {hints >= last && (
            <div className="challenge-warning">
              <p className="challenge-hint">{t.warningIs}</p>
              {shown ? (
                <>
                  <p>
                    <strong>{shown.what}</strong>
                  </p>
                  <p>{shown.why}</p>
                  <p>
                    {warnLabels.fix}
                    {shown.fix}
                  </p>
                </>
              ) : (
                <p>{warnLabels.none}</p>
              )}
            </div>
          )}
          <p className="challenge-verdict" role="status" aria-live="polite">
            {verdict ? verdictLine(verdict) : ""}
          </p>
          <div className="challenge-actions">
            <button type="button" className="icon-btn primary" data-challenge-check="" onClick={check}>
              {t.check}
            </button>
            {hints < last && (
              <button type="button" className="icon-btn" data-challenge-hint="" onClick={p.onHint}>
                {hints === 0 ? t.hintOne : hints === last - 1 ? t.hintTwo : t.hintMore}
              </button>
            )}
            <button type="button" className="tutorial-skip" onClick={p.onStop}>
              {t.stop}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
