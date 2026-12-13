// What this browser remembers about the challenges: which challenge each design
// is (a design carries nothing about it, so share links and backups are the
// same as ever), how many hints that run has used, and which challenges are
// done. Every read and write may fail (blocked storage): failures are
// results, never throws, and a damaged record is read for what is valid.

import { isChallengeId, type ChallengeId } from "./ids";

export const CHALLENGE_KEY = "vizio-maker-v1:challenges";

/** A challenge running in a design: the hints taken (0, 1 or 2). */
export type ChallengeRun = { design: string; id: ChallengeId; hints: Hints };
export type Hints = 0 | 1 | 2;

export type ChallengeMemory = {
  /** Oldest first; at most RUNS_MAX, so the record never grows without end. */
  runs: ChallengeRun[];
  /** The challenges done, each with the fewest hints any run of it used. */
  done: Partial<Record<ChallengeId, Hints>>;
};

export const RUNS_MAX = 40;
const DESIGN_ID_MAX = 100;

export const emptyChallenges = (): ChallengeMemory => ({ runs: [], done: {} });

const asHints = (v: unknown): Hints | null => (v === 0 || v === 1 || v === 2 ? v : null);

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
        const hints = asHints(x.hints);
        if (typeof x.design !== "string" || x.design === "" || x.design.length > DESIGN_ID_MAX || !isChallengeId(x.id) || hints === null) continue;
        if (m.runs.some((y) => y.design === x.design)) continue; // one challenge per design
        m.runs.push({ design: x.design, id: x.id, hints });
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

/** One more hint, never past the second. */
export function takeHint(m: ChallengeMemory, design: string): ChallengeMemory {
  const run = runOf(m, design);
  if (!run || run.hints >= 2) return m;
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
  const before = m.done[run.id];
  const hints = before === undefined ? run.hints : (Math.min(before, run.hints) as Hints);
  return { runs: m.runs.filter((r) => r !== run), done: { ...m.done, [run.id]: hints } };
}
