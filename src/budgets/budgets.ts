import { assetDefinition } from "../assets/catalog";
import type { ComponentItem, Project } from "../model/types";

/**
 * Deterministic engineering-budget arithmetic over user-entered hardware
 * profiles. Nothing here is inferred from the catalog: a value that was not
 * supplied stays unknown, partial totals stay partial, and every assumption
 * the numbers rest on is returned alongside them so UI and exports can
 * disclose it. Topology is authoritative — energy, demand and storage never
 * pool across independent power or data islands — and Vizio never certifies
 * protocol compliance or load adequacy.
 */

/** Mission duration used when the project has none saved (hours). */
export const DEFAULT_BUDGET_DURATION_HOURS = 1;
/** Usable share of a declared battery when the profile omits it (percent). */
export const DEFAULT_USABLE_BATTERY_PERCENT = 100;
/** Decimal units: a rate held for one hour in Mbps → GB (10⁹ bytes). */
export const MBPS_HOUR_TO_DECIMAL_GB = 3600 / 8000;
/** Connection kinds that carry payload between components. */
const DATA_KINDS: Record<string, boolean> = { data: true, wireless: true };

export type BudgetUnknown = {
  itemId: string;
  label: string;
  input: string;
  detail: string;
};

export type BudgetSourceRow = {
  itemId: string;
  label: string;
  batteryWh: number;
  usablePercent: number;
  assumedPercent: boolean;
  usableWh: number;
  /** Positive Wh and positive share, but the usable energy underflowed. */
  usableWhOutOfRange: boolean;
};

export type BudgetLoadRow = { itemId: string; label: string; powerW: number };

export type PowerBusReport = {
  id: string;
  memberIds: string[];
  memberLabels: string[];
  sources: BudgetSourceRow[];
  unknownSources: { itemId: string; label: string }[];
  loads: BudgetLoadRow[];
  /**
   * Bus members with no declared draw. Additional demand prevents an exact
   * runtime; capacity uncertainty is assessed separately. Battery packs are
   * excluded because their own losses are a disclosed idealization.
   */
  unknownLoads: { itemId: string; label: string; carriesBattery: boolean }[];
  /** Single item that both carries a battery and declares its own draw. */
  selfPowered: boolean;
  hasKnownSource: boolean;
  hasSource: boolean;
  drawW: number;
  usableWh: number;
  /** A source's usable energy underflowed, leaving the bus total falsely empty. */
  usableWhOutOfRange: boolean;
  runtimeHours: number | null;
  runtimeOutOfRange: boolean;
  /** Runtime underflowed toward zero — this bus may still be the shortest. */
  runtimeUnderflow: boolean;
};

export type DataLinkReport = {
  connectionId: string;
  kind: "data" | "wireless";
  endpointLabels: [string, string];
  /** Sum of the endpoints' declared rates; undeclared ends contribute 0. */
  loadMbps: number;
  /** Endpoints that declared no rate — their share of the load is unknown. */
  unknownRateEndpoints: string[];
  capacityMbps: number | null;
  capacityDeclaredBy: "both" | "one" | "none";
  utilization: number | null;
  utilizationOutOfRange: boolean;
  oversubscribed: boolean;
};

export type DataBoundaryReport = {
  itemId: string;
  label: string;
  /** Sum of declared rates arriving from directly linked items. */
  ingressMbps: number;
  capacityMbps: number | null;
  linksWithUnknownCapacity: number;
  neighborsWithoutRate: number;
  oversubscribed: boolean;
};

export type StorageTargetRow = {
  itemId: string;
  label: string;
  storageGB: number;
};

export type StorageIslandReport = {
  id: string;
  memberIds: string[];
  memberLabels: string[];
  targets: StorageTargetRow[];
  /** Σ declared storage on this island; null when the island has none. */
  capacityGB: number | null;
  /** Known producer rates on the island. */
  rateMbps: number;
  /** Producers whose rate is undeclared — their volume is unknown. */
  unknownRateProducers: { itemId: string; label: string }[];
  /** rateMbps × duration × 0.45; a lower bound while rates are missing. */
  volumeGB: number;
  /** Positive rate over positive duration, but the volume underflowed. */
  volumeOutOfRange: boolean;
  /**
   * false: known volume exceeds capacity. null: capacity exists but unknown
   * producer rates could overflow it at this duration. true: fits.
   */
  fits: boolean | null;
};

export type BudgetItemRow = {
  itemId: string;
  label: string;
  hardwareName: string;
  powerW?: number;
  batteryWh?: number;
  usablePercent?: number;
  usableWh?: number;
  usableWhOutOfRange?: boolean;
  assumedPercent: boolean;
  dataRateMbps?: number;
  linkCapacityMbps?: number;
  storageGB?: number;
  powerBusId?: string;
  dataLinkCount: number;
  sourceNote?: string;
  unknownInputs: string[];
};

export type BudgetReport = {
  durationHours: number;
  durationAssumed: boolean;
  power: {
    /** Σ known draw of every component, powered or not. */
    totalKnownDrawW: number;
    /** Σ draw and usable capacity across powered buses (never pooled into runtime). */
    suppliedDrawW: number;
    totalUsableWh: number;
    /** Summed usable energy underflowed — not a genuine zero. */
    totalUsableWhOutOfRange: boolean;
    unconnectedDrawW: number;
    assumedPercentSources: number;
    buses: PowerBusReport[];
    unconnectedLoads: BudgetLoadRow[];
    unconnectedSources: BudgetSourceRow[];
    /**
     * The shortest runtime among independent powered buses — energy cannot
     * cross islands, so the limiting bus bounds the whole system.
     */
    runtimeHours: number | null;
    runtimeBound:
      "exact" | "at-most" | "indeterminate" | "out-of-range" | "none";
    limitingBusId?: string;
    limitingBusLabel?: string;
    unknownLoadCount: number;
    unknownSourceCount: number;
    suppliedSourceCount: number;
    outOfRangeBusCount: number;
    /** Every powered bus declares zero draw and no unknowns — truly unbounded. */
    zeroDrawOnly: boolean;
    /** Buses whose only source is a battery with no declared capacity. */
    unknownOnlySourceBuses: number;
    unknowns: BudgetUnknown[];
  };
  data: {
    totalRateMbps: number;
    attributedRateMbps: number;
    knownCapacityMbps: number;
    linksWithUnknownCapacity: number;
    links: DataLinkReport[];
    oversubscribedLinks: DataLinkReport[];
    boundaries: DataBoundaryReport[];
    oversubscribedBoundaries: DataBoundaryReport[];
    unattributed: { itemId: string; label: string; dataRateMbps: number }[];
  };
  storage: {
    islands: StorageIslandReport[];
    /** Σ known rates on islands that have storage. */
    recordableRateMbps: number;
    /** Σ island volumes — a lower bound while producer rates are missing. */
    volumeGB: number;
    /** An island's volume underflowed; the total is not a genuine zero. */
    volumeOutOfRange: boolean;
    totalStorageGB: number;
    missingRateProducers: number;
    fits: boolean | null;
    unreachable: { itemId: string; label: string; dataRateMbps: number }[];
  };
  rows: BudgetItemRow[];
  assumptions: string[];
};

export function fmtNumber(n: number, maxDigits = 2): string {
  if (!Number.isFinite(n)) return "—";
  const rounded = Number(n.toFixed(maxDigits));
  return rounded === 0 && n !== 0
    ? n.toExponential(maxDigits)
    : String(rounded);
}

/** Row label: user's label or the catalog hardware name. */
const displayName = (item: ComponentItem) =>
  item.label || assetDefinition(item.asset).name;

const usableWhOf = (item: ComponentItem): BudgetSourceRow | null => {
  const wh = item.hardware?.batteryWh;
  if (wh === undefined) return null;
  const percent =
    item.hardware?.usableBatteryPercent ?? DEFAULT_USABLE_BATTERY_PERCENT;
  const usableWh = (wh * percent) / 100;
  return {
    itemId: item.id,
    label: displayName(item),
    batteryWh: wh,
    usablePercent: percent,
    assumedPercent: item.hardware?.usableBatteryPercent === undefined,
    usableWh,
    usableWhOutOfRange:
      wh > 0 && percent > 0 && (usableWh === 0 || !Number.isFinite(usableWh)),
  };
};

const connectionJoinable = (p: Project, source: string, target: string) =>
  source !== target &&
  p.items.some((i) => i.id === source && i.kind === "component") &&
  p.items.some((i) => i.id === target && i.kind === "component");

/**
 * Whole-project budget. `durationHours` overrides the saved mission duration
 * (live preview); omit it to read `project.budget`.
 */
export function calculateBudgets(
  project: Project,
  durationHours?: number,
): BudgetReport {
  const components = project.items.filter(
    (i): i is ComponentItem => i.kind === "component",
  );
  const byId = new Map(components.map((c) => [c.id, c]));
  const savedDuration = project.budget?.durationHours;
  const duration =
    durationHours ?? savedDuration ?? DEFAULT_BUDGET_DURATION_HOURS;
  const durationAssumed =
    durationHours === undefined && savedDuration === undefined;

  // Topology: components joined by power, and separately by data, links.
  const powerAdj = new Map<string, string[]>();
  const dataAdj = new Map<string, string[]>();
  for (const edge of project.connections) {
    if (!connectionJoinable(project, edge.source, edge.target)) continue;
    if (edge.kind === "power") {
      const a = powerAdj.get(edge.source) ?? [];
      a.push(edge.target);
      powerAdj.set(edge.source, a);
      const b = powerAdj.get(edge.target) ?? [];
      b.push(edge.source);
      powerAdj.set(edge.target, b);
    } else if (DATA_KINDS[edge.kind]) {
      const a = dataAdj.get(edge.source) ?? [];
      a.push(edge.target);
      dataAdj.set(edge.source, a);
      const b = dataAdj.get(edge.target) ?? [];
      b.push(edge.source);
      dataAdj.set(edge.target, b);
    }
  }

  // Union power-connected components in first-encounter order.
  const buses: PowerBusReport[] = [];
  const busIdOf = new Map<string, string>();
  const unconnectedLoads: BudgetLoadRow[] = [];
  const unconnectedSources: BudgetSourceRow[] = [];
  const powerUnknowns: BudgetUnknown[] = [];
  const visited = new Set<string>();
  for (const start of components) {
    if (visited.has(start.id)) continue;
    const members: ComponentItem[] = [];
    const queue = [start.id];
    visited.add(start.id);
    while (queue.length) {
      const id = queue.shift()!;
      members.push(byId.get(id)!);
      for (const next of powerAdj.get(id) ?? []) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    const wired = members.length > 1;
    const sources = members
      .map(usableWhOf)
      .filter((s): s is BudgetSourceRow => s !== null);
    const unknownSources = members
      .filter(
        (m) => m.asset === "battery" && m.hardware?.batteryWh === undefined,
      )
      .map((m) => ({ itemId: m.id, label: displayName(m) }));
    const loads = members
      .filter((m) => m.hardware?.powerW !== undefined)
      .map((m) => ({
        itemId: m.id,
        label: displayName(m),
        powerW: m.hardware!.powerW!,
      }));
    const drawW = loads.reduce((sum, l) => sum + l.powerW, 0);
    const usableWh = sources.reduce((sum, s) => sum + s.usableWh, 0);
    // A source whose usable energy underflowed still carries a positive
    // (unrepresentable) amount, so a zero bus total can be falsely empty.
    const sourceUnderflow = sources.some((s) => s.usableWhOutOfRange);
    const usableWhOutOfRange = sourceUnderflow && usableWh === 0;
    const hasKnownSource = sources.length > 0;
    const hasSource = hasKnownSource || unknownSources.length > 0;
    const selfPowered = !wired && hasKnownSource && loads.length > 0;

    if (!wired && !selfPowered) {
      // Isolated item: report against the wider system, not as a bus.
      if (loads.length) unconnectedLoads.push(...loads);
      if (sources.length) unconnectedSources.push(...sources);
      for (const s of unknownSources)
        powerUnknowns.push({
          ...s,
          input: "battery capacity",
          detail:
            "battery placed with no declared capacity and no power wiring",
        });
      continue;
    }

    const runtime = hasKnownSource && drawW > 0 ? usableWh / drawW : null;
    // Positive energy (representable or underflowed) whose runtime rounds to
    // zero is an underflow — the bus may still be the shortest, not empty.
    const hasPositiveEnergy = usableWh > 0 || sourceUnderflow;
    const runtimeUnderflow =
      runtime !== null && runtime === 0 && hasPositiveEnergy;
    const runtimeOverflow = runtime !== null && !Number.isFinite(runtime);
    const runtimeOutOfRange = runtimeUnderflow || runtimeOverflow;
    const bus: PowerBusReport = {
      id: `power-bus-${buses.length + 1}`,
      memberIds: members.map((m) => m.id),
      memberLabels: members.map(displayName),
      sources,
      unknownSources,
      loads,
      unknownLoads: [],
      selfPowered,
      hasKnownSource,
      hasSource,
      drawW,
      usableWh,
      usableWhOutOfRange,
      runtimeHours: runtimeOutOfRange ? null : runtime,
      runtimeOutOfRange,
      runtimeUnderflow,
    };
    // Members on a powered bus that declare no draw make the bus total
    // partial. Battery-asset packs are treated as pure sources (their own
    // losses are a disclosed idealization); any other component carrying a
    // battery without declaring its draw is demand we cannot count.
    if (hasSource)
      for (const m of members) {
        if (m.hardware?.powerW !== undefined) continue;
        if (m.asset === "battery") continue;
        bus.unknownLoads.push({
          itemId: m.id,
          label: displayName(m),
          carriesBattery: m.hardware?.batteryWh !== undefined,
        });
      }
    for (const s of unknownSources)
      powerUnknowns.push({
        ...s,
        input: "battery capacity",
        detail: "battery on a powered bus with no declared capacity",
      });
    for (const m of members) busIdOf.set(m.id, bus.id);
    buses.push(bus);
  }

  const supplied = buses.filter((b) => b.hasKnownSource);
  const powered = buses.filter((bus) => bus.hasSource);
  const suppliedDrawW = supplied.reduce((s, b) => s + b.drawW, 0);
  const totalUsableWh = supplied.reduce((s, b) => s + b.usableWh, 0);
  const totalUsableWhOutOfRange =
    totalUsableWh === 0 && supplied.some((b) => b.usableWhOutOfRange);
  const totalKnownDrawW = components
    .filter((c) => c.hardware?.powerW !== undefined)
    .reduce((s, c) => s + c.hardware!.powerW!, 0);
  // Loads wired into a bus that carries no source at all.
  const strandedLoads: BudgetLoadRow[] = buses
    .filter((b) => !b.hasSource)
    .flatMap((b) => b.loads);
  unconnectedLoads.push(...strandedLoads);
  const unconnectedDrawW = unconnectedLoads.reduce(
    (sum, load) => sum + load.powerW,
    0,
  );
  const unknownLoadCount = powered.reduce(
    (s, b) => s + b.unknownLoads.length,
    0,
  );
  const unknownSourceCount = powered.reduce(
    (s, b) => s + b.unknownSources.length,
    0,
  );
  const suppliedSourceCount = supplied.reduce(
    (s, b) => s + b.sources.length,
    0,
  );
  const zeroDrawOnly =
    powered.length > 0 &&
    powered.every(
      (b) =>
        b.drawW === 0 &&
        b.unknownLoads.length === 0 &&
        b.unknownSources.length === 0,
    );
  const unknownOnlySourceBuses = buses.filter(
    (b) => !b.hasKnownSource && b.hasSource && b.loads.length > 0,
  ).length;
  // The system runs as long as its shortest bus: independent islands never
  // share energy, so the limiting bus bounds the whole concept. An underflowed
  // bus runtime is a tiny positive value that rounded to zero — potentially the
  // shortest — so its uncertainty must not be dropped; an overflowed (huge)
  // runtime is never the shortest and can be ignored.
  const underflowBuses = supplied.filter((b) => b.runtimeUnderflow);
  const runtimeBuses = supplied.filter((b) => b.runtimeHours !== null);
  const limitingBus =
    runtimeBuses.length === 0
      ? null
      : runtimeBuses.reduce((shortest, b) =>
          (b.runtimeHours ?? Infinity) < (shortest.runtimeHours ?? Infinity)
            ? b
            : shortest,
        );
  const runtimeHours =
    underflowBuses.length > 0 ? null : (limitingBus?.runtimeHours ?? null);
  const outOfRangeBusCount = supplied.filter(
    (bus) => bus.runtimeOutOfRange,
  ).length;
  const runtimeBound: BudgetReport["power"]["runtimeBound"] =
    underflowBuses.length > 0
      ? "out-of-range"
      : limitingBus === null
        ? outOfRangeBusCount > 0
          ? "out-of-range"
          : "none"
        : unknownSourceCount > 0
          ? "indeterminate"
          : unknownLoadCount > 0
            ? "at-most"
            : "exact";

  // Data links: one row per data/wireless connection between components,
  // indexed per endpoint so boundaries never rescan the edge list.
  const links: DataLinkReport[] = [];
  const linksByItem = new Map<string, DataLinkReport[]>();
  for (const edge of project.connections) {
    if (
      !DATA_KINDS[edge.kind] ||
      !connectionJoinable(project, edge.source, edge.target)
    )
      continue;
    const a = byId.get(edge.source)!,
      b = byId.get(edge.target)!;
    const capA = a.hardware?.linkCapacityMbps;
    const capB = b.hardware?.linkCapacityMbps;
    const capacityMbps =
      capA !== undefined && capB !== undefined
        ? Math.min(capA, capB)
        : (capA ?? capB ?? null);
    const loadMbps =
      (a.hardware?.dataRateMbps ?? 0) + (b.hardware?.dataRateMbps ?? 0);
    const utilization =
      capacityMbps !== null && capacityMbps > 0
        ? loadMbps / capacityMbps
        : null;
    const utilizationOutOfRange =
      utilization !== null &&
      (!Number.isFinite(utilization * 100) ||
        (loadMbps > 0 && utilization === 0));
    const link: DataLinkReport = {
      connectionId: edge.id,
      kind: edge.kind as "data" | "wireless",
      endpointLabels: [displayName(a), displayName(b)],
      loadMbps,
      unknownRateEndpoints: [a, b]
        .filter((c) => c.hardware?.dataRateMbps === undefined)
        .map(displayName),
      capacityMbps,
      capacityDeclaredBy:
        capA !== undefined && capB !== undefined
          ? "both"
          : capA !== undefined || capB !== undefined
            ? "one"
            : "none",
      utilization: utilizationOutOfRange ? null : utilization,
      utilizationOutOfRange,
      oversubscribed: capacityMbps !== null && loadMbps > capacityMbps,
    };
    links.push(link);
    for (const end of [edge.source, edge.target]) {
      const list = linksByItem.get(end) ?? [];
      list.push(link);
      linksByItem.set(end, list);
    }
  }
  const dataLinkCountOf = (id: string) => linksByItem.get(id)?.length ?? 0;
  // Per-item ingress boundaries across the item's data links.
  const boundaries: DataBoundaryReport[] = components
    .filter((c) => dataLinkCountOf(c.id) > 0)
    .map((c) => {
      const neighbors = (dataAdj.get(c.id) ?? []).map((id) => byId.get(id)!);
      const itemLinks = linksByItem.get(c.id) ?? [];
      const unknownCap = itemLinks.filter(
        (l) => l.capacityMbps === null,
      ).length;
      const capacity =
        unknownCap === 0
          ? itemLinks.reduce((s, l) => s + (l.capacityMbps ?? 0), 0)
          : null;
      const ingressMbps = neighbors.reduce(
        (s, n) => s + (n.hardware?.dataRateMbps ?? 0),
        0,
      );
      return {
        itemId: c.id,
        label: displayName(c),
        ingressMbps,
        capacityMbps: capacity,
        linksWithUnknownCapacity: unknownCap,
        neighborsWithoutRate: neighbors.filter(
          (n) => n.hardware?.dataRateMbps === undefined,
        ).length,
        oversubscribed: capacity !== null && ingressMbps > capacity,
      };
    });
  const producers = components.filter(
    (c) => c.hardware?.dataRateMbps !== undefined,
  );
  const attributedRateMbps = producers
    .filter((c) => dataLinkCountOf(c.id) > 0)
    .reduce((s, c) => s + c.hardware!.dataRateMbps!, 0);
  const totalRateMbps = producers.reduce(
    (s, c) => s + c.hardware!.dataRateMbps!,
    0,
  );

  // Storage: demand and capacity pool only inside one data island.
  const islands: StorageIslandReport[] = [];
  const islandVisited = new Set<string>();
  for (const start of components) {
    if (islandVisited.has(start.id)) continue;
    const members: ComponentItem[] = [];
    const queue = [start.id];
    islandVisited.add(start.id);
    while (queue.length) {
      const id = queue.shift()!;
      members.push(byId.get(id)!);
      for (const next of dataAdj.get(id) ?? []) {
        if (!islandVisited.has(next)) {
          islandVisited.add(next);
          queue.push(next);
        }
      }
    }
    const targets = members
      .filter((c) => c.hardware?.storageGB !== undefined)
      .map((c) => ({
        itemId: c.id,
        label: displayName(c),
        storageGB: c.hardware!.storageGB!,
      }));
    const knownRates = members
      .filter((c) => c.hardware?.dataRateMbps !== undefined)
      .map((c) => ({
        itemId: c.id,
        label: displayName(c),
        dataRateMbps: c.hardware!.dataRateMbps!,
      }));
    // A storage device may also produce data: omitted output is never zero.
    const unknownRateProducers = members
      .filter(
        (c) =>
          c.hardware?.dataRateMbps === undefined &&
          (c.hardware?.storageGB !== undefined || dataLinkCountOf(c.id) > 0),
      )
      .map((c) => ({ itemId: c.id, label: displayName(c) }));
    const rateMbps = knownRates.reduce((s, p) => s + p.dataRateMbps, 0);
    const volumeGB = rateMbps * duration * MBPS_HOUR_TO_DECIMAL_GB;
    const volumeOutOfRange =
      rateMbps > 0 &&
      duration > 0 &&
      (volumeGB === 0 || !Number.isFinite(volumeGB));
    const capacityGB = targets.length
      ? targets.reduce((s, t) => s + t.storageGB, 0)
      : null;
    // Zero capacity cannot hold positive demand; a nonrepresentable volume
    // against other capacities stays conservative-unknown, never exact.
    const positiveDemand = rateMbps > 0 && duration > 0;
    const fits =
      capacityGB === null
        ? null
        : capacityGB === 0 && positiveDemand
          ? false
          : volumeOutOfRange
            ? null
            : volumeGB > capacityGB
              ? false
              : unknownRateProducers.length > 0 && duration > 0
                ? null
                : true;
    islands.push({
      id: `storage-island-${islands.length + 1}`,
      memberIds: members.map((m) => m.id),
      memberLabels: members.map(displayName),
      targets,
      capacityGB,
      rateMbps,
      unknownRateProducers,
      volumeGB,
      volumeOutOfRange,
      fits,
    });
  }
  const storageIslands = islands.filter((i) => i.capacityGB !== null);
  const recordableRateMbps = storageIslands.reduce((s, i) => s + i.rateMbps, 0);
  const volumeGB = storageIslands.reduce((s, i) => s + i.volumeGB, 0);
  const volumeOutOfRange =
    volumeGB === 0 && storageIslands.some((i) => i.volumeOutOfRange);
  const totalStorageGB = storageIslands.reduce((s, i) => s + i.capacityGB!, 0);
  const missingRateProducers = storageIslands.reduce(
    (s, i) => s + i.unknownRateProducers.length,
    0,
  );
  // Global fit: any overflowing island fails the concept; an island that
  // could overflow at this duration makes the answer unknown, not safe.
  const globalFits = storageIslands.some((i) => i.fits === false)
    ? false
    : storageIslands.some((i) => i.fits === null)
      ? null
      : storageIslands.length
        ? true
        : null;
  // Known-rate producers with no storage on their island at all.
  const unreachable = islands
    .filter((i) => i.capacityGB === null)
    .flatMap((i) =>
      i.memberIds
        .map((id) => byId.get(id)!)
        .filter((c) => c.hardware?.dataRateMbps !== undefined)
        .map((c) => ({
          itemId: c.id,
          label: displayName(c),
          dataRateMbps: c.hardware!.dataRateMbps!,
        })),
    );

  const rows: BudgetItemRow[] = components.map((c) => {
    const hw = c.hardware;
    const source = usableWhOf(c);
    const unknownInputs: string[] = [];
    const bus = buses.find((b) => b.id === busIdOf.get(c.id));
    if (bus?.hasSource && hw?.powerW === undefined && c.asset !== "battery")
      unknownInputs.push(
        hw?.batteryWh !== undefined
          ? "power draw (carries a battery)"
          : "power draw",
      );
    if (c.asset === "battery" && hw?.batteryWh === undefined)
      unknownInputs.push("battery capacity");
    if (
      hw?.dataRateMbps === undefined &&
      (hw?.storageGB !== undefined || dataLinkCountOf(c.id) > 0)
    )
      unknownInputs.push("data rate");
    if (dataLinkCountOf(c.id) > 0 && hw?.linkCapacityMbps === undefined)
      unknownInputs.push("link capacity");
    return {
      itemId: c.id,
      label: displayName(c),
      hardwareName: assetDefinition(c.asset).name,
      powerW: hw?.powerW,
      batteryWh: hw?.batteryWh,
      usablePercent: hw?.usableBatteryPercent,
      usableWh: source?.usableWh,
      usableWhOutOfRange: source?.usableWhOutOfRange,
      assumedPercent: source?.assumedPercent ?? false,
      dataRateMbps: hw?.dataRateMbps,
      linkCapacityMbps: hw?.linkCapacityMbps,
      storageGB: hw?.storageGB,
      powerBusId: busIdOf.get(c.id),
      dataLinkCount: dataLinkCountOf(c.id),
      sourceNote: hw?.source,
      unknownInputs,
    };
  });
  for (const bus of supplied)
    for (const m of bus.unknownLoads)
      if (m.carriesBattery)
        powerUnknowns.push({
          itemId: m.itemId,
          label: m.label,
          input: "power draw",
          detail: "carries a battery but declares no draw of its own",
        });

  const assumptions: string[] = [
    "All figures come from user-entered component profiles; Vizio does not verify them against any product specification and does not certify protocol compliance or load adequacy.",
    "Power treats each power-connected island as one ideal bus: no conversion, distribution, or derating losses, and battery packs are ideal sources whose own losses are ignored.",
    "Independent power islands never share energy — system runtime is the shortest bus runtime, and loads with no power path to a source are outside it.",
  ];
  if (durationAssumed)
    assumptions.push(
      `Mission duration assumed at ${fmtNumber(DEFAULT_BUDGET_DURATION_HOURS)} h because the project has no saved duration.`,
    );
  if (supplied.some((b) => b.sources.some((s) => s.assumedPercent)))
    assumptions.push(
      `Usable battery share defaults to ${DEFAULT_USABLE_BATTERY_PERCENT} % of declared Wh where a source omits it.`,
    );
  assumptions.push(
    "Each item's declared data rate is attributed to every data or wireless link it joins; per-link capacity is the slower endpoint declaration when both are given, and a single-sided declaration is an upper bound, not a verified link.",
    `Recording volume uses decimal units: rate [Mbps] × duration [h] × ${fmtNumber(MBPS_HOUR_TO_DECIMAL_GB, 4)} = GB (1 GB = 10⁹ bytes), pooling freely across storage on the same data island (ideal balanced allocation) and never across islands.`,
  );
  if (missingRateProducers > 0)
    assumptions.push(
      "Any linked or storage-capable item with no declared data rate may produce additional data. Known volume is a lower bound; enter an explicit 0 Mbps for a known recording sink.",
    );
  if (
    outOfRangeBusCount > 0 ||
    links.some((link) => link.utilizationOutOfRange)
  )
    assumptions.push(
      "Some derived ratios are outside the supported numeric range. Those results are marked explicitly, not returned as exact estimates or zero.",
    );

  return {
    durationHours: duration,
    durationAssumed,
    power: {
      totalKnownDrawW,
      suppliedDrawW,
      totalUsableWh,
      totalUsableWhOutOfRange,
      unconnectedDrawW,
      assumedPercentSources: supplied.reduce(
        (s, b) => s + b.sources.filter((x) => x.assumedPercent).length,
        0,
      ),
      buses,
      unconnectedLoads,
      unconnectedSources,
      runtimeHours,
      runtimeBound,
      ...(runtimeHours !== null && limitingBus
        ? {
            limitingBusId: limitingBus.id,
            limitingBusLabel: limitingBus.selfPowered
              ? limitingBus.memberLabels[0]
              : limitingBus.id.replace("power-bus-", "Bus "),
          }
        : {}),
      unknownLoadCount,
      unknownSourceCount,
      suppliedSourceCount,
      outOfRangeBusCount,
      zeroDrawOnly,
      unknownOnlySourceBuses,
      unknowns: powerUnknowns,
    },
    data: {
      totalRateMbps,
      attributedRateMbps,
      knownCapacityMbps: links.reduce((s, l) => s + (l.capacityMbps ?? 0), 0),
      linksWithUnknownCapacity: links.filter((l) => l.capacityMbps === null)
        .length,
      links,
      oversubscribedLinks: links.filter((l) => l.oversubscribed),
      boundaries,
      oversubscribedBoundaries: boundaries.filter((b) => b.oversubscribed),
      unattributed: producers
        .filter((c) => dataLinkCountOf(c.id) === 0)
        .map((c) => ({
          itemId: c.id,
          label: displayName(c),
          dataRateMbps: c.hardware!.dataRateMbps!,
        })),
    },
    storage: {
      islands,
      recordableRateMbps,
      volumeGB,
      volumeOutOfRange,
      totalStorageGB,
      missingRateProducers,
      fits: globalFits,
      unreachable,
    },
    rows,
    assumptions,
  };
}

/** One-line runtime summary with its honesty qualifier; shared by UI + export. */
export function runtimeLabel(report: BudgetReport): string {
  const { power } = report;
  if (power.runtimeHours === null) {
    if (power.outOfRangeBusCount > 0)
      return "Power calculation outside numeric range; runtime not reported.";
    if (power.suppliedSourceCount === 0)
      return power.unknownOnlySourceBuses > 0
        ? "Connected batteries declare no capacity — runtime unknown."
        : "No battery capacity declared on a powered bus.";
    if (power.zeroDrawOnly)
      return "No known draw on any powered bus — runtime unbounded.";
    return "Not computable — no powered bus has both known capacity and known draw.";
  }
  const hours = `${fmtNumber(power.runtimeHours)} h`;
  const via = power.limitingBusLabel ? ` on ${power.limitingBusLabel}` : "";
  if (power.runtimeBound === "indeterminate")
    return `${hours}${via} from declared values only — runtime is indeterminate (unknown battery capacities: ${power.unknownSourceCount}; unknown power draws: ${power.unknownLoadCount}).`;
  if (power.runtimeBound === "at-most") {
    const unknown = power.unknownLoadCount + power.unknownSourceCount;
    return `≤ ${hours}${via} — upper bound; ${unknown} unknown input${
      unknown === 1 ? "" : "s"
    } on powered buses`;
  }
  if (power.unconnectedDrawW > 0)
    return `${hours}${via}; theoretical, ideal bus; excludes ${fmtNumber(
      power.unconnectedDrawW,
    )} W of loads with no power path to a source`;
  return `${hours}${via} (theoretical, ideal bus)`;
}
