// Rule 7 (a todo, not a problem): a part still missing required pins, or one
// that needs power and has none. A required pin counts as connected when a
// wire ends on it or on a pin tied to it (R7); a tie to a port line doesn't
// count. Only parts with powersPart pins or required power-in pins need power
// (R18).

import { allParts, getPart } from "../../parts/catalog";
import { PORT_TYPE_LABEL, type PortType } from "../../parts/ports";
import { defaultSettings, resolvePins } from "../../parts/types";
import type { PartDef, PinDef, PinKind, PortDef } from "../../parts/types";
import type { Net } from "../nets";
import { pinKey } from "../nets";
import type { Rule, RuleContext, Warning } from "../types";
import {
  joinList,
  partName,
  pinsOfPart,
  tieGroup,
  tieName,
  tieWired,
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
 * generic steps, once per distinct text.
 */
function wiringFix(missing: PinDef[]): string {
  const generic = missing.filter((p) => !p.todoFix);
  const own = [...new Set(missing.flatMap((p) => p.todoFix ?? []))];
  const steps: string[] = [];
  GROUPS.forEach((g, i) => {
    const labels = generic.filter((p) => groupOf(p) === i).map((p) => p.label);
    if (labels.length)
      steps.push(`${joinList(labels)} ${labels.length > 1 ? (g.many ?? g.one) : g.one}`);
  });
  const rest = generic.filter((p) => groupOf(p) === GROUPS.length);
  if (rest.length) steps.push(joinList(rest.map((p) => p.label)));
  return [...(steps.length ? [`Wire ${joinList(steps)}.`] : []), ...own].join(" ");
}

function powerFix(
  ctx: RuleContext,
  netOfPin: Map<string, Net>,
  partId: string,
  feeds: PinDef[],
): string {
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
      return `Power ${partName(ctx, supplier.ref.part)} first, since ${f.label} gets its power from it.`;
  }
  // Tied feed pins (the Pi's two 5V pins) are named once.
  const named = new Set<string>();
  const labels = joinList(
    feeds
      .filter((f) => {
        const key = tieGroup(ctx, partId, f.id).join(",");
        if (named.has(key)) return false;
        named.add(key);
        return true;
      })
      .map((p) => tieName(ctx, partId, p.id) ?? p.label),
    "or",
  );
  const setting = def?.settings?.find((s) => s.id === def.poweredBySetting);
  if (setting)
    return `Turn on “${setting.label}” in its settings, or wire ${labels} to a battery or regulator.`;
  return `Wire ${labels} to a battery or regulator, or to a board pin that has power.`;
}

/** "a Bus Servo Adapter (A)", "an STS3215 bus servo": "an" before a vowel sound. */
const article = (name: string) =>
  /^([AEIOU]|[FHLMNRSX][A-Z0-9])/.test(name) ? `an ${name}` : `a ${name}`;

/** Catalog parts that give power out through a port of one of these types (a USB-C power adapter, a board's camera socket). */
function suppliersThrough(types: PortType[]): PartDef[] {
  return allParts().filter((def) => {
    const pins = resolvePins(def, defaultSettings(def));
    return (def.ports ?? []).some(
      (q) =>
        types.includes(q.type) &&
        pins.some((x) => x.port?.id === q.id && x.kind === "power-out"),
    );
  });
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
  /** A required port of a placed part with no cable in it. */
  const emptyRequired = (placedId: string) => {
    const placed = ctx.design.parts.find((x) => x.id === placedId)!;
    return (getPart(placed.type)?.ports ?? []).find(
      (q) =>
        q.required &&
        !ctx.design.cables.some((c) =>
          [c.a, c.b].some((e) => e.part === placed.id && e.port === q.id),
        ),
    );
  };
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
      const empty = emptyRequired(placedId);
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
  if (suppliers.some((d) => d.category === "Power"))
    return `Plug a power supply into ${joinList(portsToPlug.map(label), "or")}.`;
  if (suppliers.length)
    return `Plug ${joinList(portsToPlug.map(label), "or")} into a board's ${joinList(
      [...new Set(types)].map((t) => PORT_TYPE_LABEL[t]),
      "or",
    )}.`;
  const free = portsToPlug.filter((id) => !plugged(id));
  const own = ctx.design.parts.find((p) => p.id === partId)!.type;
  const withSocket = allParts().filter((def) =>
    (def.ports ?? []).some((q) => types.includes(q.type)),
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
        fix: `Plug a cable into ${port.label}, from a part with a matching socket.`,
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
    const fix = missing.length
      ? wiringFix(missing)
      : feeds.length
        ? powerFix(ctx, netOfPin, part.id, feeds)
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
      estimate: false,
    });
  }
  return out;
};
