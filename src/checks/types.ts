import type { Design } from "../design/types";
import type { Net, PowerState } from "./nets";

/** Rule ids in the spec's order (1–9). Warnings sort by this order. */
export const RULE_ORDER = [
  "motor-on-pin",
  "voltage-mismatch",
  "power-wrong-place",
  "too-much-current",
  "missing-ground",
  "outputs-fighting",
  "unfinished",
  "pin-capability",
  "plug-fit",
] as const;

export type RuleId = (typeof RULE_ORDER)[number];

export type Warning = {
  id: string; // stable: `${rule}:${sorted target keys}`
  rule: RuleId;
  severity: "problem" | "todo"; // only "unfinished" is "todo"
  what: string; // one sentence naming the parts and pins
  why: string; // one sentence
  fix: string; // a concrete step
  parts: string[]; // placed-part ids involved
  wires: string[]; // ids of the wires, then cables, on the offending net(s)
  estimate: boolean; // a figure in the text is an estimate
};

export type RuleContext = { design: Design; nets: Net[]; power: PowerState };
export type Rule = (ctx: RuleContext) => Warning[];
