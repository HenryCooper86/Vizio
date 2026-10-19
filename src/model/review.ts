import { z } from "zod";
import type { Project } from "./types";

export type ConceptBrief = {
  targetUser: string;
  problem: string;
  outcome: string;
  scenario: string;
  constraints: string;
  reviewQuestion: string;
};
export type ReviewLinks = { itemIds: string[]; connectionIds: string[] };
export type Requirement = ReviewLinks & {
  id: string;
  text: string;
  verification: string;
};
export type Assumption = ReviewLinks & {
  id: string;
  text: string;
  status: "unknown" | "assumed" | "documented" | "verified";
  evidence: string;
  requirementIds: string[];
  evidenceSnapshot?: string;
  /** Source declaration only; copying never transfers confirmation to new hardware. */
  copiedFrom?: { projectId: string; recordId: string; status: Assumption["status"] };
};
export type ReviewComment = {
  id: string;
  text: string;
  author: string;
  createdAt: string;
  revisionId: string;
  resolved: boolean;
};
export type ReviewFunction = ReviewLinks & {
  id: string;
  name: string;
  input: string;
  action: string;
  output: string;
  requirementIds: string[];
};
export type DecisionCriterion = { id: string; label: string };
export type DecisionAlternative = {
  id: string;
  label: string;
  description: string;
  evidence: string;
  /** Missing or blank cells are unknown, never a zero or an implicit score. */
  values: Record<string, string>;
};
export type ReviewDecision = ReviewLinks & {
  id: string;
  question: string;
  owner: string;
  rationale: string;
  nextAction: string;
  requirementIds: string[];
  criteria: DecisionCriterion[];
  alternatives: DecisionAlternative[];
  selectedAlternativeId?: string;
};
export type ReviewReportMetadata = { author: string; recipient: string };
export type ConceptReview = {
  brief: ConceptBrief;
  requirements: Requirement[];
  assumptions: Assumption[];
  comments?: ReviewComment[];
  functions?: ReviewFunction[];
  decisions?: ReviewDecision[];
  report?: ReviewReportMetadata;
};
/** Only allocated engineering content travels with a reusable hardware assembly. */
export type AssemblyReview = Pick<
  ConceptReview,
  "requirements" | "assumptions" | "functions" | "decisions"
>;

const id = z.string().min(1).max(100);
const refs = (max: number) =>
  z
    .array(id)
    .max(max)
    .refine((ids) => new Set(ids).size === ids.length, "Links must be unique");
const links = { itemIds: refs(501), connectionIds: refs(1000) };
const assumptionStatus = z.enum(["unknown", "assumed", "documented", "verified"]);
export const reviewFunctionSchema = z.strictObject({
  id,
  name: z.string().max(160),
  input: z.string().max(2000),
  action: z.string().max(2000),
  output: z.string().max(2000),
  requirementIds: refs(100),
  ...links,
});
export const reviewDecisionSchema = z.strictObject({
  id,
  question: z.string().max(2000),
  owner: z.string().max(160),
  rationale: z.string().max(2000),
  nextAction: z.string().max(2000),
  requirementIds: refs(100),
  ...links,
  criteria: z.array(z.strictObject({
    id,
    label: z.string().max(160),
  })).max(12),
  alternatives: z.array(z.strictObject({
    id,
    label: z.string().max(160),
    description: z.string().max(2000),
    evidence: z.string().max(2000),
    values: z.record(id, z.string().max(2000)).refine(
      (values) => Object.keys(values).length <= 12,
      "An alternative compares at most 12 criteria",
    ),
  })).max(8),
  selectedAlternativeId: id.optional(),
}).superRefine((decision, ctx) => {
  const criteria = new Set(decision.criteria.map((criterion) => criterion.id));
  if (criteria.size !== decision.criteria.length ||
    new Set(decision.alternatives.map((alternative) => alternative.id)).size !== decision.alternatives.length)
    ctx.addIssue({ code: "custom", message: "Decision criteria and alternatives need unique IDs" });
  if (decision.selectedAlternativeId !== undefined &&
    !decision.alternatives.some((alternative) => alternative.id === decision.selectedAlternativeId))
    ctx.addIssue({ code: "custom", message: "The selected alternative must belong to this decision" });
  for (const alternative of decision.alternatives)
    if (Object.keys(alternative.values).some((key) => !criteria.has(key)))
      ctx.addIssue({ code: "custom", message: "Alternative values must reference this decision's criteria" });
});
export const reviewReportMetadataSchema = z.strictObject({
  author: z.string().max(160),
  recipient: z.string().max(160),
});
export const conceptReviewSchema = z.strictObject({
  brief: z.strictObject({
    targetUser: z.string().max(1000),
    problem: z.string().max(2000),
    outcome: z.string().max(2000),
    scenario: z.string().max(2000),
    constraints: z.string().max(2000),
    reviewQuestion: z.string().max(2000),
  }),
  requirements: z
    .array(
      z.strictObject({
        id,
        text: z.string().max(1000),
        verification: z.string().max(2000),
        ...links,
      }),
    )
    .max(100),
  assumptions: z
    .array(
      z.strictObject({
        id,
        text: z.string().max(1000),
        status: z.enum(["unknown", "assumed", "documented", "verified"]),
        copiedFrom: z.strictObject({
          projectId: id,
          recordId: id,
          status: assumptionStatus,
        }).optional(),
        evidence: z.string().max(2000),
        evidenceSnapshot: z.string().regex(/^[a-f0-9]{64}$/).optional(),
        requirementIds: refs(100),
        ...links,
      }),
    )
    .max(100),
  comments: z.array(z.strictObject({
    id,
    text: z.string().trim().min(1).max(4000),
    author: z.string().trim().min(1).max(160),
    createdAt: z.string().datetime(),
    revisionId: id,
    resolved: z.boolean(),
  })).max(200).optional(),
  functions: z.array(reviewFunctionSchema).max(100).optional(),
  decisions: z.array(reviewDecisionSchema).max(50).optional(),
  report: reviewReportMetadataSchema.optional(),
});
export function emptyReview(): ConceptReview {
  return {
    brief: {
      targetUser: "",
      problem: "",
      outcome: "",
      scenario: "",
      constraints: "",
      reviewQuestion: "",
    },
    requirements: [],
    assumptions: [],
  };
}
/** Object deletion retains the statement; only its no-longer-resolving links disappear. */
export function pruneReviewLinks(project: Project): Project {
  if (!project.review) return project;
  const items = new Set([
    ...(project.vehicle ? [project.vehicle.id] : []),
    ...project.items.map((i) => i.id),
  ]);
  const connections = new Set(project.connections.map((c) => c.id));
  const requirements = new Set(project.review.requirements.map((r) => r.id));
  const clean = (r: ReviewLinks) => ({
    itemIds: r.itemIds.filter((id) => items.has(id)),
    connectionIds: r.connectionIds.filter((id) => connections.has(id)),
  });
  const review: ConceptReview = {
    ...project.review,
    requirements: project.review.requirements.map((r) => ({
      ...r,
      ...clean(r),
    })),
    assumptions: project.review.assumptions.map((a) => ({
      ...a,
      ...clean(a),
      requirementIds: a.requirementIds.filter((id) => requirements.has(id)),
    })),
    ...(project.review.functions ? {
      functions: project.review.functions.map((fn) => ({
        ...fn,
        ...clean(fn),
        requirementIds: fn.requirementIds.filter((id) => requirements.has(id)),
      })),
    } : {}),
    ...(project.review.decisions ? {
      decisions: project.review.decisions.map((decision) => ({
        ...decision,
        ...clean(decision),
        requirementIds: decision.requirementIds.filter((id) => requirements.has(id)),
      })),
    } : {}),
  };
  return JSON.stringify(review) === JSON.stringify(project.review)
    ? project
    : { ...project, review };
}
