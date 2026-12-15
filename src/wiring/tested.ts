// "Tested on a real board" records for the wiring guides: a person built a
// guide on real hardware and said how it went. One JSON file each in
// community/tested/ (see its README), read at build time like the community
// parts. A record is a claim by the person named in `by`, checked by a
// reviewer against its evidence before merging; a page says no more than the
// records say. Reading trusts nothing: strict zod, and a test holds every
// file to an existing guide pair.

import { z } from "zod";

export const TESTED_MARK = "vizioTestedGuide";
export const TESTED_VERSION = 1;
export const TESTED_BY_MAX = 60;
export const TESTED_CHANGES_MAX = 600;
export const TESTED_VIZIO_MAX = 40;
export const TESTED_EVIDENCE_MAX = 6;

export type TestedResult = "worked" | "worked-with-changes";

export type TestedRecord = {
  board: string;
  part: string;
  by: string;
  /** YYYY-MM-DD. */
  date: string;
  /** The Vizio version or commit the guide was at. */
  vizio: string;
  result: TestedResult;
  /** What the tester changed; present exactly when the result is "worked-with-changes". */
  changes?: string;
  /** https links to a photo, video or post. */
  evidence: string[];
};

const BAD_CHARS = /[\u0000-\u001f\u007f‪-‮⁦-⁩]/;
const clean = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((s) => s.trim() === s && !BAD_CHARS.test(s));

const httpsUrl = z
  .string()
  .max(300)
  .refine((s) => {
    try {
      return new URL(s).protocol === "https:";
    } catch {
      return false;
    }
  });

const isRealDate = (s: string) => {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

const testedSchema = z
  .strictObject({
    [TESTED_MARK]: z.literal(TESTED_VERSION),
    board: z.string().regex(/^[a-z0-9][a-z0-9-]*$/).max(80),
    part: z.string().regex(/^[a-z0-9][a-z0-9-]*$/).max(80),
    by: clean(TESTED_BY_MAX),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isRealDate),
    vizio: clean(TESTED_VIZIO_MAX),
    result: z.enum(["worked", "worked-with-changes"]),
    changes: clean(TESTED_CHANGES_MAX).optional(),
    evidence: z.array(httpsUrl).min(1).max(TESTED_EVIDENCE_MAX),
  })
  .refine((r) => (r.result === "worked-with-changes") === (r.changes !== undefined), { path: ["changes"] });

/** A record from a file's parsed JSON, or null when it is not a valid one. Never throws. */
export function parseTested(raw: unknown): TestedRecord | null {
  const r = testedSchema.safeParse(raw);
  if (!r.success) return null;
  const { board, part, by, date, vizio, result, changes, evidence } = r.data;
  return { board, part, by, date, vizio, result, ...(changes !== undefined ? { changes } : {}), evidence };
}

/** The valid records among `files` (parsed JSON by path), in path order. */
export function readTested(files: Record<string, unknown>): TestedRecord[] {
  const out: TestedRecord[] = [];
  for (const path of Object.keys(files).sort()) {
    const rec = parseTested(files[path]);
    if (rec) out.push(rec);
  }
  return out;
}

/** The records for one guide, newest first. */
export const testedFor = (records: readonly TestedRecord[], partId: string, boardId: string): TestedRecord[] =>
  records.filter((r) => r.part === partId && r.board === boardId).sort((a, b) => b.date.localeCompare(a.date));

/** Every record in the repository, read at build time. Ships empty until a reviewed file is added. */
export const TESTED_FILES = import.meta.glob("../../community/tested/*.json", { eager: true, import: "default" }) as Record<string, unknown>;
export const TESTED: TestedRecord[] = readTested(TESTED_FILES);
