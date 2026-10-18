import { downloadBlob, safeFilename } from "../export/export";
import { csvCell } from "../export/text";
import {
  BehaviorRunInvalid,
  behaviorRunInvariants,
  behaviorRunSchema,
} from "./storage";
import type { BehaviorRun } from "./types";

/** Exported snapshots must support their own claims: a truncated run may not
 * leave the archive wearing a completed or passed verdict. */
function guardExportable(run: BehaviorRun): void {
  const parsed = behaviorRunSchema.safeParse(run);
  if (!parsed.success)
    throw new BehaviorRunInvalid(
      "Refusing to export an invalid or non-finite behavior run.",
    );
  const issues = behaviorRunInvariants(parsed.data);
  if (issues.length)
    throw new BehaviorRunInvalid(
      `Refusing to export an inconsistent behavior run: ${issues[0]}`,
    );
}

/** The complete executed snapshot: sampled signals plus the exact model,
 * solver settings and requirement snapshots the run was produced from, so
 * the data can be reproduced and audited offline. A completed run whose
 * assertions failed stays exportable: it is negative evidence, and its
 * recorded statuses say exactly that. */
export function behaviorRunJson(run: BehaviorRun): string {
  guardExportable(run);
  return JSON.stringify(run, null, 2);
}

/** Rectangular CSV of the run's signal table: one formula-safe header row
 * (Time plus every logged signal with its declared unit), then one row per
 * recorded sample carrying the original numeric text — no rounding, no
 * clamping. Sample data only: assertion outcomes and solver context belong
 * to the JSON snapshot, and a signal table is not a certification. */
export function behaviorRunCsv(run: BehaviorRun): string {
  guardExportable(run);
  const header = [
    "Time (s)",
    ...run.signals.map(
      (signal) => `${signal.name}${signal.unit ? ` (${signal.unit})` : ""}`,
    ),
  ];
  const rows: string[][] = [header.map(csvCell)];
  for (let sample = 0; sample < run.times.length; sample++) {
    const row = [String(run.times[sample] ?? "")];
    for (const signal of run.signals)
      row.push(String(signal.values[sample] ?? ""));
    rows.push(row);
  }
  return `${rows.map((row) => row.join(",")).join("\r\n")}\r\n`;
}

/** Download one executed run in a portable format under a safe file name. */
export function downloadBehaviorRun(
  run: BehaviorRun,
  format: "json" | "csv",
): void {
  const base = [
    safeFilename(run.modelName),
    "run",
    safeFilename(run.scenarioName || "baseline"),
    safeFilename(run.createdAt.slice(0, 10)),
  ].join("-");
  if (format === "json")
    downloadBlob(
      new Blob([behaviorRunJson(run)], { type: "application/json" }),
      `${base}.json`,
    );
  else
    downloadBlob(
      new Blob([behaviorRunCsv(run)], { type: "text/csv;charset=utf-8" }),
      `${base}.csv`,
    );
}
