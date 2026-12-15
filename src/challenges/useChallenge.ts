// The challenge the open design is, if any: read from this device's memory
// (never from the design), with the hints taken and what ends it. A shared or
// read-only design never runs one. Small and eager, because the hiding has to
// be right on the very first render of a design that is a challenge.

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ChallengeId, SHARED_ID } from "./ids";
import {
  finishRun,
  hintsToShow,
  readChallenges,
  runOf,
  startRun,
  startSharedRun,
  stopRun,
  takeHint,
  writeChallenges,
  type ChallengeMemory,
  type ChallengeRun,
  type Hints,
  type SharedChallenge,
} from "./memory";

export type SolvedRun = { design: string; id: ChallengeId | typeof SHARED_ID; hints: Hints; shared?: SharedChallenge };

export type ChallengeState = {
  /** The challenge this design is, with its hints; null for any other design. */
  run: ChallengeRun | null;
  /** True while the warnings are hidden: a run that has not yet taken its second hint. */
  hiding: boolean;
  /** The challenge just solved in this design, until its card is closed. */
  solved: SolvedRun | null;
  /** The challenges done on this device, with the hints each used. */
  done: ChallengeMemory["done"];
  /**
   * Makes `design` a run of `id`. Called before the design opens, so its first
   * render hides. False when this browser would not keep it: then it is no run.
   */
  start(design: string, id: ChallengeId): boolean;
  /** The same for a challenge from a teacher's link. */
  startShared(design: string, shared: SharedChallenge): boolean;
  /** Undoes `start` when the design could not be opened. */
  abandon(design: string): void;
  hint(): void;
  /** The run is solved: it ends, its challenge is marked done, the warnings return. */
  solve(): void;
  /** The run ends for good, unsolved; the design stays as it is. */
  stop(): void;
  dismiss(): void;
};

export function useChallenge(designId: string, readOnly: boolean): ChallengeState {
  // Read from the device on every change of design or of the memory, in the same render,
  // so a design that is a challenge never shows a warning for a frame.
  const [version, setVersion] = useState(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const mem = useMemo(readChallenges, [designId, version]);
  const [solvedRun, setSolved] = useState<SolvedRun | null>(null);
  const solved = solvedRun && solvedRun.design === designId ? solvedRun : null;
  // Another tab's change: read again when this one is shown.
  useEffect(() => {
    const again = () => setVersion((n) => n + 1);
    window.addEventListener("storage", again);
    return () => window.removeEventListener("storage", again);
  }, []);

  /** Saves the memory and reads it again; false when this browser would not keep it. */
  const change = useCallback((next: ChallengeMemory): boolean => {
    const ok = writeChallenges(next);
    setVersion((n) => n + 1);
    return ok;
  }, []);

  const run = readOnly ? null : runOf(mem, designId);
  return {
    run,
    hiding: !!run && run.hints < hintsToShow(run),
    solved,
    done: mem.done,
    start: (design, id) => change(startRun(readChallenges(), design, id)),
    startShared: (design, shared) => change(startSharedRun(readChallenges(), design, shared)),
    abandon: (design) => change(stopRun(readChallenges(), design)),
    hint: () => change(takeHint(readChallenges(), designId)),
    solve: () => {
      const r = runOf(readChallenges(), designId);
      if (!r) return;
      setSolved({ design: designId, id: r.id, hints: r.hints, shared: r.shared } as SolvedRun);
      change(finishRun(readChallenges(), designId));
    },
    stop: () => change(stopRun(readChallenges(), designId)),
    dismiss: () => setSolved(null),
  };
}
