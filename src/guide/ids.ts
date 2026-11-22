// The guide's structure: its sections (their ids are the page's anchors, so
// links to /guide.html#parts keep working), the top-bar controls it lists and
// what kind of warning each rule gives. The words are in src/i18n/guide.ts.

import type { RuleId } from "../checks/types";

/** The sections, in page order. Each id is its anchor: keep them stable. */
export const SECTION_IDS = [
  "start-here",
  "first-wiring",
  "find-your-way",
  "toolbar",
  "parts",
  "wire-it",
  "warnings",
  "tables",
  "console",
  "examples-tutorials",
  "save-share-export",
  "present-record",
  "assistant",
  "appearance",
  "keyboard",
  "questions",
] as const;

export type SectionId = (typeof SECTION_IDS)[number];

/** The top bar's controls, left to right as a desktop shows them, then the two a phone adds. */
export const TOOL_IDS = [
  "undo",
  "redo",
  "zoomOut",
  "zoomLevel",
  "zoomIn",
  "showFlow",
  "fit",
  "designs",
  "examples",
  "share",
  "console",
  "assistant",
  "tutorial",
  "theme",
  "language",
  "export",
  "parts",
  "more",
] as const;

export type ToolId = (typeof TOOL_IDS)[number];

/**
 * Which kind of warning each rule gives: a problem, a thing to finish, or
 * either (rule 8's floating-button note is a thing to finish). The guide test
 * holds this to what the rules really return for the warning fixtures.
 */
export type RuleKind = "problem" | "todo" | "both";
export const RULE_KIND: Record<RuleId, RuleKind> = {
  "motor-on-pin": "problem",
  "voltage-mismatch": "problem",
  "power-wrong-place": "problem",
  "too-much-current": "problem",
  "missing-ground": "problem",
  "outputs-fighting": "problem",
  unfinished: "todo",
  "pin-capability": "both",
  "plug-fit": "problem",
  "short-runtime": "todo",
  "switch-same-side": "problem",
  "switch-short": "problem",
};

/** The anchor of a check's row in the guide's table (the app's "Learn more" links aim at it). */
export const checkAnchor = (rule: RuleId): string => `check-${rule}`;
