// Two SPI parts picked by one chip select wire (ruling R221). Parts on one
// SPI bus share the clock and data lines and take turns, each listening only
// while its own chip select picks it. On one select they all hear everything:
// screens copy each other and answers collide. It is rule 6's mistake on a
// shared bus, like two parts at one I²C address, so the warning is rule 6's.
// A screen and its own card socket count as two. One part held selected at
// ground hears all that is meant for the others on its bus, so it is the same
// mistake (R222); with the bus to itself it is fine there.
//
// Which pins are the clock, data and selects, and which level picks a part,
// is the catalog's (`PartDef.spi`). Quiet when the parts don't share both the
// clock and the data line (each has a bus of its own, or a wire is still
// missing), when one is picked high and the other low (never both at once),
// and where another rule already has the wire.

import type { PinRef } from "../../design/types";
import { outputsFightingMessages } from "../../i18n/checks/outputsFighting";
import { pick } from "../../i18n/lang";
import { getPart } from "../../parts/catalog";
import type { PartDef } from "../../parts/types";
import { wireGroups } from "../i2c";
import type { NetPin } from "../nets";
import type { RuleContext, Warning } from "../types";
import { freePins, labelOn, partName, pinName, pinsOfPart, warningId } from "./shared";

export type SelectClash = {
  /** The chip selects on the one wire, in the design's order. */
  pins: PinRef[];
  /** The board pin they are on; null when they are held at ground. */
  io: NetPin | null;
  /** One part held selected at ground: the wired chip selects of what shares its bus. */
  others?: PinRef[];
};

const spiOf = (ctx: RuleContext, part: string): PartDef["spi"] => getPart(ctx.design.parts.find((p) => p.id === part)?.type ?? "")?.spi;

/** Is this pin a part's chip select? */
export const isSelect = (ctx: RuleContext, ref: PinRef): boolean => spiOf(ctx, ref.part)?.selects[ref.pin] !== undefined;

export function selectClashes(ctx: RuleContext): SelectClash[] {
  const { busOf, netAt } = wireGroups(ctx.nets);
  const at = (part: string, pin: string) => {
    const net = netAt({ part, pin });
    return net && busOf(net);
  };
  const together = new Map<string, { pins: PinRef[]; bus: string; low: boolean }>();
  for (const { id } of ctx.design.parts) {
    const spi = spiOf(ctx, id);
    if (!spi) continue;
    const [clock, data] = [at(id, spi.clock), at(id, spi.data)];
    if (clock === undefined || data === undefined) continue;
    for (const [pin, level] of Object.entries(spi.selects)) {
      const select = at(id, pin);
      // A select on its own bus line is rule 8's (`busPinShared`).
      if (select === undefined || select === clock || select === data) continue;
      const key = [clock, data, select, level].join();
      const group = together.get(key) ?? { pins: [], bus: [clock, data].join(), low: level === "low" };
      group.pins.push({ part: id, pin });
      together.set(key, group);
    }
  }
  const out: SelectClash[] = [];
  for (const group of together.values()) {
    const { pins, bus, low } = group;
    const others = [...together.values()].filter((g) => g !== group && g.bus === bus).flatMap((g) => g.pins);
    if (pins.length < 2 && !others.length) continue;
    const wire = busOf(netAt(pins[0])!);
    const nets = ctx.nets.filter((n) => busOf(n) === wire);
    // A supply on a signal pin is rule 3's.
    if (nets.some((n) => ctx.power.netVolts.get(n.id)?.sources.length)) continue;
    const on = nets.flatMap((n) => n.pins);
    if (on.some((p) => p.def.kind === "ground")) {
      // Ground picks only a part that is picked low; one picked high just never answers.
      if (low) out.push(pins.length > 1 ? { pins, io: null } : { pins, io: null, others });
      continue;
    }
    if (pins.length < 2) continue;
    // A pin that can't send is rule 8's, and no board pin at all is rule 7's.
    const io = on.find((p) => p.def.kind === "io" && p.def.caps?.includes("out"));
    if (io) out.push({ pins, io });
  }
  return out;
}

/** The board a clash's parts are wired to: the shared pin's, else the one their clock comes from. */
function boardOf(ctx: RuleContext, clash: SelectClash): string | undefined {
  if (clash.io) return clash.io.ref.part;
  const { busOf, netAt } = wireGroups(ctx.nets);
  const { part } = clash.pins[0];
  const clock = busOf(netAt({ part, pin: spiOf(ctx, part)!.clock })!);
  return ctx.nets.filter((n) => busOf(n) === clock).flatMap((n) => n.pins).find((p) => p.def.kind === "io")?.ref.part;
}

export function sharedSelect(ctx: RuleContext, clashes: SelectClash[]): Warning[] {
  const m = pick(outputsFightingMessages, ctx.lang).select;
  const { busOf, netAt } = wireGroups(ctx.nets);
  const name = (ref: PinRef) => labelOn(ctx, ref.part, pinsOfPart(ctx, ref.part).find((p) => p.id === ref.pin)?.label ?? ref.pin);
  // A part beside the held one by its name; the held part's own other select by its pin.
  const otherNames = ({ pins, others = [] }: SelectClash) => [...new Set(others.map((o) => (o.part === pins[0].part ? name(o) : partName(ctx, o.part))))];
  // A held part spoils the others' work only by answering over them.
  const answer = (part: string) => {
    const pin = pinsOfPart(ctx, part).find((p) => p.needs?.includes("spi-miso"));
    const net = pin && netAt({ part, pin: pin.id });
    return net && busOf(net);
  };
  const sharesAnswer = (a: string, b: string) => answer(a) !== undefined && answer(a) === answer(b);
  return clashes.map((clash) => {
    const names = clash.pins.map(name);
    // The first part keeps the pin; at ground, none can.
    const moved = clash.io ? clash.pins.slice(1) : clash.pins;
    const board = boardOf(ctx, clash);
    const free = board ? freePins(ctx, board, ["out"], moved.length).labels : [];
    // Its signal comes through a level shifter now, so it still must.
    const shifter = moved
      .map((ref) => netAt({ part: ref.part, pin: spiOf(ctx, ref.part)!.clock })?.pins.find((p) => p.def.kind === "shifted")?.ref.part)
      .find((id) => id !== undefined);
    const boardName = partName(ctx, board ?? "");
    return {
      id: warningId("outputs-fighting", clash.pins.map((p) => `${p.part}.${p.pin}:select`)),
      rule: "outputs-fighting",
      severity: "problem",
      what: clash.io ? m.what(names, pinName(ctx, clash.io)) : clash.others ? m.heldWhat(names[0], otherNames(clash)) : m.groundWhat(names),
      why: clash.others ? m.heldWhy : m.why,
      fix:
        free.length === moved.length
          ? m.fix(moved.map(name), free, boardName, shifter && partName(ctx, shifter))
          : m.fullFix(moved.map(name), boardName),
      parts: [...new Set([...clash.pins, ...(clash.others ?? []).filter((o) => sharesAnswer(clash.pins[0].part, o.part))].map((p) => p.part))],
      wires: ctx.design.wires.filter((w) => clash.pins.some((p) => [w.a, w.b].some((e) => e.part === p.part && e.pin === p.pin))).map((w) => w.id),
      estimate: false,
    };
  });
}
