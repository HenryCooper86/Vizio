// Rule 5: two parts joined by a signal wire whose grounds aren't joined, or
// one that takes power from another it shares no ground with (R217).
// Battery packs count through their −. A pair is skipped while either part
// still has its required GND unwired: the "unfinished" todo already asks for
// it (one mistake, one warning), and while either part's ground sits on a net
// with a live supply: that's a short, which rule 3 reports, and joining
// grounds would only spread it.

import { pick } from "../../i18n/lang";
import { missingGroundMessages } from "../../i18n/checks/missingGround";
import type { PinDef, PinKind } from "../../parts/types";
import type { Net } from "../nets";
import { pinKey } from "../nets";
import type { Rule, RuleContext, Warning } from "../types";
import { netProblem } from "./powerWrongPlace";
import { groundFor, looseMinus, returnGroups } from "./returnPath";
import { labelOn, partName, pinLabel, pinsOfPart, tieWired, warningId } from "./shared";

const SIGNAL = new Set<PinKind>(["io", "input", "output", "shifted"]);

type Grounds =
  { nets: Set<string>; pending: boolean; live: boolean } | undefined;

function groundsOf(
  ctx: RuleContext,
  netOfPin: Map<string, Net>,
  partId: string,
): Grounds {
  const pins = pinsOfPart(ctx, partId).filter((p) => p.kind === "ground");
  if (!pins.length) return undefined;
  const nets = new Set<string>();
  let pending = false;
  let live = false;
  for (const p of pins) {
    const net = netOfPin.get(pinKey({ part: partId, pin: p.id }));
    if (net) {
      nets.add(net.id);
      if (ctx.power.netVolts.has(net.id)) live = true;
    }
    // A port's ground line is joined by its cable; any other required
    // ground waits for a wire on it or a pin tied to it, as the "unfinished"
    // todo asks (the bus servo adapter's DC− with only a servo cabled).
    if (p.required && (p.port ? !net : !tieWired(ctx, partId, p.id)))
      pending = true;
  }
  return { nets, pending, live };
}

export const missingGround: Rule = (ctx) => {
  const netOfPin = new Map<string, Net>();
  for (const n of ctx.nets)
    for (const p of n.pins) netOfPin.set(pinKey(p.ref), n);

  // Pairs of parts (in first-seen order) and the signal wires between them.
  const pairs = new Map<string, { a: string; b: string; wires: Set<string> }>();
  for (const net of ctx.nets) {
    const parts = [
      ...new Set(
        net.pins.filter((p) => SIGNAL.has(p.def.kind)).map((p) => p.ref.part),
      ),
    ];
    for (let i = 0; i < parts.length; i++) {
      for (let j = i + 1; j < parts.length; j++) {
        const key = [parts[i], parts[j]].sort().join("|");
        const pair = pairs.get(key) ?? {
          a: parts[i],
          b: parts[j],
          wires: new Set<string>(),
        };
        for (const w of net.wireIds) pair.wires.add(w);
        pairs.set(key, pair);
      }
    }
  }

  const out: Warning[] = [];
  const m = pick(missingGroundMessages, ctx.lang);
  for (const { a, b, wires } of pairs.values()) {
    const ga = groundsOf(ctx, netOfPin, a);
    const gb = groundsOf(ctx, netOfPin, b);
    if (!ga || !gb || ga.pending || gb.pending || ga.live || gb.live) continue;
    if ([...ga.nets].some((n) => gb.nets.has(n))) continue;
    const an = partName(ctx, a);
    const bn = partName(ctx, b);
    out.push({
      id: warningId("missing-ground", [a, b]),
      rule: "missing-ground",
      severity: "problem",
      what: m.what(an, bn),
      why: m.why,
      fix: m.fix(an, bn),
      parts: [a, b],
      wires: [...wires],
      estimate: false,
    });
  }

  // A part that takes power from another, with no ground between the two: the
  // current has no way back (R217). Any one of a net's sources will do.
  const back = returnGroups(ctx);
  const reach = (g: { nets: Set<string> }) => new Set([...g.nets].map(back));
  const said = new Set(out.map((w) => w.id));
  for (const net of ctx.nets) {
    const sources = (ctx.power.netVolts.get(net.id)?.sources ?? []).filter((s) => !s.def.port);
    if (!sources.length || netProblem(ctx, net)) continue;
    const from = sources.map((s) => ({ s, g: groundsOf(ctx, netOfPin, s.ref.part) }));
    // A supply with no ground pin to wire, or one still waiting for its wire, says nothing yet.
    if (from.some(({ s, g }) => !g || g.pending || g.live || looseMinus(ctx, s.ref.part))) continue;
    for (const fed of net.pins) {
      if (fed.def.port || (fed.def.kind !== "power-in" && fed.def.kind !== "power-rail")) continue;
      if (sources.some((s) => s.ref.part === fed.ref.part)) continue;
      const g = groundsOf(ctx, netOfPin, fed.ref.part);
      if (!g || g.pending || g.live) continue;
      const mine = reach(g);
      if (from.some((x) => [...reach(x.g!)].some((n) => mine.has(n)))) continue;
      const { s } = from[0];
      const pair = [fed.ref.part, s.ref.part];
      const id = warningId("missing-ground", pair);
      if (said.has(id)) continue;
      said.add(id);
      const ground = (part: string, pin: PinDef | undefined) => labelOn(ctx, part, pinLabel(ctx, pin?.label ?? "GND"));
      out.push({
        id,
        rule: "missing-ground",
        severity: "problem",
        what: m.powerWhat(partName(ctx, fed.ref.part), partName(ctx, s.ref.part)),
        why: m.powerWhy(partName(ctx, fed.ref.part)),
        fix: m.powerFix(ground(s.ref.part, groundFor(ctx, s)), ground(fed.ref.part, groundFor(ctx, fed))),
        parts: pair,
        wires: [...net.wireIds],
        estimate: false,
      });
    }
  }
  return out;
};
