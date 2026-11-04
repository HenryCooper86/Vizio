// Rule 7 (a todo, not a problem): a part still missing required pins, or one
// that needs power and has none. A required pin counts as connected when a
// wire ends on it or on a pin tied to it (R7); a tie to a port line doesn't
// count. Only parts with powersPart pins or required power-in pins need power
// (R18).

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
import {
  article,
  batteriesFor,
  emptyRequiredPort,
  fits,
  joinList,
  labelOn,
  partName,
  pinsOfPart,
  placedSupplies,
  portRole,
  range,
  socketsFor,
  tieGroup,
  tieName,
  tieWired,
  volts,
  warningId,
} from "./shared";

// Listing order and the fix's wording, by pin kind.
const GROUPS: { kinds: PinKind[]; one: string; many?: string }[] = [
  {
    kinds: ["power-in", "power-rail"],
    one: "to a power source",
  },
  {
    kinds: ["power-out"],
    one: "to the parts it powers",
    many: "to the parts they power",
  },
  { kinds: ["ground"], one: "to a GND pin", many: "to GND pins" },
  {
    kinds: ["io", "input", "output", "shifted"],
    one: "to a board pin",
    many: "to board pins",
  },
  {
    kinds: ["motor-in"],
    one: "to a motor driver's output",
    many: "to a motor driver's outputs",
  },
  { kinds: ["motor-out"], one: "to a motor" },
];
const groupOf = (p: PinDef) => {
  const i = GROUPS.findIndex((g) => g.kinds.includes(p.kind));
  return i < 0 ? GROUPS.length : i;
};
const isFeed = (p: PinDef) => p.kind === "power-in" || p.kind === "power-rail";

/**
 * "Wire VCC to a power source, GND to a GND pin and Trig and Echo to board
 * pins." A pin with its own `todoFix` gives that sentence instead, after the
 * generic steps, once per distinct text; "{pins}" in it names the missing
 * pins that share it ("DC−" when DC+ is already wired).
 */
function wiringFix(missing: PinDef[]): string {
  const generic = missing.filter((p) => !p.todoFix);
  const own = [...new Set(missing.flatMap((p) => p.todoFix ?? []))].map(
    (text) =>
      text.replace(
        "{pins}",
        joinList(missing.filter((p) => p.todoFix === text).map((p) => p.label)),
      ),
  );
  const steps: string[] = [];
  GROUPS.forEach((g, i) => {
    const labels = generic.filter((p) => groupOf(p) === i).map((p) => p.label);
    if (labels.length)
      steps.push(
        `${joinList(labels)} ${labels.length > 1 ? (g.many ?? g.one) : g.one}`,
      );
  });
  const rest = generic.filter((p) => groupOf(p) === GROUPS.length);
  if (rest.length) steps.push(joinList(rest.map((p) => p.label)));
  return [...(steps.length ? [`Wire ${joinList(steps)}.`] : []), ...own].join(
    " ",
  );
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
    if (made)
      return {
        text: `plug ${article(made.s.name)} into its ${port.label}`,
        generic: false,
      };
    if (plugs.length) {
      const [{ s, out }] = plugs;
      // A barrel jack is the board's side: the supply has "a 12 V supply with
      // a 6.0 × 2.5 mm plug", a plain spec with no example, for 160 chars.
      const barrel = /^(.+?) DC barrel jack$/.exec(PORT_TYPE_LABEL[port.type]);
      if (barrel && out.volts)
        return {
          text: `plug a ${volts(out.volts.value)} V supply with a ${barrel[1]} plug into its ${port.label}`,
          generic: true,
        };
      // Every port type's label takes "a"; "USB-C port" reads "USB-C".
      const kind = PORT_TYPE_LABEL[port.type].replace(/ port$/, "");
      return {
        text: `plug a ${kind} power supply such as the ${s.name} into its ${port.label}`,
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
  if (batteriesFor(f.minInVolts, f.maxInVolts, need).length) return true;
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
    return batteriesFor(inp.minInVolts, inp.maxInVolts, 0).length > 0;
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
        text: `Power ${partName(ctx, supplier.ref.part)} first, since ${f.label} gets its power from it.`,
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
  const labels = joinList(
    named.map((p) => p.label),
    "or",
  );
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
    wire = `wire ${labelOn(ctx, c.part, c.def.label)} to ${f.label}`;
    break;
  }
  if (!wire) {
    const ranged = named.filter((f) => f.minInVolts || f.maxInVolts);
    if (ranged.length < named.length || ranged.some(wireable))
      wire = `wire ${labels} to a battery or regulator`;
    else {
      const each = named.map(
        (f) => `${f.label} to a supply of ${range(f.minInVolts, f.maxInVolts)}`,
      );
      wire = `wire ${joinList(each, "or")}`;
      estimate = named.some(
        (f) => f.minInVolts?.estimate || f.maxInVolts?.estimate,
      );
    }
    if (!setting) wire += ", or to a board pin that has power";
  }
  // The longer "such as" lead drops "in its settings" (160-char copy).
  const ways = [
    ...(plugIn ? [plugIn.text] : []),
    ...(setting
      ? [
          `turn on “${setting.label}”${plugIn?.generic ? "" : " in its settings"}`,
        ]
      : []),
    wire,
  ];
  const text =
    ways.length > 1
      ? `${ways.slice(0, -1).join(", ")}, or ${ways[ways.length - 1]}.`
      : `${ways[0]}.`;
  return { text: text[0].toUpperCase() + text.slice(1), estimate };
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
function portFix(type: string, port: PortDef): string {
  const to = socketsFor(type, port);
  if (port.worksWith && to.length)
    return `Plug ${port.label} into ${article(to[0].def.name)}'s ${PORT_TYPE_LABEL[to[0].port.type]}.`;
  if (to.length) {
    const boards = to.filter((x) => x.def.category === "Boards");
    const names = joinList(
      [...new Set((boards.length ? boards : to).map((x) => x.def.name))].map(
        article,
      ),
      "or",
    );
    const own = getPart(type);
    const role = own && portRole(own, port.id);
    return role?.gives && !role.takes
      ? `Plug ${names} into ${port.label}.`
      : `Plug ${port.label} into ${names}.`;
  }
  return `Plug ${port.label} into a ${PORT_TYPE_LABEL[port.type]}.`;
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
  const label = (id: string) => portDefs.find((q) => q.id === id)!.label;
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
        `Connect ${partName(ctx, placedId)}'s ${empty.label} first, since ${label(f.port!.id)} gets its power through it.`
      );
    };
    if (feed) {
      // A socket that gives power: its part may itself wait on a cable.
      const first =
        feed.def.port && feed.def.kind === "power-out"
          ? connect(feed.ref.part)
          : undefined;
      return (
        first ||
        `Power ${partName(ctx, feed.ref.part)} first, since ${label(f.port!.id)} gets its power from it.`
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
  const ports = joinList(portsToPlug.map(label), "or");
  if (suppliers.some((s) => s.def.category === "Power"))
    return `Plug a power supply into ${ports}.`;
  // Given through a socket of the port's own type: a board's. Only through a
  // cable to another type (the D457's FAKRA to the camera board's
  // mini-FAKRA): the parts that give it.
  if (suppliers.some((s) => types.includes(s.port.type)))
    return `Plug ${ports} into a board's ${joinList(
      [...new Set(types)].map((t) => PORT_TYPE_LABEL[t]),
      "or",
    )}.`;
  if (suppliers.length)
    return `Plug ${ports} into ${joinList(
      suppliers.map((s) => article(s.def.name)),
      "or",
    )}.`;
  const free = portsToPlug.filter((id) => !plugged(id));
  const own = ctx.design.parts.find((p) => p.id === partId)!.type;
  const withSocket = allParts().filter((def) =>
    (def.ports ?? []).some((q) => types.some((t) => cableTypeFor(t, q.type))),
  );
  const into = [
    ...withSocket.filter((d) => d.id !== own).map((d) => article(d.name)),
    ...withSocket
      .filter((d) => d.id === own)
      .map((d) => `the free socket of ${article(d.name)} that has power`),
  ];
  return `Plug ${joinList((free.length ? free : portsToPlug).map(label), "or")} ${into.map((x) => `into ${x}`).join(", or ")}.`;
}

export const unfinished: Rule = (ctx) => {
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
      out.push({
        id: warningId("unfinished", [part.id, port.id]),
        rule: "unfinished",
        severity: "todo",
        what: `${name} ${port.label} isn't connected yet.`,
        why: `${name} won't work until a cable is plugged into ${port.label}.`,
        fix: portFix(part.type, port),
        parts: [part.id],
        wires: [],
        estimate: false,
      });
    }

    const pins = pinsOfPart(ctx, part.id);
    if (!pins.length) continue;

    // Tie groups count once: list the first missing pin of each.
    const missing: PinDef[] = [];
    const seen = new Set<string>();
    for (const p of pins) {
      if (!p.required || p.port) continue; // a port's lines are joined by its cable
      if (tieWired(ctx, part.id, p.id)) continue;
      const key = tieGroup(ctx, part.id, p.id).join(",");
      if (seen.has(key)) continue;
      seen.add(key);
      // The pin stands for its tie group: a named group goes by its name.
      missing.push({ ...p, label: tieName(ctx, part.id, p.id) ?? p.label });
    }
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
    const labels = missing.map((p) => p.label).join(", ");
    const what = !missing.length
      ? `${name} has no power.`
      : noPower
        ? `${name} has no power and still needs: ${labels}.`
        : `${name} still needs: ${labels}.`;
    const why = missing.length
      ? `${name} won't work until ${missing.length > 1 ? "these pins are" : "this pin is"} connected.`
      : `${name} won't run until it gets power.`;
    const power =
      !missing.length && feeds.length
        ? powerFix(ctx, netOfPin, part.id, feeds)
        : undefined;
    const fix = missing.length
      ? wiringFix(missing)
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
  return out;
};
