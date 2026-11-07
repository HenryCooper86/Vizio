import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Warning } from "../checks/types";
import type { Design } from "../design/types";
import type { NewDesignResult } from "../ui/openNewDesign";
import { refusalMessage } from "../ui/useDesign";
import { readTutorial, tutorialDesignName, writeTutorial } from "./memory";
import { tourCopy, tourState, type TourCopy, type TourState } from "./steps";

export type TutorialView =
  | { kind: "off" }
  | { kind: "offer"; error: string | null }
  | { kind: "running"; state: TourState; copy: TourCopy; error: string | null; focusToken: number };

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
  const [nextPressed, setNextPressed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [focusToken, setFocusToken] = useState(0);

  const active = running !== null && running === o.design.id && !o.readOnly;

  // Left the tutorial design (any way): end quietly, keeping the answer.
  useEffect(() => {
    if (running === null || active) return;
    setRunning(null);
    setNextPressed(false);
    const { answer } = readTutorial();
    writeTutorial(answer ? { answer } : {});
  }, [running, active]);

  const optsRef = useRef(o);
  optsRef.current = o;

  const start = useCallback(() => {
    const cur = optsRef.current;
    if (cur.readOnly) return;
    if (running !== null && running === cur.design.id) {
      setFocusToken((t) => t + 1);
      return;
    }
    const r = cur.startDesign(tutorialDesignName(cur.designNames()));
    if (!r.ok) {
      setError(r.reason === "store" ? r.message : refusalMessage(r.reason));
      // With no offer showing, the card carries the error by itself.
      setOffer(true);
      return;
    }
    const m = readTutorial();
    writeTutorial({ ...m, answer: m.answer ?? "started", running: r.design.id });
    setError(null);
    setOffer(false);
    setNextPressed(false);
    setRunning(r.design.id);
    setFocusToken((t) => t + 1);
  }, [running]);

  const noThanks = useCallback(() => {
    writeTutorial({ ...readTutorial(), answer: "dismissed" });
    setError(null);
    setOffer(false);
  }, []);

  const end = (answer: "dismissed" | "finished") => {
    writeTutorial({ answer });
    setRunning(null);
    setNextPressed(false);
    setError(null);
  };

  const state = useMemo(
    () => (active ? tourState(o.design, o.warnings, nextPressed) : null),
    [active, o.design, o.warnings, nextPressed],
  );

  const next = () => {
    if (state?.step === "pins") setNextPressed(true);
  };

  let view: TutorialView = { kind: "off" };
  if (state) view = { kind: "running", state, copy: tourCopy(state, o.design, o.warnings, { libraryShown: o.libraryShown, touch: o.touch }), error, focusToken };
  else if (offer && !o.readOnly) view = { kind: "offer", error };

  return {
    view,
    start,
    help: start,
    noThanks,
    skip: () => end("dismissed"),
    next,
    finish: () => end("finished"),
  };
}
