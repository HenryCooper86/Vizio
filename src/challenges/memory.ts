// What this browser remembers about the challenges: which challenge each design
// is (a design carries nothing about it, so share links and backups are the
// same as ever), how many hints that run has used, and which challenges are
// done. Every read and write may fail (blocked storage): failures are
// results, never throws, and a damaged record is read for what is valid.

import { isChallengeId, SHARED_ID, type ChallengeId } from "./ids";

export const CHALLENGE_KEY = "vizio-maker-v1:challenges";

/** What a teacher's link says about its challenge, kept with the run (the design carries nothing of it). */
export type SharedChallenge = {
  title: string;
  hint?: string;
  /** The part types the design started with, one per part, so "solved" knows what must stay. */
  types: string[];
};
export const SHARED_TITLE_MAX = 60;
export const SHARED_HINT_MAX = 300;
const SHARED_TYPES_MAX = 200;
const TYPE_MAX = 100;

/**
 * A challenge running in a design: the hints taken. A built-in one takes at
 * most two (the second shows the warnings); one from a teacher's link takes
 * up to three (the teacher's hint, the part, then the warnings).
 */
export type ChallengeRun =
  | { design: string; id: ChallengeId; hints: Hints; shared?: undefined }
  | { design: string; id: typeof SHARED_ID; hints: Hints; shared: SharedChallenge };
export type Hints = 0 | 1 | 2 | 3;

/** The hints that end the hiding: a run has its warnings back once it has taken this many. */
export const hintsToShow = (run: ChallengeRun): 2 | 3 => (run.id === SHARED_ID ? 3 : 2);

export type ChallengeMemory = {
  /** Oldest first; at most RUNS_MAX, so the record never grows without end. */
  runs: ChallengeRun[];
  /** The challenges done, each with the fewest hints any run of it used. */
  done: Partial<Record<ChallengeId, Hints>>;
};

export const RUNS_MAX = 40;
const DESIGN_ID_MAX = 100;

export const emptyChallenges = (): ChallengeMemory => ({ runs: [], done: {} });

const asHints = (v: unknown, max: 2 | 3 = 2): Hints | null =>
  v === 0 || v === 1 || v === 2 || (max === 3 && v === 3) ? v : null;

function asShared(v: unknown): SharedChallenge | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (typeof o.title !== "string" || o.title === "" || o.title.length > SHARED_TITLE_MAX) return null;
  if (o.hint !== undefined && (typeof o.hint !== "string" || o.hint.length > SHARED_HINT_MAX)) return null;
  if (!Array.isArray(o.types) || o.types.length > SHARED_TYPES_MAX) return null;
  if (!o.types.every((t) => typeof t === "string" && t !== "" && t.length <= TYPE_MAX)) return null;
  return { title: o.title, ...(o.hint ? { hint: o.hint } : {}), types: o.types as string[] };
}

export function readChallenges(): ChallengeMemory {
  try {
    const raw = localStorage.getItem(CHALLENGE_KEY);
    if (!raw) return emptyChallenges();
    const v: unknown = JSON.parse(raw);
    if (typeof v !== "object" || v === null || Array.isArray(v)) return emptyChallenges();
    const o = v as Record<string, unknown>;
    const m = emptyChallenges();
    if (Array.isArray(o.runs)) {
      for (const r of o.runs) {
        if (typeof r !== "object" || r === null) continue;
        const x = r as Record<string, unknown>;
        const hints = asHints(x.hints, x.id === SHARED_ID ? 3 : 2);
        if (typeof x.design !== "string" || x.design === "" || x.design.length > DESIGN_ID_MAX || hints === null) continue;
        if (m.runs.some((y) => y.design === x.design)) continue; // one challenge per design
        if (x.id === SHARED_ID) {
          const shared = asShared(x.shared);
          if (shared) m.runs.push({ design: x.design, id: SHARED_ID, hints, shared });
        } else if (isChallengeId(x.id)) m.runs.push({ design: x.design, id: x.id, hints });
      }
      m.runs = m.runs.slice(-RUNS_MAX);
    }
    if (typeof o.done === "object" && o.done !== null && !Array.isArray(o.done)) {
      for (const [id, h] of Object.entries(o.done as Record<string, unknown>)) {
        const hints = asHints(h);
        if (isChallengeId(id) && hints !== null) m.done[id] = hints;
      }
    }
    return m;
  } catch {
    return emptyChallenges();
  }
}

/** True when saved; false (not thrown) when storage is blocked or full. */
export function writeChallenges(m: ChallengeMemory): boolean {
  try {
    localStorage.setItem(CHALLENGE_KEY, JSON.stringify({ v: 1, runs: m.runs, done: m.done }));
    return true;
  } catch {
    return false;
  }
}

export const runOf = (m: ChallengeMemory, design: string): ChallengeRun | null =>
  m.runs.find((r) => r.design === design) ?? null;

/** `design` becomes a run of `id`, with no hints taken. */
export function startRun(m: ChallengeMemory, design: string, id: ChallengeId): ChallengeMemory {
  const runs = [...m.runs.filter((r) => r.design !== design), { design, id, hints: 0 as Hints }];
  return { ...m, runs: runs.slice(-RUNS_MAX) };
}

/** `design` becomes a run of a teacher's challenge, with no hints taken. */
export function startSharedRun(m: ChallengeMemory, design: string, shared: SharedChallenge): ChallengeMemory {
  const runs = [...m.runs.filter((r) => r.design !== design), { design, id: SHARED_ID, hints: 0 as Hints, shared }];
  return { ...m, runs: runs.slice(-RUNS_MAX) };
}

/** One more hint, never past the last (the second, or the third for a teacher's challenge). */
export function takeHint(m: ChallengeMemory, design: string): ChallengeMemory {
  const run = runOf(m, design);
  if (!run || run.hints >= hintsToShow(run)) return m;
  const hints = (run.hints + 1) as Hints;
  return { ...m, runs: m.runs.map((r) => (r === run ? { ...r, hints } : r)) };
}

/** The run ends without being done: leaving it for good. */
export function stopRun(m: ChallengeMemory, design: string): ChallengeMemory {
  return runOf(m, design) ? { ...m, runs: m.runs.filter((r) => r.design !== design) } : m;
}

/** The run is solved: it ends, and its challenge is done with the fewest hints so far. */
export function finishRun(m: ChallengeMemory, design: string): ChallengeMemory {
  const run = runOf(m, design);
  if (!run) return m;
  // A teacher's challenge is no entry in the list, so it has no done mark.
  if (run.id === SHARED_ID) return { ...m, runs: m.runs.filter((r) => r !== run) };
  const before = m.done[run.id];
  const hints = before === undefined ? run.hints : (Math.min(before, run.hints) as Hints);
  return { runs: m.runs.filter((r) => r !== run), done: { ...m.done, [run.id]: hints } };
}
