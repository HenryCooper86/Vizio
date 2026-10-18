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
};
export type ReviewComment = {
  id: string;
  text: string;
  author: string;
  createdAt: string;
  revisionId: string;
  resolved: boolean;
};
export type ConceptReview = {
  brief: ConceptBrief;
  requirements: Requirement[];
  assumptions: Assumption[];
  comments?: ReviewComment[];
};

const id = z.string().min(1).max(100);
const refs = (max: number) =>
  z
    .array(id)
    .max(max)
    .refine((ids) => new Set(ids).size === ids.length, "Links must be unique");
const links = { itemIds: refs(501), connectionIds: refs(1000) };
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
  };
  return JSON.stringify(review) === JSON.stringify(project.review)
    ? project
    : { ...project, review };
}
