// Runs every warning rule over a design.

import type { Design } from "../design/types";
import type { Lang } from "../i18n/lang";
import { analyzePower, buildNets } from "./nets";
import { driverChannels } from "./rules/driverChannels";
import { missingGround } from "./rules/missingGround";
import { motorOnPin } from "./rules/motorOnPin";
import { outputsFighting } from "./rules/outputsFighting";
import { pinCapability } from "./rules/pinCapability";
import { plugFit } from "./rules/plugFit";
import { motorVoltage } from "./rules/motorVoltage";
import { powerWrongPlace } from "./rules/powerWrongPlace";
import { runningDraw } from "./rules/runningDraw";
import { shortRuntime } from "./rules/shortRuntime";
import { switchSameSide, withoutSameSideLegs } from "./rules/switchSameSide";
import { switchShort } from "./rules/switchShort";
import { tooMuchCurrent } from "./rules/tooMuchCurrent";
import { unfinished } from "./rules/unfinished";
import { voltageMismatch } from "./rules/voltageMismatch";
import { RULE_ORDER } from "./types";
import type { Rule, RuleContext, Warning } from "./types";

export type { Rule, RuleContext, RuleId, Warning } from "./types";

/** Every rule. Order doesn't matter: results are sorted by RULE_ORDER. */
export const RULES: Rule[] = [
  motorOnPin,
  voltageMismatch,
  powerWrongPlace,
  motorVoltage, // rule 3 too: a motor far over its rated volts
  tooMuchCurrent,
  driverChannels, // rule 4 too: a motor driver's channels
  runningDraw, // rule 4 too: everything a battery feeds, in normal running
  missingGround,
  outputsFighting,
  unfinished,
  pinCapability,
  plugFit,
  shortRuntime,
  switchSameSide,
  switchShort,
];

const rank = (w: Warning) => RULE_ORDER.indexOf(w.rule);

/**
 * Problems first, then todos; within each, by rule order (1–12), then id. The
 * words are in `lang`; which warnings fire, and everything but their words,
 * is the same in every language.
 */
export function runChecks(d: Design, lang: Lang = "en"): Warning[] {
  const ctx = contextOf(d, lang);
  const found = preEmpt(
    ctx,
    RULES.flatMap((rule) => rule(ctx)),
  );
  return found.sort(
    (a, b) =>
      Number(a.severity === "todo") - Number(b.severity === "todo") ||
      rank(a) - rank(b) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

function contextOf(d: Design, lang: Lang): RuleContext {
  const nets = buildNets(d);
  return { design: d, nets, power: analyzePower(d, nets), lang };
}

/**
 * A same-side switch's warning stands in for the problems the switch causes
 * (one mistake, one warning): run the rules again with its leg wires taken
 * out and keep only the problems that are still there: the same id, or the
 * same rule about parts that are all in the first run's warning (a switch
 * that adds one more load to an overloaded rail changes the warning's id,
 * not the mistake). A problem only the second run has is never added. Rule
 * 11 itself and todos always stay. Only runs when rule 11 fired.
 */
function preEmpt(ctx: RuleContext, found: Warning[]): Warning[] {
  const flagged = found
    .filter((w) => w.rule === "switch-same-side")
    .flatMap((w) => w.parts);
  if (!flagged.length) return found;
  const without = contextOf(withoutSameSideLegs(ctx, flagged), ctx.lang);
  const still = RULES.flatMap((rule) => rule(without));
  const stillThere = (w: Warning) =>
    still.some(
      (s) =>
        s.id === w.id ||
        (s.rule === w.rule &&
          s.severity === w.severity &&
          s.parts.length > 0 &&
          s.parts.every((p) => w.parts.includes(p))),
    );
  return found.filter(
    (w) =>
      w.rule === "switch-same-side" || w.severity === "todo" || stillThere(w),
  );
}
