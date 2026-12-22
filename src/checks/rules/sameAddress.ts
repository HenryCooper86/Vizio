// Two I²C parts that answer at one address on one bus (ruling R218). Each
// takes the board's call as its own and both pull the data line at once, so
// it is rule 6's mistake (two outputs on one wire), and the warning is rule
// 6's. Which address a part answers at is the catalog's (`PartDef.i2c`) with
// the wiring of its address pin, or the address the maker chose on its card.
//
// Quiet where the drawing can't say: an address pin on a board pin is the
// code's to set, and parts that move their address in software only clash
// while two are awake together (the VL53L0X, each on its own SHDN pin).

import { getPart } from "../../parts/catalog";
import { I2C_SETTING, hexAddress, settingAddresses } from "../../parts/i2c";
import type { PinDef } from "../../parts/types";
import type { PinRef } from "../../design/types";
import { outputsFightingMessages } from "../../i18n/checks/outputsFighting";
import { pick } from "../../i18n/lang";
import { i2cLook, type I2cLook, type I2cPart } from "../i2c";
import { pinKey } from "../nets";
import type { RuleContext, Warning } from "../types";
import { fits, labelOn, partName, pinsOfPart, textOf, warningId } from "./shared";

/** What frees one of the parts, for the warning's words and for "Connect it for me". */
export type AddressFix =
  | { how: "pin"; part: string; pin: string; to: PinRef; address: number }
  | { how: "unpin"; part: string; pin: string; address: number }
  | { how: "chosen"; part: string; address: number }
  | { how: "hold"; part: string; pin: string }
  | { how: "bus"; part: string; board: string; sda: string; scl: string }
  | { how: "none"; part: string };

export type Clash = { address: number; parts: string[]; fix: AddressFix };

/** Of parts at one address, the ones awake together: null when no two are. */
function awakeTogether(look: I2cLook, at: I2cPart[]): I2cPart[] | null {
  const groups = new Map<string, I2cPart[]>();
  for (const p of at) {
    const pin = p.facts.heldOffBy;
    const by = pin && look.held(p.id, pin) === "code" ? `held:${look.busOf(look.netAt({ part: p.id, pin })!)}` : "awake";
    groups.set(by, [...(groups.get(by) ?? []), p]);
  }
  return [...groups.values()].find((g) => g.length > 1) ?? null;
}

/** Where an address pin goes to be held high: the part's own supply where its page says that, its own output, then any other supply the page allows. */
function highFor(ctx: RuleContext, look: I2cLook, part: string, pin: PinDef): PinRef | null {
  const tie = pin.tieHigh;
  if (!tie) return null;
  const source = (p: PinDef) => !p.port && (p.kind === "power-out" || p.kind === "power-rail");
  if (tie.sameAs) return look.netAt({ part, pin: tie.sameAs })?.pins.find((p) => source(p.def) && fits(p.def, undefined, tie.maxVolts))?.ref ?? null;
  // Its own output first, then a board's rail before a battery's or a converter's.
  const order = [...ctx.design.parts].sort((a, b) => rank(a.id, a.type) - rank(b.id, b.type));
  function rank(id: string, type: string) {
    return id === part ? 0 : getPart(type)?.category === "Boards" ? 1 : 2;
  }
  // The lowest level the chip reads as high is 0.7 of its own, which every 3.3 V class supply is over.
  const least = { value: 3, source: tie.maxVolts.source };
  for (const placed of order) {
    const found = pinsOfPart(ctx, placed.id).find((p) => source(p) && fits(p, least, tie.maxVolts));
    if (found) return { part: placed.id, pin: found.id };
  }
  return null;
}

/** A second bus on the board the first one is wired to, with nothing at this address on it yet. */
function otherBus(ctx: RuleContext, look: I2cLook, p: I2cPart): AddressFix | null {
  const io = ctx.nets.filter((n) => look.busOf(n) === p.sda).flatMap((n) => n.pins).find((q) => q.def.kind === "io");
  const board = io?.ref.part;
  if (!board) return null;
  const pins = pinsOfPart(ctx, board).filter((q) => q.kind === "io" && q.group !== "mcu");
  const data = pins.filter((q) => q.caps?.includes("i2c-sda"));
  const clock = pins.filter((q) => q.caps?.includes("i2c-scl"));
  const net = (pin: string) => look.netAt({ part: board, pin });
  for (const [i, sda] of data.entries()) {
    const scl = clock[i];
    if (!scl) continue;
    const [a, b] = [net(sda.id), net(scl.id)];
    if (a && look.busOf(a) === p.sda) continue;
    // Free, or already an I²C bus with nothing at this address.
    const carries = (n: typeof a, cap: "i2c-sda" | "i2c-scl") => !n || n.pins.every((q) => q.ref.part === board || q.def.needs?.includes(cap));
    if (!carries(a, "i2c-sda") || !carries(b, "i2c-scl")) continue;
    if (a && look.parts.some((q) => q.sda === look.busOf(a) && q.address === p.address)) continue;
    return { how: "bus", part: p.id, board, sda: sda.id, scl: scl.id };
  }
  return null;
}

function fixFor(ctx: RuleContext, look: I2cLook, clash: I2cPart[]): AddressFix {
  const { sda, scl } = clash[0];
  const taken = new Set(look.parts.filter((p) => p.sda === sda && p.scl === scl).map((p) => p.address));
  // The part added last is the one to change.
  const last = [...clash].reverse();
  const each = (f: (p: I2cPart) => AddressFix | null) => {
    for (const p of last) {
      const x = f(p);
      if (x) return x;
    }
    return null;
  };
  return (
    each((p) => {
      const a = p.facts.pin;
      if (!a) return null;
      const now = look.held(p.id, a.id);
      if (now === a.when) return taken.has(p.facts.address) ? null : { how: "unpin", part: p.id, pin: a.id, address: p.facts.address };
      if (now !== null || taken.has(a.address)) return null;
      const def = pinsOfPart(ctx, p.id).find((q) => q.id === a.id);
      const ground = a.when === "low" ? groundOf(ctx, look, p) : null;
      const to = a.when === "low" ? ground : def && highFor(ctx, look, p.id, def);
      return to ? { how: "pin", part: p.id, pin: a.id, to, address: a.address } : null;
    }) ??
    each((p) => {
      const free = settingAddresses(p.def).find((a) => !taken.has(a));
      return free === undefined ? null : { how: "chosen", part: p.id, address: free };
    }) ??
    each((p) => {
      const pin = p.facts.heldOffBy;
      return pin ? { how: "hold", part: p.id, pin } : null;
    }) ??
    each((p) => otherBus(ctx, look, p)) ?? { how: "none", part: last[0].id }
  );
}

/** A ground for an address pin: a board's free one, else the first the part's own ground is joined to. */
function groundOf(ctx: RuleContext, look: I2cLook, p: I2cPart): PinRef | null {
  const own = pinsOfPart(ctx, p.id).find((q) => q.kind === "ground");
  const joined = own ? (look.netAt({ part: p.id, pin: own.id })?.pins ?? []).filter((q) => q.def.kind === "ground" && q.ref.part !== p.id) : [];
  const board = joined.find((q) => getPart(q.partType)?.category === "Boards") ?? joined[0];
  if (!board) return own ? { part: p.id, pin: own.id } : null;
  const wired = new Set(ctx.design.wires.flatMap((w) => [pinKey(w.a), pinKey(w.b)]));
  const free = pinsOfPart(ctx, board.ref.part).find((q) => q.kind === "ground" && !q.port && !wired.has(pinKey({ part: board.ref.part, pin: q.id })));
  return free ? { part: board.ref.part, pin: free.id } : board.ref;
}

/** Every set of parts that answer together, with what frees one of them. */
export function addressClashes(ctx: RuleContext): Clash[] {
  const look = i2cLook(ctx.design, ctx.nets, ctx.power);
  const groups = new Map<string, I2cPart[]>();
  for (const p of look.parts) {
    if (p.byCode || p.sda === null || p.scl === null) continue;
    const key = `${p.sda}/${p.scl}/${p.address}`;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const out: Clash[] = [];
  for (const at of groups.values()) {
    const both = at.length > 1 ? awakeTogether(look, at) : null;
    if (both) out.push({ address: both[0].address, parts: both.map((p) => p.id), fix: fixFor(ctx, look, both) });
  }
  return out;
}

export const addressClashId = (parts: string[]) => warningId("outputs-fighting", [I2C_SETTING, ...parts]);

export function sameAddress(ctx: RuleContext): Warning[] {
  const m = pick(outputsFightingMessages, ctx.lang).address;
  const label = (part: string, pin: string) => labelOn(ctx, part, pinsOfPart(ctx, part).find((p) => p.id === pin)?.label ?? pin);
  const words = (x: AddressFix): string => {
    const name = partName(ctx, x.part);
    const bare = (part: string, pin: string) => pinsOfPart(ctx, part).find((p) => p.id === pin)?.label ?? pin;
    const option = (address: number) => textOf(ctx, x.part).option(I2C_SETTING, hexAddress(address));
    switch (x.how) {
      case "pin":
        return m.pinFix(label(x.part, x.pin), label(x.to.part, x.to.pin), hexAddress(x.address));
      case "unpin":
        return m.unpinFix(label(x.part, x.pin), hexAddress(x.address));
      case "chosen": {
        const def = getPart(ctx.design.parts.find((p) => p.id === x.part)?.type ?? "");
        return def?.i2c?.chosen === "unit" ? m.unitFix(name, option(x.address)) : m.jumperFix(name, option(x.address));
      }
      case "hold":
        return m.holdFix(label(x.part, x.pin));
      case "bus":
        return m.busFix(name, bare(x.board, x.sda), bare(x.board, x.scl), partName(ctx, x.board));
      case "none":
        return m.fix(name);
    }
  };
  return addressClashes(ctx).map((c) => ({
    id: addressClashId(c.parts),
    rule: "outputs-fighting",
    severity: "problem",
    what: m.what(c.parts.map((p) => partName(ctx, p)), hexAddress(c.address)),
    why: m.why,
    fix: words(c.fix),
    parts: c.parts,
    wires: ctx.design.wires.filter((w) => [w.a, w.b].some((e) => c.parts.includes(e.part) && busLine(ctx, e))).map((w) => w.id),
    estimate: false,
  }));
}

const busLine = (ctx: RuleContext, e: PinRef) =>
  pinsOfPart(ctx, e.part).some((p) => p.id === e.pin && p.needs?.some((c) => c === "i2c-sda" || c === "i2c-scl"));

