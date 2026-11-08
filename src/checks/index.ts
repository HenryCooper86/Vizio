// Runs every warning rule over a design.

import type { Design } from "../design/types";
import type { Lang } from "../i18n/lang";
import { analyzePower, buildNets } from "./nets";
import { missingGround } from "./rules/missingGround";
import { motorOnPin } from "./rules/motorOnPin";
import { outputsFighting } from "./rules/outputsFighting";
import { pinCapability } from "./rules/pinCapability";
import { plugFit } from "./rules/plugFit";
import { powerWrongPlace } from "./rules/powerWrongPlace";
import { shortRuntime } from "./rules/shortRuntime";
import { sameSideWires, switchSameSide } from "./rules/switchSameSide";
import { tooMuchCurrent } from "./rules/tooMuchCurrent";
import { unfinished } from "./rules/unfinished";
import { voltageMismatch } from "./rules/voltageMismatch";
import { RULE_ORDER } from "./types";
import type { Rule, Warning } from "./types";

export type { Rule, RuleContext, RuleId, Warning } from "./types";

/** Every rule. Order doesn't matter: results are sorted by RULE_ORDER. */
export const RULES: Rule[] = [
  motorOnPin,
  voltageMismatch,
  powerWrongPlace,
  tooMuchCurrent,
  missingGround,
  outputsFighting,
  unfinished,
  pinCapability,
  plugFit,
  shortRuntime,
  switchSameSide,
];

const rank = (w: Warning) => RULE_ORDER.indexOf(w.rule);

/**
 * Problems first, then todos; within each, by rule order (1–11), then id. The
 * words are in `lang`; which warnings fire, and everything but their words,
 * is the same in every language.
 */
export function runChecks(d: Design, lang: Lang = "en"): Warning[] {
  const nets = buildNets(d);
  const ctx = { design: d, nets, power: analyzePower(d, nets), lang };
  // A net through a same-side switch is that switch's mistake: rule 11 is the
  // one problem there (one mistake, one warning).
  const sameSide = sameSideWires(ctx);
  const found = RULES.flatMap((rule) => rule(ctx)).filter(
    (w) =>
      w.rule === "switch-same-side" ||
      w.severity === "todo" ||
      !w.wires.some((id) => sameSide.has(id)),
  );
  return found.sort(
    (a, b) =>
      Number(a.severity === "todo") - Number(b.severity === "todo") ||
      rank(a) - rank(b) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}
