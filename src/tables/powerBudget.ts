// The power budget: per supply, every load's typical and peak current, what
// the supply can give and how long a battery lasts. A pure function of the
// design; it reads the nets and power state the checks build and changes
// nothing. The walk goes down from each supply (spec "How the budget is
// computed"): follow each part that passes power on through its `drawsFrom`
// feeds, and push what is found below it back up, converted.

import { analyzePower, buildNets, isIdleLine, pinKey } from "../checks/nets";
import type { Net, NetPin, PowerState } from "../checks/nets";
import { tieGroup } from "../checks/rules/shared";
import type { RuleContext } from "../checks/types";
import { MOTOR_WINDINGS } from "../connect/channels";
import type { Design } from "../design/types";
import { getPart } from "../parts/catalog";
import { defaultSettings, resolvePins } from "../parts/types";
import type { PartDef, PinDef, SettingValues } from "../parts/types";
import { sharedMessages } from "../i18n/checks/shared";
import type { Lang } from "../i18n/lang";
import { pinLabelText } from "../i18n/partText";
import { runtimeText, tablesMessages } from "../i18n/tables";

export type BudgetLoad = {
  part: string; // placed-part id
  label: string; // "Arduino Uno R3 (Uno) VIN" or "TT gear motor (Left) via L298N (Driver) OUT1"
  typicalMa: number;
  peakMa: number;
  estimate: boolean;
  /** A stepper: the figure is its coil's current, more than its driver takes from the supply. */
  coil?: true;
};

export type SupplyBlock = {
  supplies: string[]; // placed-part ids; more than one = shared net
  title: string;
  canGiveMa?: number; // absent for shared blocks, supplies outside the design and supplies with no budget
  canGiveEstimate: boolean; // canGiveMa is an estimate
  loads: BudgetLoad[];
  typicalMa: number;
  steadyMa: number; // typicalMa without the steppers: what the supply surely has to give (R220)
  peakMa: number;
  runtimeMin?: number; // batteries only; absent when typicalMa is 0
  capacityMah?: number;
  usablePct?: number; // 80 for 0.8
  overPeak: boolean; // canGiveMa defined and peakMa > canGiveMa
  shared: boolean;
  loopNote: boolean; // a cycle stopped the walk somewhere under this block
  estimate: boolean; // any figure on any path is an estimate
};

/** More than the supply gives even in normal running: rule 4's warning and the tab's line both ask this. */
export const typicalOver = (b: SupplyBlock) => b.canGiveMa !== undefined && b.steadyMa > b.canGiveMa;

type Info = {
  id: string;
  name: string;
  def: PartDef;
  settings: SettingValues;
  pins: PinDef[];
};

type Via = { part: string; pin: PinDef };

/** Current at the net the load was found on. */
type Found = BudgetLoad;

/** What one supply's walk has seen. */
type Walk = {
  visited: Set<string>; // tie groups entered, loads and outputs alike
  outputs: Set<string>; // tie groups that are the source of a net being walked
  motors: Set<string>; // shared by every block: a motor counts once in the budget
  loop: boolean;
};

const isOutput = (p: PinDef) =>
  p.kind === "power-out" || p.kind === "power-rail" || p.kind === "motor-out";

/**
 * A part's outputs in definition order, except that motor outputs take each
 * other's places in label order (B01 before B02), so a motor is named after
 * its first output by label.
 */
export const outputsOf = (i: Info): PinDef[] => {
  const outs = i.pins.filter(isOutput);
  const motors = outs
    .filter((p) => p.kind === "motor-out")
    .sort((x, y) => x.label.localeCompare(y.label, "en", { numeric: true }));
  let next = 0;
  return outs.map((p) => (p.kind === "motor-out" ? motors[next++] : p));
};

/** 220 → "about 3 h 40 min"; the words live in src/i18n/tables.ts. */
export { runtimeText };

/** To 5 min under an hour, else to 10 min. */
function roundRuntime(minutes: number): number {
  return minutes < 60
    ? Math.round(minutes / 5) * 5
    : Math.round(minutes / 10) * 10;
}

/**
 * For each load, the typical current it asks of each regulator it sits behind
 * (`part id → mA` at that part's output), recorded by the walk. Not part of a
 * block's output; `loadOn` reads it for parts that aren't supplies.
 */
const behind = new WeakMap<BudgetLoad, Map<string, number>>();

/**
 * The typical current (mA) the power budget finds on a part's rail: a
 * supply's block total, or the sum of the loads behind a regulator, measured
 * at its output. Null for a part that is neither. Pass `blocks` when the
 * budget is already computed.
 */
export function loadOn(design: Design, partId: string, blocks: SupplyBlock[] = powerBudget(design)): number | null {
  const own = blocks.find((b) => b.supplies.includes(partId));
  if (own) return own.typicalMa;
  let found = false;
  let sum = 0;
  for (const b of blocks)
    for (const l of b.loads) {
      const ma = behind.get(l)?.get(partId);
      if (ma === undefined) continue;
      found = true;
      sum += ma;
    }
  return found ? sum : null;
}

export function powerBudget(design: Design, lang: Lang = "en"): SupplyBlock[] {
  const words = tablesMessages[lang];
  const nets = buildNets(design);
  const power: PowerState = analyzePower(design, nets);
  // Only the rules' helpers are used here, not their words.
  const ctx: RuleContext = { design, nets, power, lang: "en" };

  const infos = new Map<string, Info>();
  for (const placed of design.parts) {
    const def = getPart(placed.type);
    if (!def) continue;
    const settings = { ...defaultSettings(def), ...placed.settings };
    infos.set(placed.id, {
      id: placed.id,
      name: placed.name,
      def,
      settings,
      pins: resolvePins(def, settings),
    });
  }

  const netOfKey = new Map<string, Net>();
  for (const n of nets) for (const p of n.pins) netOfKey.set(pinKey(p.ref), n);
  const netOf = (part: string, pin: string) =>
    netOfKey.get(pinKey({ part, pin }));
  const live = new Set<string>();
  for (const v of power.netVolts.values())
    for (const s of v.sources) live.add(pinKey(s.ref));

  const groupKey = (part: string, pin: string) =>
    `${part}:${tieGroup(ctx, part, pin)[0]}`;

  /**
   * An output worth following: a live source, or a motor terminal (never
   * live). One with nothing wired to it only passes the walk on to outputs
   * drawn from it, which are tested in turn.
   */
  const liveOut = (part: string, o: PinDef) => {
    if (o.kind === "motor-out" || !netOf(part, o.id)) return true;
    return tieGroup(ctx, part, o.id).some((id) =>
      live.has(pinKey({ part, pin: id })),
    );
  };

  // ---- Step 1: supplies (roots only) ----
  const selfPowered = (i: Info) =>
    Boolean(i.def.alwaysPowered) ||
    Boolean(i.def.poweredBySetting && i.settings[i.def.poweredBySetting]);

  /** Pins whose live net powers the part, as analyzePower picks them. */
  const feedPins = (i: Info) => {
    const marked = i.pins.filter(
      (p) => p.powersPart && (p.kind === "power-in" || p.kind === "power-rail"),
    );
    return marked.length ? marked : i.pins.filter((p) => p.kind === "power-in");
  };

  // A setting-powered board is a load when a live pin of a part that is not
  // a root is on one of its feed pins' nets: a supply or any non-setting part
  // to start with, then, repeatedly, a setting-powered board already known
  // to be a load. Setting-powered boards left over are peers: two of them on
  // one rail are roots and share a block.
  const settingPowered = (part: string) => {
    const o = infos.get(part);
    return Boolean(o && !o.def.alwaysPowered && selfPowered(o));
  };
  const feedSources = (i: Info) =>
    feedPins(i).flatMap(
      (p) => power.netVolts.get(netOf(i.id, p.id)?.id ?? "")?.sources ?? [],
    );

  const loadBoards = new Set<string>(); // self-powered, but fed from outside
  const boards = design.parts
    .map((p) => infos.get(p.id))
    .filter((i): i is Info => Boolean(i && selfPowered(i)));
  for (const i of boards)
    if (
      !i.def.alwaysPowered &&
      feedSources(i).some(
        (s) => s.ref.part !== i.id && !settingPowered(s.ref.part),
      )
    )
      loadBoards.add(i.id);
  for (let changed = true; changed; ) {
    changed = false;
    for (const i of boards)
      if (
        !i.def.alwaysPowered &&
        !loadBoards.has(i.id) &&
        feedSources(i).some(
          (s) => s.ref.part !== i.id && loadBoards.has(s.ref.part),
        )
      ) {
        loadBoards.add(i.id);
        changed = true;
      }
  }
  const roots: Info[] = boards.filter((i) => !loadBoards.has(i.id));

  /** A root's live source pins, tied pins counted once. */
  const sourcePins = (i: Info): PinDef[] => {
    const seen = new Set<string>();
    const out: PinDef[] = [];
    for (const p of i.pins) {
      if (p.kind !== "power-out" && p.kind !== "power-rail") continue;
      // A port's power line with no cable in the port gives nothing.
      if (!i.def.alwaysPowered && isIdleLine(design, i.id, p)) continue;
      const net = netOf(i.id, p.id);
      const on = net
        ? Boolean(
            power.netVolts
              .get(net.id)
              ?.sources.some(
                (s) => pinKey(s.ref) === pinKey({ part: i.id, pin: p.id }),
              ),
          )
        : !(
            p.untilPlugged &&
            design.cables.some((c) =>
              [c.a, c.b].some(
                (e) => e.part === i.id && e.port === p.untilPlugged,
              ),
            )
          );
      if (!on) continue;
      const k = groupKey(i.id, p.id);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(p);
    }
    return out;
  };
  const sources = new Map(roots.map((r) => [r.id, sourcePins(r)]));

  // Roots that share a net form one block.
  const parent = new Map(roots.map((r) => [r.id, r.id]));
  const find = (x: string): string =>
    parent.get(x) === x ? x : find(parent.get(x)!);
  const rootIds = new Set(roots.map((r) => r.id));
  for (const v of power.netVolts.values()) {
    const parts = [
      ...new Set(
        v.sources.map((s) => s.ref.part).filter((p) => rootIds.has(p)),
      ),
    ];
    for (const p of parts.slice(1)) parent.set(find(p), find(parts[0]));
  }
  const groups = new Map<string, Info[]>();
  for (const r of roots) {
    const g = groups.get(find(r.id)) ?? [];
    g.push(r);
    groups.set(find(r.id), g);
  }

  // ---- Steps 2-5: the walk ----
  const nameOf = (part: string) => infos.get(part)?.name ?? sharedMessages[lang].aPart;

  const figures = (pin: PinDef) => {
    const t = pin.typicalMa;
    const p = pin.drawMa;
    if (!t && !p) return undefined;
    return {
      typicalMa: (t ?? p)!.value,
      peakMa: (p ?? t)!.value,
      estimate: Boolean(t?.estimate || p?.estimate),
    };
  };

  const found = (np: NetPin, via: Via | undefined): Found | undefined => {
    const f = figures(np.def);
    if (!f) return undefined;
    const name = nameOf(np.ref.part);
    return {
      part: np.ref.part,
      label: via
        ? words.via(name, nameOf(via.part), pinLabelText(lang, via.pin.label))
        : `${name} ${pinLabelText(lang, np.def.label)}`,
      ...f,
      ...(MOTOR_WINDINGS[np.partType]?.kind === "stepper" ? { coil: true as const } : {}),
    };
  };

  /** Loads on a net, with whatever is found behind parts that pass power on. */
  function walkNet(net: Net, via: Via | undefined, w: Walk): Found[] {
    const out: Found[] = [];
    const here = new Set<string>();
    for (const np of net.pins) {
      const part = np.ref.part;
      const info = infos.get(part);
      if (!info) continue;
      const kind = np.def.kind;

      // Step 4: a motor counts once, wherever its first terminal is reached.
      if (kind === "motor-in") {
        if (w.motors.has(part)) continue;
        w.motors.add(part);
        const f = found(np, via);
        if (f) out.push(f);
        continue;
      }
      if (kind !== "power-in" && kind !== "power-rail") continue;
      if (!power.poweredParts.has(part)) continue;
      // A live rail is a source of the net, not a load, unless its board is
      // itself fed from outside.
      if (
        kind === "power-rail" &&
        live.has(pinKey(np.ref)) &&
        !loadBoards.has(part)
      )
        continue;

      const k = groupKey(part, np.def.id);
      if (w.outputs.has(k) || here.has(k)) continue;
      here.add(k);
      if (w.visited.has(k)) {
        w.loop = true; // step 5
        continue;
      }
      w.visited.add(k);

      // Name the pin the walk reached the part through: a port's line (the
      // USB-C power line) rather than a header pin tied to it.
      const entry =
        net.pins.find(
          (x) =>
            x.ref.part === part && x.def.port && groupKey(part, x.def.id) === k,
        ) ?? np;
      const f = found(entry, via);
      if (f) out.push(f);

      // Step 3: outputs that draw from this pin.
      // Tied pins are one pin: an output in the entry's own group (the X5's
      // 5V pins beside its USB-C line) or tied to one already followed here
      // (its two camera 3V3 lines) is not a second visit.
      const group = tieGroup(ctx, part, np.def.id);
      const followed = new Set<string>();
      for (const o of outputsOf(info)) {
        if (group.includes(o.id)) continue;
        if (followed.has(groupKey(part, o.id))) continue;
        if (!o.drawsFrom?.pins.some((x) => group.includes(x))) continue;
        if (!liveOut(part, o)) continue;
        followed.add(groupKey(part, o.id));
        out.push(...follow(part, o, net, w));
      }
    }
    return out;
  }

  /** Walk an output's net and the outputs drawn from it; return the current at its input. */
  function follow(part: string, o: PinDef, inNet: Net | undefined, w: Walk) {
    const k = groupKey(part, o.id);
    // An output reached again adds nothing; only an input group seen twice
    // (in walkNet) is a loop.
    if (w.visited.has(k)) return [];
    w.visited.add(k);
    w.outputs.add(k);
    const outNet = netOf(part, o.id);
    const below = outNet ? walkNet(outNet, { part, pin: o }, w) : [];
    // Outputs that draw from this output in turn (the Uno's 3.3V from its 5V).
    const info = infos.get(part)!;
    const own = tieGroup(ctx, part, o.id);
    const followed = new Set<string>();
    for (const q of outputsOf(info)) {
      if (own.includes(q.id)) continue;
      if (followed.has(groupKey(part, q.id))) continue;
      if (q.drawsFrom?.pins.some((x) => own.includes(x)) && liveOut(part, q)) {
        followed.add(groupKey(part, q.id));
        below.push(...follow(part, q, outNet, w));
      }
    }
    const res = convert(below, o, outNet, inNet);
    res.forEach((l, i) => {
      const m = new Map(behind.get(below[i]));
      m.set(part, below[i].typicalMa);
      behind.set(l, m);
    });
    return res;
  }

  function convert(
    loads: Found[],
    o: PinDef,
    outNet: Net | undefined,
    inNet: Net | undefined,
  ): Found[] {
    const d = o.drawsFrom;
    if (!d || d.converter !== "switching") return loads;
    const vout = outNet && power.netVolts.get(outNet.id)?.volts;
    const vin = inNet && power.netVolts.get(inNet.id)?.volts;
    const eff = d.efficiency?.value;
    if (
      vout === undefined ||
      vin === undefined ||
      !Number.isFinite(vout) ||
      !(vin > 0) ||
      !eff ||
      !(eff > 0)
    )
      return loads.map((l) => ({ ...l, estimate: true }));
    const factor = vout / (vin * eff);
    return loads.map((l) => ({
      ...l,
      typicalMa: l.typicalMa * factor,
      peakMa: l.peakMa * factor,
      estimate: l.estimate || Boolean(d.efficiency?.estimate),
    }));
  }

  // ---- Steps 6-8: one block per group of roots ----
  const order = new Map(design.parts.map((p, n) => [p.id, n]));
  const blocks: SupplyBlock[] = [];
  const motors = new Set<string>();
  const sorted = [...groups.values()].sort(
    (a, b) => order.get(a[0].id)! - order.get(b[0].id)!,
  );
  for (const group of sorted) {
    const w: Walk = {
      visited: new Set(),
      outputs: new Set(),
      motors,
      loop: false,
    };
    for (const r of group)
      for (const p of sources.get(r.id)!) {
        const k = groupKey(r.id, p.id);
        w.visited.add(k);
        w.outputs.add(k);
      }

    const loads: Found[] = [];
    const walked = new Set<string>();
    for (const r of group) {
      // A board's own draw sits on the pins that feed it.
      if (!r.def.alwaysPowered) {
        const feeds = feedPins(r).filter((p) => figures(p));
        if (feeds.length) {
          const fs = feeds.map((p) => ({ f: figures(p)!, p }));
          const typ = fs.reduce((a, b) =>
            b.f.typicalMa > a.f.typicalMa ? b : a,
          );
          const peak = fs.reduce((a, b) => (b.f.peakMa > a.f.peakMa ? b : a));
          loads.push({
            part: r.id,
            label: words.itself(r.name),
            typicalMa: typ.f.typicalMa,
            peakMa: peak.f.peakMa,
            estimate: typ.f.estimate || peak.f.estimate,
          });
        }
      }
      for (const p of sources.get(r.id)!) {
        const net = netOf(r.id, p.id);
        if (!net || walked.has(net.id)) continue;
        walked.add(net.id);
        loads.push(...walkNet(net, undefined, w));
      }
    }

    const typicalMa = loads.reduce((s, l) => s + l.typicalMa, 0);
    const steadyMa = loads.reduce((s, l) => s + (l.coil ? 0 : l.typicalMa), 0);
    const peakMa = loads.reduce((s, l) => s + l.peakMa, 0);
    const shared = group.length > 1;
    let estimate = loads.some((l) => l.estimate);

    let canGiveMa: number | undefined;
    let canGiveEstimate = false;
    let capacityMah: number | undefined;
    let usablePct: number | undefined;
    let runtimeMin: number | undefined;
    if (!shared) {
      const r = group[0];
      const srcs = sources.get(r.id)!;
      let best: PinDef | undefined;
      for (const p of srcs) {
        if (p.fedFrom) continue;
        const v = p.volts?.value ?? p.maxVolts?.value ?? 0;
        const bv = best ? (best.volts?.value ?? best.maxVolts?.value ?? 0) : -1;
        if (v > bv) best = p;
      }
      // A board powered from outside the design has no budget to compare
      // against: its rail figures already net out the board's own draw.
      if (best?.maxCurrentMa && r.def.alwaysPowered) {
        canGiveMa = best.maxCurrentMa.value;
        canGiveEstimate = Boolean(best.maxCurrentMa.estimate);
        if (canGiveEstimate) estimate = true;
      }
      const cap = r.settings.capacityMah;
      const frac = srcs.find((p) => p.usableFraction)?.usableFraction;
      if (typeof cap === "number" && frac) {
        capacityMah = cap;
        usablePct = Math.round(frac.value * 100);
        if (typicalMa > 0) {
          runtimeMin = roundRuntime(((cap * frac.value) / typicalMa) * 60);
          if (frac.estimate) estimate = true;
        }
      }
    }

    const titles = group.map((r) =>
      r.def.alwaysPowered
        ? r.name
        : r.def.poweredBySetting === "usb"
          ? words.usbTitle(r.name)
          : words.ownSupplyTitle(r.name),
    );
    blocks.push({
      supplies: group.map((r) => r.id),
      title: words.sharedTitle(titles),
      canGiveMa,
      canGiveEstimate,
      loads,
      typicalMa,
      steadyMa,
      peakMa,
      runtimeMin,
      capacityMah,
      usablePct,
      overPeak: canGiveMa !== undefined && peakMa > canGiveMa,
      shared,
      loopNote: w.loop,
      estimate,
    });
  }
  return blocks;
}
