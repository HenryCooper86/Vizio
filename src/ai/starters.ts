import { evidenceFreshness } from "../model/evidence";
import { assessInterface } from "../model/interfaces";
import type { ConceptBrief } from "../model/review";
import type { Project } from "../model/types";

/**
 * Task starters computed from the project's actual review and interface
 * checks, so each suggestion names the real gaps instead of generic advice.
 */

export type TaskStarter = { label: string; prompt: string };

const BRIEF_FIELDS: ReadonlyArray<readonly [keyof ConceptBrief, string]> = [
  ["targetUser", "target user"],
  ["problem", "problem"],
  ["outcome", "outcome"],
  ["scenario", "scenario"],
  ["constraints", "constraints"],
  ["reviewQuestion", "review question"],
];

function quote(ids: string[]): string {
  return ids.map((id) => `"${id}"`).join(", ");
}

export function taskStarters(project: Project): TaskStarter[] {
  const starters: TaskStarter[] = [];
  const review = project.review;
  const briefGaps = BRIEF_FIELDS.filter(
    ([field]) => !review?.brief[field]?.trim(),
  ).map(([, label]) => label);
  if (briefGaps.length)
    starters.push({
      label: "Complete the brief",
      prompt: `The concept brief is still missing: ${briefGaps.join(", ")}. Based on this concept's items, connections and notes, draft clear, specific entries for those fields and propose them with set_review.`,
    });

  const assumptions = review?.assumptions ?? [];
  const evidenceGaps = assumptions
    .filter(
      (assumption) =>
        assumption.status === "unknown" ||
        assumption.status === "assumed" ||
        !assumption.evidence.trim(),
    )
    .map((assumption) => assumption.id);
  if (evidenceGaps.length)
    starters.push({
      label: "Close evidence gaps",
      prompt: `Assumptions ${quote(evidenceGaps)} lack documented evidence. For each, describe what evidence would support or refute it and where that evidence would come from, then propose updated assumptions with set_review. Use concrete evidence text and at most "documented" status; never claim verification that has not happened.`,
    });

  const unrecorded = assumptions
    .filter(
      (assumption) =>
        assumption.status === "documented" &&
        assumption.evidence.trim() &&
        evidenceFreshness(project, assumption) === "unrecorded",
    )
    .map((assumption) => assumption.id);
  if (unrecorded.length)
    starters.push({
      label: "Plan evidence recording",
      prompt: `Assumptions ${quote(unrecorded)} are documented but their evidence snapshots are not recorded yet. Outline the recording path for each: what to capture, where it should live, and when it should be re-verified. Describe the path only — do not fabricate evidence or claim a recorded snapshot.`,
    });

  const interfaces = project.connections.filter(
    (edge) => edge.kind !== "mechanical",
  );
  const states = interfaces.reduce(
    (counts, edge) => {
      counts[assessInterface(project, edge).state]++;
      return counts;
    },
    { checked: 0, failed: 0, unassessed: 0, "not-applicable": 0 } as Record<
      "checked" | "failed" | "unassessed" | "not-applicable",
      number
    >,
  );
  const statusCounts = assumptions.reduce<Record<string, number>>(
    (counts, assumption) => {
      counts[assumption.status] = (counts[assumption.status] ?? 0) + 1;
      return counts;
    },
    {},
  );
  const question = review?.brief.reviewQuestion.trim();
  starters.push({
    label: "Tell the review story",
    prompt: `Summarize this concept's review story for a teammate: the target user, problem and outcome, ${review?.requirements.length ?? 0} requirements, assumption evidence status (${
      Object.entries(statusCounts)
        .map(([status, count]) => `${count} ${status}`)
        .join(", ") || "none declared"
    })${
      interfaces.length
        ? `, and interface declarations (${states.failed} failed, ${states.unassessed} unassessed, ${states.checked} checked)`
        : ""
    }. ${
      question
        ? `Then answer the review question: "${question}".`
        : "Then suggest the sharpest review question still missing from the brief."
    }`,
  });
  return starters;
}
