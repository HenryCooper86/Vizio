// What "fixed" means, as pure functions: the checks return nothing, and every
// part the robot started with is still placed. Deleting the robot is not a fix.

import type { Warning } from "../checks/types";
import type { Design } from "../design/types";
import type { RuleId } from "../checks/types";

export type Verdict =
  | { kind: "solved" }
  /** Something is still wrong. */
  | { kind: "wrong" }
  /** The checks are quiet, but parts the robot started with are gone (their types). */
  | { kind: "missing"; types: string[] };

/** The part types the robot started with that the design no longer has, counting repeats. */
export function missingTypes(startTypes: readonly string[], design: Design): string[] {
  const have = new Map<string, number>();
  for (const p of design.parts) have.set(p.type, (have.get(p.type) ?? 0) + 1);
  const gone: string[] = [];
  for (const t of startTypes) {
    const n = have.get(t) ?? 0;
    if (n > 0) have.set(t, n - 1);
    else gone.push(t);
  }
  return gone;
}

export function judge(startTypes: readonly string[], design: Design, warnings: readonly Warning[]): Verdict {
  if (warnings.length > 0) return { kind: "wrong" };
  const types = missingTypes(startTypes, design);
  return types.length > 0 ? { kind: "missing", types } : { kind: "solved" };
}

/**
 * The warning the second hint shows: the challenge's own check if it still
 * fires, else the first one there is, else none (the fault may be mended, or
 * moved into another check's ground).
 */
export function hintWarning(warnings: readonly Warning[], rule: RuleId): Warning | null {
  return warnings.find((w) => w.rule === rule) ?? warnings[0] ?? null;
}
