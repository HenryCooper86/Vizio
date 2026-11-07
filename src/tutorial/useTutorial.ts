import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Warning } from "../checks/types";
import type { Design } from "../design/types";
import type { NewDesignResult } from "../ui/openNewDesign";
import type { ErrorCode } from "../design/errors";
import { useLang } from "../i18n/LangProvider";
import { refusalCode, refusalMessage } from "../ui/useDesign";
import { TUTORIALS, type TutorialId } from "./defs";
import { readTutorial, runningTutorial, tutorialDesignName, writeTutorial, type TutorialMemory } from "./memory";
import { stepCopy, stepState, type TourCopy, type TourState } from "./steps";

/** The record to keep when a tutorial ends: the answer and the finished list, nothing running. */
function ended(m: TutorialMemory, answer: TutorialMemory["answer"] = m.answer, finished?: TutorialId): TutorialMemory {
  const done = finished && !m.done?.includes(finished) ? [...(m.done ?? []), finished] : m.done;
  return { ...(answer ? { answer } : {}), ...(done && done.length > 0 ? { done } : {}) };
}

export type TutorialView =
  | { kind: "off" }
  | { kind: "offer"; error: string | null; errorCode?: ErrorCode | null }
  | { kind: "running"; state: TourState; copy: TourCopy; error: string | null; errorCode?: ErrorCode | null; focusToken: number };

type Options = {
  /** Decided once in App's boot initializer. */
  boot: { offer: boolean; resume: boolean };
  design: Design;
  warnings: Warning[];
  readOnly: boolean;
  /** The parts library is on screen (drawer open, or a permanent sidebar). */
  libraryShown?: boolean;
  /** The last pointer used was a finger, so wiring steps say tap. */
  touch?: boolean;
  startDesign(name: string): NewDesignResult;
  designNames(): string[];
};

export function useTutorial(o: Options) {
  const [offer, setOffer] = useState(o.boot.offer);
  // The id of the tutorial's design while the tutorial runs.
  const [running, setRunning] = useState<string | null>(o.boot.resume ? o.design.id : null);
  // Which tutorial runs in it; an old record without one is the first.
  const [current, setCurrent] = useState<TutorialId | null>(() => (o.boot.resume ? (runningTutorial(readTutorial()) ?? "first-wiring") : null));
  const [done, setDone] = useState<TutorialId[]>(() => readTutorial().done ?? []);
  const [nextPressed, setNextPressed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<ErrorCode | null>(null);
  const { lang } = useLang();
  const langRef = useRef(lang);
  langRef.current = lang;
  const [focusToken, setFocusToken] = useState(0);
  // A tutorial picked from the list that couldn't start: the offer's Start retries it.
  const [failed, setFailed] = useState<TutorialId | null>(null);

  const active = running !== null && running === o.design.id && !o.readOnly;

  // Left the tutorial design (any way): end quietly, keeping the answer.
  useEffect(() => {
    if (running === null || active) return;
    setRunning(null);
    setCurrent(null);
    setNextPressed(false);
    writeTutorial(ended(readTutorial()));
  }, [running, active]);

  const optsRef = useRef(o);
  optsRef.current = o;

  /** Starts a tutorial; with no id, the one that last failed to start, or the first. */
  const start = useCallback((picked?: TutorialId) => {
    const id = picked ?? failed ?? "first-wiring";
    const cur = optsRef.current;
    if (cur.readOnly) return;
    if (running !== null && running === cur.design.id && current === id) {
      setFocusToken((t) => t + 1);
      return;
    }
    const r = cur.startDesign(tutorialDesignName(cur.designNames(), langRef.current, id));
    if (!r.ok) {
      setError(r.reason === "store" ? r.message : refusalMessage(r.reason));
      setErrorCode(r.reason === "store" ? r.code ?? null : refusalCode(r.reason));
      setFailed(id);
      // With no offer showing, the card carries the error by itself.
      setOffer(true);
      return;
    }
    const m = readTutorial();
    writeTutorial({ ...m, answer: m.answer ?? "started", running: r.design.id, tutorial: id });
    setError(null);
    setFailed(null);
    setOffer(false);
    setNextPressed(false);
    setRunning(r.design.id);
    setCurrent(id);
    setFocusToken((t) => t + 1);
  }, [running, current, failed]);

  const noThanks = useCallback(() => {
    writeTutorial({ ...readTutorial(), answer: "dismissed" });
    setError(null);
    setFailed(null);
    setOffer(false);
  }, []);

  const end = (answer: "dismissed" | "finished") => {
    const m = readTutorial();
    writeTutorial(ended(m, answer, answer === "finished" && current ? current : undefined));
    if (answer === "finished" && current) setDone((d) => (d.includes(current) ? d : [...d, current]));
    setRunning(null);
    setCurrent(null);
    setNextPressed(false);
    setError(null);
  };

  const def = useMemo(() => TUTORIALS.find((t) => t.id === current) ?? null, [current]);
  const state = useMemo(
    () => (active && def ? stepState(def, o.design, o.warnings, nextPressed) : null),
    [active, def, o.design, o.warnings, nextPressed],
  );

  const next = () => {
    if (state?.kind === "panel") setNextPressed(true);
  };

  let view: TutorialView = { kind: "off" };
  if (state) view = { kind: "running", state, copy: stepCopy(def!, state, o.design, o.warnings, { libraryShown: o.libraryShown, touch: o.touch, lang }), error, errorCode, focusToken };
  else if (offer && !o.readOnly) view = { kind: "offer", error, errorCode };

  /** Picks up done marks written since (another tab finished one); keeps this tab's own. */
  const refreshDone = useCallback(() => {
    const stored = readTutorial().done ?? [];
    setDone((d) => {
      const more = stored.filter((id) => !d.includes(id));
      return more.length > 0 ? [...d, ...more] : d;
    });
  }, []);

  return {
    view,
    start,
    current: active ? current : null,
    done,
    refreshDone,
    noThanks,
    skip: () => end("dismissed"),
    next,
    finish: () => end("finished"),
  };
}
