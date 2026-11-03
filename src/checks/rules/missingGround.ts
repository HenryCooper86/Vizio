// Rule 5: two parts joined by a signal wire whose grounds aren't joined.
// Battery packs count through their −. A pair is skipped while either part
// still has its required GND unwired: the "unfinished" todo already asks for
// it (one mistake, one warning), and while either part's ground sits on a net
// with a live supply: that's a short, which rule 3 reports, and joining
// grounds would only spread it.

import type { PinKind } from "../../parts/types";
import type { Net } from "../nets";
import { pinKey } from "../nets";
import type { Rule, RuleContext, Warning } from "../types";
import { partName, pinsOfPart, tieWired, warningId } from "./shared";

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
      what: `${an} and ${bn} share a signal wire but no ground.`,
      why: "A signal is measured against ground, so without a shared ground the parts can't read each other and may act at random.",
      fix: `Connect a GND pin on ${an} to a GND pin on ${bn}.`,
      parts: [a, b],
      wires: [...wires],
      estimate: false,
    });
  }
  return out;
};
