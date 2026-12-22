// Rule 7 (a todo, not a problem): a part still missing required pins, or one
// that needs power and has none. A required pin counts as connected when a
// wire ends on it or on a pin tied to it (R7); a tie to a port line doesn't
// count, and a pin the board holds low (`heldLow`, R175) needs a wire that
// reaches something able to take it high. Only parts with powersPart pins or required power-in pins need power
// (R18). A battery or plug-in supply with something on its + and nothing on
// its − is unfinished too (R217).

import { pick } from "../../i18n/lang";
import { partText, portTypeLabel } from "../../i18n/partText";
import {
  unfinishedMessages,
  type WireGroup,
} from "../../i18n/checks/unfinished";
import { CATALOG, allParts, getPart } from "../../parts/catalog";
import {
  PORT_TYPE_LABEL,
  cableTypeFor,
  takesPower,
  type PortType,
} from "../../parts/ports";
import { defaultSettings, resolvePins } from "../../parts/types";
import type { PartDef, PinDef, PinKind, PortDef } from "../../parts/types";
import type { Net } from "../nets";
import { pinKey } from "../nets";
import type { Rule, RuleContext, Warning } from "../types";
import { chargerFirst, groundFor, looseMinus } from "./returnPath";
import {
  batteryNames,
  emptyRequiredPort,
  fits,
  labelOn,
  partName,
  pinLabel,
  pinsOfPart,
  placedSupplies,
  portRole,
  socketsFor,
  textOf,
  tieGroup,
  tieName,
  tieWired,
  warningId,
  words,
} from "./shared";

const msgs = (ctx: RuleContext) => pick(unfinishedMessages, ctx.lang);

// Listing order, by pin kind; the fix's wording for each group is in the
// messages.
const GROUPS: { kinds: PinKind[]; key: WireGroup }[] = [
  { kinds: ["power-in", "power-rail"], key: "feed" },
  { kinds: ["power-out"], key: "out" },
  { kinds: ["ground"], key: "ground" },
  { kinds: ["io", "input", "output", "shifted"], key: "signal" },
  { kinds: ["motor-in"], key: "motorIn" },
  { kinds: ["motor-out"], key: "motorOut" },
];
const groupOf = (p: PinDef) => {
  const i = GROUPS.findIndex((g) => g.kinds.includes(p.kind));
  return i < 0 ? GROUPS.length : i;
};
const isFeed = (p: PinDef) => p.kind === "power-in" || p.kind === "power-rail";

/**
 * A `heldLow` input whose wires reach nothing that could take it high: only
 * its own part's pins, or other parts' inputs (a DRV8825's RST joined to its
 * SLP and to nothing else). What is on the far end isn't judged further: a
 * board pin, an output or a supply all count, and the other rules speak for
 * the ones that are wrong there. The part's own power output counts too (the
 * ILI9341 breakout's IM1–IM3 on its 3Vo, as Adafruit's guide wires them; R202).
 */
function undriven(ctx: RuleContext, partId: string, pinId: string): boolean {
  const net = ctx.nets.find((n) => n.pins.some((q) => q.ref.part === partId && q.ref.pin === pinId));
  return !net || !net.pins.some((q) => (q.ref.part !== partId && q.def.kind !== "input") || q.def.kind === "power-out");
}

/**
 * "Wire VCC to a power source, GND to a GND pin and Trig and Echo to board
 * pins." A pin with its own `todoFix` gives that sentence instead, after the
 * generic steps, once per distinct text; "{pins}" in it names the missing
 * pins that share it ("DC−" when DC+ is already wired). The texts are told
 * apart by the part data's English, and each is said in the context's
 * language.
 */
function wiringFix(
  ctx: RuleContext,
  partId: string,
  missing: PinDef[],
): string {
  const m = msgs(ctx);
  const generic = missing.filter((p) => !p.todoFix);
  const own = [...new Set(missing.flatMap((p) => p.todoFix ?? []))].map(
    (text) => {
      const sharing = missing.filter((p) => p.todoFix === text);
      // The translation is for the part data's text; a text it doesn't
      // know (another settings variant) is given as the pin has it.
      const type = ctx.design.parts.find((p) => p.id === partId)?.type ?? "";
      const known = partText("en", type).todoFix(sharing[0].id) === text;
      const said =
        (known && textOf(ctx, partId).todoFix(sharing[0].id)) || text;
      return said.replace("{pins}", m.pinsSlot(sharing.map((p) => pinLabel(ctx, p.label))));
    },
  );
  const steps: string[] = [];
  GROUPS.forEach((g, i) => {
    const labels = generic.filter((p) => groupOf(p) === i).map((p) => pinLabel(ctx, p.label));
    if (labels.length) steps.push(m.step(g.key, labels));
  });
  const rest = generic.filter((p) => groupOf(p) === GROUPS.length);
  if (rest.length) steps.push(m.restStep(rest.map((p) => pinLabel(ctx, p.label))));
  return m.wiring(steps, own);
}

/**
 * The part's required pins that still need a wire, in the definition's order.
 * Tie groups count once: the first missing pin of each. Also what "Connect it
 * for me" sets out to wire (R180).
 */
export function missingPins(ctx: RuleContext, partId: string): PinDef[] {
  const missing: PinDef[] = [];
  const seen = new Set<string>();
  for (const p of pinsOfPart(ctx, partId)) {
    if (!p.required || p.port) continue; // a port's lines are joined by its cable
    if (tieWired(ctx, partId, p.id) && !(p.heldLow && undriven(ctx, partId, p.id))) continue;
    const key = tieGroup(ctx, partId, p.id).join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    missing.push(p);
  }
  return missing;
}

const cabled = (ctx: RuleContext, partId: string, portId: string) =>
  ctx.design.cables.some((c) =>
    [c.a, c.b].some((e) => e.part === partId && e.port === portId),
  );

/**
 * "plug a 12 V Power Supply into its DC jack": an empty port of the part that
 * takes its power, and a catalog power supply whose plug fits it and gives a
 * voltage the port takes and the current it draws. A supply made for this board (`madeFor`) comes
 * first and is named; any other is "a USB-C power supply such as" it (ruling
 * R8′), and `generic` says so.
 */
function plugInFix(
  ctx: RuleContext,
  partId: string,
): { text: string; generic: boolean } | undefined {
  const type = ctx.design.parts.find((p) => p.id === partId)?.type ?? "";
  const def = getPart(type);
  const pins = pinsOfPart(ctx, partId);
  const m = msgs(ctx);
  for (const port of def?.ports ?? []) {
    if (cabled(ctx, partId, port.id)) continue;
    if (!takesPower(pins, def?.ties, port.id)) continue;
    const lines = pins.filter(
      (p) =>
        p.port?.id === port.id &&
        (p.kind === "power-in" || p.kind === "power-rail"),
    );
    // What the supply must give: the port's draw (its lines are tied, as a
    // USB-C port's VBUS, so the largest one, not their sum).
    const need = Math.max(0, ...lines.map((l) => l.drawMa?.value ?? 0));
    const plugs = allParts().flatMap((s) => {
      if (s.category !== "Power") return [];
      const out = resolvePins(s, defaultSettings(s));
      return (s.ports ?? [])
        .filter(
          (q) =>
            cableTypeFor(q.type, port.type) &&
            (!q.worksWith || q.worksWith.includes(type)) &&
            out.some(
              (x) =>
                x.port?.id === q.id &&
                x.kind === "power-out" &&
                (x.maxCurrentMa?.value ?? 0) >= need &&
                lines.every((l) => fits(x, l.minInVolts, l.maxInVolts)),
            ),
        )
        .map((q) => ({
          s,
          q,
          out: out.find((x) => x.port?.id === q.id && x.kind === "power-out")!,
        }));
    });
    const made = plugs.find(({ q }) => q.madeFor?.includes(type));
    const its = textOf(ctx, partId).port(port.id);
    if (made) return { text: m.plugMade(made.s.name, its), generic: false };
    if (plugs.length) {
      const [{ s, out }] = plugs;
      // A barrel jack is the board's side: the supply has "a 12 V supply with
      // a 6.0 × 2.5 mm plug", a plain spec with no example, for 160 chars.
      const barrel = /^(.+?) DC barrel jack$/.exec(PORT_TYPE_LABEL[port.type]);
      if (barrel && out.volts)
        return {
          text: m.plugBarrel(out.volts.value, barrel[1], its),
          generic: true,
        };
      return {
        text: m.plugGeneric(portTypeLabel(ctx.lang, port.type), s.name, its),
        generic: true,
      };
    }
  }
  return undefined;
}

/**
 * A catalog part can feed this pin by wire: a battery that fits, or a
 * regulator set to a voltage in its range (the LM2596's output setting) and
 * fed by a catalog battery. Nothing can feed the RDK X3 Module's 12 V input
 * this way: the batteries give at most 9 V, and a buck converter only steps
 * down (B39).
 */
function wireable(f: PinDef): boolean {
  const need = f.drawMa?.value ?? 0;
  if (batteryNames(f.minInVolts, f.maxInVolts, need).length) return true;
  return CATALOG.some((def) => {
    const s = def.settings?.find((x) => x.type === "number" && x.unit === "V");
    if (!s || s.type !== "number") return false;
    const lo = Math.max(s.min, f.minInVolts?.value ?? s.min);
    if (lo > Math.min(s.max, f.maxInVolts?.value ?? s.max)) return false;
    const pins = resolvePins(def, { ...defaultSettings(def), [s.id]: lo });
    const inp = pins.find((p) => p.kind === "power-in" && !p.port);
    const out = pins.find((p) => p.kind === "power-out" && !p.port);
    if (!inp || !out || !fits(out, f.minInVolts, f.maxInVolts)) return false;
    if ((out.maxCurrentMa?.value ?? 0) < need) return false;
    return batteryNames(inp.minInVolts, inp.maxInVolts, 0).length > 0;
  });
}

/**
 * The fix for a part with no power. Fed by a part that has no power itself:
 * power that part first. Otherwise its ways to get power, in order: a
 * catalog supply in its own power socket, its "powered by" setting, and a
 * wire to a feed pin from an unwired supply already on the diagram (B57: a
 * power part, or one with a port made for this board, backlog ruling R13),
 * or else from "a battery or regulator". When no catalog battery or regulator
 * can meet the feed's draw, the wire goes to "a supply of" the feed's range
 * (B39), whether or not a supply also fits its socket (backlog ruling R14).
 */
function powerFix(
  ctx: RuleContext,
  netOfPin: Map<string, Net>,
  partId: string,
  feeds: PinDef[],
): { text: string; estimate: boolean } {
  const placed = ctx.design.parts.find((p) => p.id === partId)!;
  const def = getPart(placed.type);
  const m = msgs(ctx);
  // Fed by a part that has no power itself: power that part first.
  for (const f of feeds) {
    const net = netOfPin.get(pinKey({ part: partId, pin: f.id }));
    const supplier = net?.pins.find(
      (p) =>
        p.ref.part !== partId &&
        (p.def.kind === "power-rail" || p.def.kind === "power-out") &&
        !ctx.power.poweredParts.has(p.ref.part),
    );
    if (supplier)
      return {
        text: m.powerFirst(partName(ctx, supplier.ref.part), pinLabel(ctx, f.label)),
        estimate: false,
      };
  }
  // Tied feed pins (the Pi's two 5V pins) are named once.
  const seen = new Set<string>();
  const named = feeds
    .filter((f) => {
      const key = tieGroup(ctx, partId, f.id).join(",");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((p) => ({ ...p, label: tieName(ctx, partId, p.id) ?? p.label }));
  const setting = def?.settings?.find((s) => s.id === def.poweredBySetting);
  const plugIn = plugInFix(ctx, partId);
  let wire: string | undefined;
  let estimate = false;
  for (const c of placedSupplies(ctx)) {
    if (c.part === partId) continue;
    // Only a power part, or one with a port made for this board, is a
    // supply to suggest: not another board's header (backlog ruling R13).
    const from = getPart(
      ctx.design.parts.find((p) => p.id === c.part)?.type ?? "",
    );
    if (
      from?.category !== "Power" &&
      !from?.ports?.some((q) => q.madeFor?.includes(placed.type))
    )
      continue;
    const f = named.find(
      (x) =>
        fits(c.def, x.minInVolts, x.maxInVolts) &&
        (c.def.maxCurrentMa?.value ?? 0) >= (x.drawMa?.value ?? 0),
    );
    if (!f) continue;
    wire = m.wireFrom(labelOn(ctx, c.part, c.def.label), pinLabel(ctx, f.label));
    break;
  }
  if (!wire) {
    const ranged = named.filter((f) => f.minInVolts || f.maxInVolts);
    if (ranged.length < named.length || ranged.some(wireable))
      wire = m.wireBattery(named.map((p) => pinLabel(ctx, p.label)));
    else {
      wire = m.wireSupplies(
        named.map((f) => ({
          label: pinLabel(ctx, f.label),
          min: f.minInVolts,
          max: f.maxInVolts,
        })),
      );
      estimate = named.some(
        (f) => f.minInVolts?.estimate || f.maxInVolts?.estimate,
      );
    }
    if (!setting) wire = m.orBoardPin(wire);
  }
  // The longer "such as" lead drops "in its settings" (160-char copy).
  const ways = [
    ...(plugIn ? [plugIn.text] : []),
    ...(setting
      ? [
          m.turnOn(
            textOf(ctx, partId).setting(setting.id).label,
            !plugIn?.generic,
          ),
        ]
      : []),
    wire,
  ];
  return { text: m.ways(ways), estimate };
}

/**
 * Catalog parts that give power out through a port a cable joins to one of
 * these types (a USB-C power adapter, a board's camera socket, the camera
 * board's GMSL socket for a D457), with that port.
 */
function suppliersThrough(
  types: PortType[],
): { def: PartDef; port: PortDef }[] {
  const out: { def: PartDef; port: PortDef }[] = [];
  for (const def of allParts()) {
    const pins = resolvePins(def, defaultSettings(def));
    const q = (def.ports ?? []).find(
      (q) =>
        types.some((t) => t === q.type || cableTypeFor(t, q.type)) &&
        pins.some((x) => x.port?.id === q.id && x.kind === "power-out"),
    );
    if (q) out.push({ def, port: q });
  }
  return out;
}

/**
 * The fix for an empty required port (B14): the first board it's made for
 * with a socket that fits ("Plug PoE into an RDK X5's PoE header"). With no
 * list, the catalog parts it can be cabled to (`socketsFor`), boards only if
 * any is one; a side that gives power (an adapter's camera side) takes the
 * other part's plug. With none, the socket type.
 */
function portFix(ctx: RuleContext, type: string, port: PortDef): string {
  const m = msgs(ctx);
  const label = partText(ctx.lang, type).port(port.id);
  const to = socketsFor(type, port);
  if (port.worksWith && to.length)
    return m.portMadeFor(
      label,
      to[0].def.name,
      portTypeLabel(ctx.lang, to[0].port.type),
    );
  if (to.length) {
    const boards = to.filter((x) => x.def.category === "Boards");
    const names = [
      ...new Set((boards.length ? boards : to).map((x) => x.def.name)),
    ];
    const own = getPart(type);
    const role = own && portRole(own, port.id);
    return role?.gives && !role.takes
      ? m.intoPort(label, names)
      : m.portInto(label, names);
  }
  return m.portType(label, portTypeLabel(ctx.lang, port.type));
}

/**
 * The fix for a part powered only through its ports' lines (a bus servo, a
 * camera). Cabled to a part that is fed by a wire (the bus servo adapter's
 * DC+) or that gives the power but has none (a board's camera socket): power
 * that part first, or, when that part's power comes through an empty
 * required port (the S100 camera board's J2000), connect that port first.
 * Cabled through a part with an empty required port (the camera adapter's
 * 24PIN): connect that port first. Otherwise, when a catalog
 * power supply fits the socket: plug one in; when only boards give power
 * through it: plug it into a board's socket. Otherwise: name the catalog parts
 * with that socket, for the free ones.
 */
function portPowerFix(
  ctx: RuleContext,
  netOfPin: Map<string, Net>,
  partId: string,
  portFeeds: PinDef[],
  portsToPlug: string[],
  portDefs: PortDef[],
): string {
  const m = msgs(ctx);
  const label = (id: string) => textOf(ctx, partId).port(id);
  const plugged = (id: string) =>
    ctx.design.cables.some((c) =>
      [c.a, c.b].some((e) => e.part === partId && e.port === id),
    );
  for (const f of portFeeds) {
    if (!plugged(f.port!.id)) continue;
    const net = netOfPin.get(pinKey({ part: partId, pin: f.id }));
    const others = net?.pins.filter((p) => p.ref.part !== partId) ?? [];
    const feed =
      others.find((p) => !p.def.port && p.def.kind === "power-in") ??
      others.find(
        (p) =>
          (p.def.kind === "power-out" || p.def.kind === "power-rail") &&
          !ctx.power.poweredParts.has(p.ref.part),
      );
    const connect = (placedId: string) => {
      const empty = emptyRequiredPort(ctx, placedId);
      return (
        empty &&
        m.connectFirst(
          partName(ctx, placedId),
          textOf(ctx, placedId).port(empty.id),
          label(f.port!.id),
        )
      );
    };
    if (feed) {
      // A socket that gives power: its part may itself wait on a cable.
      const first =
        feed.def.port && feed.def.kind === "power-out"
          ? connect(feed.ref.part)
          : undefined;
      return (
        first || m.powerFirst(partName(ctx, feed.ref.part), label(f.port!.id))
      );
    }
    for (const p of others) {
      if (!p.def.port) continue;
      const text = connect(p.ref.part);
      if (text) return text;
    }
  }
  const types = portsToPlug.map(
    (id) => portDefs.find((q) => q.id === id)!.type,
  );
  const suppliers = suppliersThrough(types);
  const ports = portsToPlug.map(label);
  if (suppliers.some((s) => s.def.category === "Power"))
    return m.plugSupply(ports);
  // Given through a socket of the port's own type: a board's. Only through a
  // cable to another type (the D457's FAKRA to the camera board's
  // mini-FAKRA): the parts that give it.
  if (suppliers.some((s) => types.includes(s.port.type)))
    return m.plugIntoBoard(
      ports,
      [...new Set(types)].map((t) => portTypeLabel(ctx.lang, t)),
    );
  if (suppliers.length)
    return m.plugIntoParts(
      ports,
      suppliers.map((s) => s.def.name),
    );
  const free = portsToPlug.filter((id) => !plugged(id));
  const own = ctx.design.parts.find((p) => p.id === partId)!.type;
  const withSocket = allParts().filter((def) =>
    (def.ports ?? []).some((q) => types.some((t) => cableTypeFor(t, q.type))),
  );
  return m.plugIntoAny(
    (free.length ? free : portsToPlug).map(label),
    withSocket.filter((d) => d.id !== own).map((d) => d.name),
    withSocket.filter((d) => d.id === own).map((d) => d.name),
  );
}

// A button or relay leg (contact) counts: the shifter's pull-ups make a
// switch to GND a working input.
const DRIVER_KINDS: PinKind[] = ["output", "io", "shifted", "contact"];

/** A shifter channel's other side: HV1 for LV1, LV1 for HV1. */
const otherSide = (id: string) => {
  const m = /^(lv|hv)(\d+)$/.exec(id);
  return m ? `${m[1] === "lv" ? "hv" : "lv"}${m[2]}` : undefined;
};

/**
 * One todo per shifter channel that passes nothing on: an input sits on one
 * side with no driver, and the other side is unwired or holds no driver
 * either. An input that pulls its line up (I²C) sets a level, so it counts
 * as a driver. A shifter with no rails doesn't get one: its own "still
 * needs" warning says so.
 */
function undrivenChannels(
  ctx: RuleContext,
  netOfPin: Map<string, Net>,
  done: Warning[],
): Warning[] {
  const out: Warning[] = [];
  for (const part of ctx.design.parts) {
    if (part.type !== "level-shifter-bss138") continue;
    // Missing or unpowered rails already have their own warning.
    if (done.some((w) => w.id === warningId("unfinished", [part.id]))) continue;
    for (const pin of pinsOfPart(ctx, part.id)) {
      if (pin.kind !== "shifted" || pin.group !== "lv") continue;
      const farId = otherSide(pin.id);
      if (!farId || !ctx.power.levels.has(pinKey({ part: part.id, pin: pin.id })))
        continue;
      const chan = [pin.id, farId].map((id) => pinKey({ part: part.id, pin: id }));
      const side = (id: string) => {
        const net = netOfPin.get(pinKey({ part: part.id, pin: id }));
        const others = (net?.pins ?? []).filter((p) => !chan.includes(pinKey(p.ref)));
        return {
          wired: Boolean(net),
          driven: others.some(
            (p) =>
              DRIVER_KINDS.includes(p.def.kind) ||
              (p.def.kind === "input" && p.def.pullUp),
          ),
          inputs: others.filter((p) => p.def.kind === "input"),
        };
      };
      const lv = side(pin.id);
      const hv = side(farId);
      if (lv.driven || hv.driven) continue;
      const near = lv.inputs.length ? pin.id : hv.inputs.length ? farId : undefined;
      if (!near) continue;
      const far = near === pin.id ? farId : pin.id;
      const inputs = [...lv.inputs, ...hv.inputs];
      const farWired = (near === pin.id ? hv : lv).wired;
      const both = lv.inputs.length > 0 && hv.inputs.length > 0;
      const text = (c: RuleContext, compact: boolean) => {
        const mm = pick(unfinishedMessages, c.lang);
        const label = (id: string) =>
          pinLabel(c, pinsOfPart(c, part.id).find((p) => p.id === id)?.label ?? id);
        const byPart = new Map<string, string[]>();
        for (const i of inputs)
          byPart.set(i.ref.part, [...(byPart.get(i.ref.part) ?? []), pinLabel(c, i.def.label)]);
        const targets = [...byPart].map(([id, ls]) =>
          labelOn(c, id, words(c).list(ls)),
        );
        const labels = inputs.map((i) => pinLabel(c, i.def.label));
        const shifter = partName(c, part.id);
        return both
          ? {
              what: mm.channelBothWhat(targets, inputs.length, shifter, label(pin.id), label(farId), compact),
              why: mm.channelWhy(labels, compact),
              fix: mm.channelBothFix(label(pin.id), label(farId)),
            }
          : {
              what: mm.channelWhat(targets, inputs.length, shifter, label(near), label(far), farWired, compact),
              why: mm.channelWhy(labels, compact),
              fix: mm.channelFix(label(far), far.startsWith("hv") ? "HV" : "LV", labels, compact),
            };
      };
      const fits160 = (t: { what: string; why: string; fix: string }) =>
        Math.max(t.what.length, t.why.length, t.fix.length) <= 160;
      const compact = !fits160(text({ ...ctx, lang: "en" }, false));
      const { what, why, fix } = text(ctx, compact);
      out.push({
        id: warningId("unfinished", [part.id, pin.id]),
        rule: "unfinished",
        severity: "todo",
        what,
        why,
        fix,
        parts: [part.id],
        wires: ctx.design.wires
          .filter((w) =>
            [w.a, w.b].some((e) => e.part === part.id && chan.includes(pinKey(e))),
          )
          .map((w) => w.id),
        estimate: false,
      });
    }
  }
  return out;
}

export const unfinished: Rule = (ctx) => {
  const m = msgs(ctx);
  const netOfPin = new Map<string, Net>();
  for (const n of ctx.nets)
    for (const p of n.pins) netOfPin.set(pinKey(p.ref), n);

  const out: Warning[] = [];
  for (const part of ctx.design.parts) {
    // A required port with no cable is its own todo.
    for (const port of getPart(part.type)?.ports ?? []) {
      if (!port.required) continue;
      const plugged = ctx.design.cables.some((c) =>
        [c.a, c.b].some((e) => e.part === part.id && e.port === port.id),
      );
      if (plugged) continue;
      const name = partName(ctx, part.id);
      const label = textOf(ctx, part.id).port(port.id);
      out.push({
        id: warningId("unfinished", [part.id, port.id]),
        rule: "unfinished",
        severity: "todo",
        what: m.portWhat(name, label),
        why: m.portWhy(name, label),
        fix: portFix(ctx, part.type, port),
        parts: [part.id],
        wires: [],
        estimate: false,
      });
    }

    const pins = pinsOfPart(ctx, part.id);
    if (!pins.length) continue;

    // The pin stands for its tie group: a named group goes by its name.
    const missing: PinDef[] = missingPins(ctx, part.id).map((p) => ({
      ...p,
      label: tieName(ctx, part.id, p.id) ?? p.label,
    }));
    missing.sort((a, b) => groupOf(a) - groupOf(b));

    const marked = pins.filter((p) => p.powersPart && isFeed(p));
    const allFeeds = marked.length
      ? marked
      : pins.filter((p) => p.required && p.kind === "power-in");
    // Port line pins can't be wired: they get power from a cable's far end.
    const feeds = allFeeds.filter((p) => !p.port);
    const portFeeds = allFeeds.filter((p) => p.port);
    const portDefs = getPart(part.type)?.ports ?? [];
    // A required port with no cable already has its own todo.
    const pluggedOrOptional = (id: string) =>
      !portDefs.find((q) => q.id === id)?.required ||
      ctx.design.cables.some((c) =>
        [c.a, c.b].some((e) => e.part === part.id && e.port === id),
      );
    const portsToPlug = [
      ...new Set(portFeeds.map((p) => p.port!.id).filter(pluggedOrOptional)),
    ];
    const needsPower = feeds.length > 0 || portsToPlug.length > 0;
    const unpowered = needsPower && !ctx.power.poweredParts.has(part.id);
    // A missing power pin already explains the lack of power.
    const noPower = unpowered && !missing.some(isFeed);
    if (!missing.length && !noPower) continue;

    const name = partName(ctx, part.id);
    const labels = missing.map((p) => pinLabel(ctx, p.label));
    const what = !missing.length
      ? m.noPower(name)
      : noPower
        ? m.noPowerNeeds(name, labels)
        : m.needs(name, labels);
    const why = missing.length
      ? m.pinsWhy(name, missing.length > 1)
      : m.powerWhy(name);
    const power =
      !missing.length && feeds.length
        ? powerFix(ctx, netOfPin, part.id, feeds)
        : undefined;
    const fix = missing.length
      ? wiringFix(ctx, part.id, missing)
      : power
        ? power.text
        : portPowerFix(
            ctx,
            netOfPin,
            part.id,
            portFeeds,
            portsToPlug,
            portDefs,
          );

    out.push({
      id: warningId("unfinished", [part.id]),
      rule: "unfinished",
      severity: "todo",
      what,
      why,
      fix,
      parts: [part.id],
      wires: ctx.design.wires
        .filter((w) => w.a.part === part.id || w.b.part === part.id)
        .map((w) => w.id),
      estimate: Boolean(power?.estimate),
    });
  }
  out.push(...undrivenChannels(ctx, netOfPin, out));
  for (const part of ctx.design.parts) {
    const loose = looseMinus(ctx, part.id);
    if (!loose) continue;
    const name = partName(ctx, part.id);
    const minus = pinLabel(ctx, loose.minus.label);
    const fed = chargerFirst(loose.fed);
    const to = fed.map((f) => ({ f, ground: groundFor(ctx, f) })).find((x) => x.ground);
    out.push({
      id: warningId("unfinished", [part.id]),
      rule: "unfinished",
      severity: "todo",
      what: m.needs(name, [minus]),
      why: m.minusWhy(name),
      fix: to ? m.minusFix(minus, labelOn(ctx, to.f.ref.part, pinLabel(ctx, to.ground!.label))) : m.minusFixLoad(minus),
      // What it feeds isn't ready either: nothing runs on one wire.
      parts: [...new Set([part.id, ...fed.map((f) => f.ref.part)])],
      wires: ctx.design.wires.filter((w) => w.a.part === part.id || w.b.part === part.id).map((w) => w.id),
      estimate: false,
    });
  }
  return out;
};
