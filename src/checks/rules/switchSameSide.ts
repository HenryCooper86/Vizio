// Rule 11: a switch wired only on one side. A part whose contact pins are
// tied in groups (the push button's legs 1 and 2, 3 and 4) does nothing when
// every wired contact sits in one tie group: the legs are joined inside, so
// pressing it changes nothing. Once per part.
//
// This is also the one warning for any net that runs through such a group:
// `sameSideNets` names those nets and runChecks drops other problems on them,
// since the mistake is the button's (one mistake, one warning). A supply and
// ground on the two legs, for instance, is the same-side button's mistake
// rather than a bare short.

import { pick } from "../../i18n/lang";
import { switchSameSideMessages } from "../../i18n/checks/switchSameSide";
import type { PinDef } from "../../parts/types";
import { pinKey } from "../nets";
import type { Net } from "../nets";
import type { Rule, RuleContext, Warning } from "../types";
import {
  pinLabel,
  partName,
  pinsOfPart,
  tieGroup,
  warningId,
} from "./shared";

type SameSide = { part: string; wired: PinDef[]; other: PinDef[] };

/** Parts with two or more wired contact pins, all in one tie group. */
function sameSide(ctx: RuleContext): SameSide[] {
  const wiredKeys = new Set(
    ctx.design.wires.flatMap((w) => [pinKey(w.a), pinKey(w.b)]),
  );
  const out: SameSide[] = [];
  for (const p of ctx.design.parts) {
    const contacts = pinsOfPart(ctx, p.id).filter((d) => d.kind === "contact");
    const wired = contacts.filter((d) => wiredKeys.has(pinKey({ part: p.id, pin: d.id })));
    if (wired.length < 2) continue;
    const group = tieGroup(ctx, p.id, wired[0].id);
    if (!wired.every((d) => group.includes(d.id))) continue;
    out.push({
      part: p.id,
      wired,
      other: contacts.filter((d) => !group.includes(d.id)),
    });
  }
  return out;
}

export const switchSameSide: Rule = (ctx) => {
  const m = pick(switchSameSideMessages, ctx.lang);
  return sameSide(ctx).map((s): Warning => {
    const nets = netsOf(ctx.nets, s);
    return {
      id: warningId("switch-same-side", [s.part]),
      rule: "switch-same-side",
      severity: "problem",
      what: m.what(
        partName(ctx, s.part),
        s.wired.map((d) => pinLabel(ctx, d.label)),
      ),
      why: m.why,
      fix: m.fix(s.other.map((d) => pinLabel(ctx, d.label))),
      parts: [s.part],
      wires: nets.flatMap((n) => n.wireIds),
      estimate: false,
    };
  });
};

const netsOf = (nets: Net[], s: SameSide): Net[] =>
  nets.filter((n) =>
    n.pins.some(
      (p) => p.ref.part === s.part && s.wired.some((d) => d.id === p.ref.pin),
    ),
  );

/** Ids of the wires on nets that run through a same-side switch's wired legs. */
export function sameSideWires(ctx: RuleContext): Set<string> {
  return new Set(
    sameSide(ctx).flatMap((s) => netsOf(ctx.nets, s).flatMap((n) => n.wireIds)),
  );
}
