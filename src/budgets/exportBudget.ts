import { downloadBlob, safeFilename } from "../export/export";
import { csvCell, markdownText } from "../export/text";
import type { Project } from "../model/types";
import {
  calculateBudgets,
  fmtNumber,
  runtimeLabel,
  type BudgetReport,
  type StorageIslandReport,
} from "./budgets";

/** Markdown table cell: escape markup, flatten line breaks. */
const cell = (text: string) => markdownText(text).replace(/\r?\n/g, " ");
const value = (n: number | undefined) => (n === undefined ? "—" : fmtNumber(n));
const busName = (id: string) => id.replace("power-bus-", "Bus ");
const islandVerdict = (island: StorageIslandReport) =>
  island.capacityGB === null
    ? "no storage on island"
    : island.fits === false
      ? "exceeds capacity"
      : island.volumeOutOfRange
        ? "outside numeric range — unknown"
        : island.fits === null
          ? "could overflow — producer rate unknown"
          : "fits";

/**
 * Full budget report as Markdown: totals, topology attribution, per-item
 * table, unknowns and every assumption the numbers rest on. Deterministic —
 * no timestamps — so exports diff cleanly and test exactly. All
 * user-controlled text is escaped through the shared report helpers.
 */
export function budgetMarkdown(
  project: Project,
  durationHours?: number,
): string {
  const report = calculateBudgets(project, durationHours);
  const partialDraw =
    report.power.unknownLoadCount > 0
      ? ` — partial: ${report.power.unknownLoadCount} connected item${
          report.power.unknownLoadCount === 1 ? "" : "s"
        } declare${report.power.unknownLoadCount === 1 ? "s" : ""} no draw`
      : "";
  const assumedSources =
    report.power.assumedPercentSources > 0
      ? ` (${report.power.assumedPercentSources} source${
          report.power.assumedPercentSources === 1 ? "" : "s"
        } assumed 100 % usable)`
      : "";
  const unconnectedLoads = report.power.unconnectedLoads;
  const out: string[] = [
    `# System budgets — ${markdownText(project.name)}`,
    "",
    "Advisory estimate calculated from user-entered hardware profiles. Vizio does not certify designs, protocol compliance, or load adequacy.",
    "",
    "## Mission duration",
    "",
    `${fmtNumber(report.durationHours)} h${
      report.durationAssumed
        ? " (assumed — no duration saved in this project)"
        : " (saved with this project)"
    }`,
    "",
    "## Power",
    "",
    `- Known draw: ${fmtNumber(report.power.totalKnownDrawW)} W${partialDraw}`,
    `- Usable capacity across powered buses: ${
      report.power.totalUsableWhOutOfRange
        ? "Outside numeric range"
        : `${fmtNumber(report.power.totalUsableWh)} Wh`
    }${assumedSources}`,
    `- Supported runtime: ${cell(runtimeLabel(report))}`,
  ];
  if (report.power.unconnectedDrawW > 0 || unconnectedLoads.length) {
    const loadWord = unconnectedLoads.length === 1 ? "load" : "loads";
    out.push(
      `- Not fed by any source: ${fmtNumber(
        report.power.unconnectedDrawW,
      )} W across ${unconnectedLoads.length} ${loadWord} with no power path to a battery`,
    );
  }
  if (report.power.unconnectedSources.length) {
    const unused = report.power.unconnectedSources
      .map((s) =>
        s.usableWhOutOfRange
          ? `${cell(s.label)} (usable outside numeric range)`
          : `${cell(s.label)} (${fmtNumber(s.usableWh)} Wh usable)`,
      )
      .join(", ");
    out.push(`- Unused sources: ${unused} — connected to no load`);
  }
  if (report.power.buses.length) {
    out.push(
      "",
      "### Power buses (ideal, lossless, independent)",
      "",
      "| Bus | Members | Sources | Usable Wh | Known draw | Runtime |",
      "| --- | --- | --- | --- | --- | --- |",
    );
    for (const bus of report.power.buses) {
      const sources = [
        ...bus.sources.map(
          (s) => `${cell(s.label)} ${fmtNumber(s.batteryWh)} Wh`,
        ),
        ...bus.unknownSources.map((s) => `${cell(s.label)} (capacity unknown)`),
      ].join(", ");
      const runtime = bus.runtimeOutOfRange
        ? "Outside numeric range"
        : bus.runtimeHours !== null
          ? `${fmtNumber(bus.runtimeHours)} h`
          : "—";
      const selfPowered = bus.selfPowered ? " (self-powered)" : "";
      out.push(
        `| ${cell(busName(bus.id) + selfPowered)} | ${cell(
          bus.memberLabels.join(", "),
        )} | ${sources} | ${
          bus.usableWhOutOfRange
            ? "Outside numeric range"
            : fmtNumber(bus.usableWh)
        } | ${fmtNumber(bus.drawW)} W | ${runtime} |`,
      );
    }
  }
  if (unconnectedLoads.length) {
    out.push("", "### Loads with no power path to a source", "");
    for (const load of unconnectedLoads)
      out.push(`- ${cell(load.label)} — ${fmtNumber(load.powerW)} W`);
  }
  const unknownCapacityLinks = report.data.linksWithUnknownCapacity;
  out.push(
    "",
    "## Data",
    "",
    `- Declared rates: ${fmtNumber(report.data.totalRateMbps)} Mbps total; ${fmtNumber(
      report.data.attributedRateMbps,
    )} Mbps on data links`,
    `- Known link capacity: ${fmtNumber(report.data.knownCapacityMbps)} Mbps${
      unknownCapacityLinks
        ? `; ${unknownCapacityLinks} link${
            unknownCapacityLinks === 1 ? "" : "s"
          } declare${unknownCapacityLinks === 1 ? "s" : ""} no capacity`
        : ""
    }`,
  );
  if (report.data.links.length) {
    out.push(
      "",
      "| Link | Load | Capacity | Utilization |",
      "| --- | --- | --- | --- |",
    );
    for (const link of report.data.links) {
      const unknownRates = link.unknownRateEndpoints.length
        ? ` · rate unknown: ${cell(link.unknownRateEndpoints.join(", "))}`
        : "";
      const capacity =
        link.capacityMbps === null
          ? "unknown"
          : link.capacityDeclaredBy === "one"
            ? `${fmtNumber(link.capacityMbps)} Mbps (one end — upper bound)`
            : `${fmtNumber(link.capacityMbps)} Mbps`;
      const utilization = link.utilizationOutOfRange
        ? "Outside numeric range"
        : link.utilization === null
          ? "—"
          : `${fmtNumber(link.utilization * 100)} %`;
      const flag = link.oversubscribed ? " ⚠ oversubscribed" : "";
      out.push(
        `| ${cell(link.endpointLabels.join(" ↔ ") + flag)}${unknownRates} | ${fmtNumber(
          link.loadMbps,
        )} Mbps | ${capacity} | ${utilization} |`,
      );
    }
  }
  if (report.data.oversubscribedBoundaries.length) {
    out.push("", "### Oversubscribed item boundaries", "");
    for (const boundary of report.data.oversubscribedBoundaries)
      out.push(
        `- ${cell(boundary.label)}: ${fmtNumber(boundary.ingressMbps)} Mbps in vs ${fmtNumber(
          boundary.capacityMbps!,
        )} Mbps declared`,
      );
  }
  if (report.data.unattributed.length) {
    out.push("", "### Rates not on any data link", "");
    for (const producer of report.data.unattributed)
      out.push(
        `- ${cell(producer.label)} — ${fmtNumber(producer.dataRateMbps)} Mbps`,
      );
  }
  out.push("", "## Storage", "");
  if (!report.storage.islands.some((i) => i.capacityGB !== null)) {
    out.push(
      "- No storage capacity declared — recording volume cannot be checked against storage.",
    );
  } else {
    const lowerBound = report.storage.missingRateProducers > 0 ? "≥ " : "";
    const partialRates =
      report.storage.missingRateProducers > 0
        ? ` (lower bound; ${report.storage.missingRateProducers} producer${
            report.storage.missingRateProducers === 1 ? "" : "s"
          } without rates)`
        : "";
    out.push(
      `- Recordable rate: ${fmtNumber(
        report.storage.recordableRateMbps,
      )} Mbps reaches storage on its own island`,
      `- Recording volume: ${
        report.storage.volumeOutOfRange
          ? "outside numeric range"
          : `${lowerBound}${fmtNumber(report.storage.volumeGB, 3)} GB`
      } over ${fmtNumber(report.durationHours)} h${partialRates} vs ${fmtNumber(
        report.storage.totalStorageGB,
      )} GB declared — ${
        report.storage.fits === false
          ? "exceeds capacity"
          : report.storage.volumeOutOfRange
            ? "outside numeric range — unknown"
            : report.storage.fits === null
              ? "could exceed (producer rates unknown)"
              : "fits"
      }`,
      "",
      "Storage never pools across independent data islands:",
      "",
      "| Island | Members | Rate | Volume | Capacity | Verdict |",
      "| --- | --- | --- | --- | --- | --- |",
    );
    for (const island of report.storage.islands.filter(
      (i) => i.capacityGB !== null,
    )) {
      const unknownRates = island.unknownRateProducers.length
        ? ` (+${island.unknownRateProducers.length} without rates)`
        : "";
      out.push(
        `| ${cell(
          island.id.replace("storage-island-", "Island "),
        )} | ${cell(island.memberLabels.join(", "))} | ${fmtNumber(
          island.rateMbps,
        )} Mbps${unknownRates} | ${
          island.volumeOutOfRange
            ? "outside numeric range"
            : `${fmtNumber(island.volumeGB, 3)} GB`
        } | ${fmtNumber(island.capacityGB!)} GB | ${islandVerdict(island)} |`,
      );
    }
  }
  if (report.storage.unreachable.length) {
    out.push("", "### Producers with no path to storage", "");
    for (const producer of report.storage.unreachable)
      out.push(
        `- ${cell(producer.label)} — ${fmtNumber(producer.dataRateMbps)} Mbps`,
      );
  }
  out.push(
    "",
    "## Per-item hardware",
    "",
    "| Item | Power W | Battery Wh | Usable % | Usable Wh | Data Mbps | Link cap Mbps | Storage GB | Power bus | Data links | Unknown | Source |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  );
  for (const row of report.rows) {
    const usablePercent =
      row.usablePercent !== undefined
        ? fmtNumber(row.usablePercent)
        : row.batteryWh === undefined
          ? "—"
          : "100 (assumed)";
    const bus = row.powerBusId ? busName(row.powerBusId) : "—";
    const unknown = row.unknownInputs.length
      ? row.unknownInputs.join("; ")
      : "—";
    out.push(
      `| ${cell(row.label)} | ${value(row.powerW)} | ${value(
        row.batteryWh,
      )} | ${usablePercent} | ${
        row.usableWhOutOfRange ? "Outside numeric range" : value(row.usableWh)
      } | ${value(
        row.dataRateMbps,
      )} | ${value(row.linkCapacityMbps)} | ${value(row.storageGB)} | ${bus} | ${
        row.dataLinkCount
      } | ${cell(unknown)} | ${cell(row.sourceNote ?? "—")} |`,
    );
  }
  out.push("", "## Assumptions", "");
  for (const assumption of report.assumptions) out.push(`- ${assumption}`);
  if (report.power.unknowns.length) {
    out.push("", "## Unknown inputs", "");
    for (const unknown of report.power.unknowns)
      out.push(
        `- ${cell(unknown.label)}: ${unknown.input} — ${cell(unknown.detail)}`,
      );
  }
  return `${out.join("\n")}\n`;
}

/**
 * Rectangular CSV: the header is first; record type distinguishes hardware
 * rows from report context. Metadata uses the same quoted, formula-safe
 * fields as user-entered hardware. No spreadsheet comment syntax is assumed.
 */
export function budgetCsv(project: Project, durationHours?: number): string {
  const report = calculateBudgets(project, durationHours);
  const rows: string[][] = [
    [
      "Record type",
      "Item",
      "Hardware",
      "Power W",
      "Battery Wh",
      "Usable %",
      "Usable Wh",
      "Data rate Mbps",
      "Link capacity Mbps",
      "Storage GB",
      "Power bus",
      "Data links",
      "Unknown inputs",
      "Source",
    ],
  ];
  for (const row of report.rows) {
    const usablePercent =
      row.usablePercent !== undefined
        ? String(row.usablePercent)
        : row.batteryWh === undefined
          ? ""
          : "100 (assumed)";
    rows.push([
      "hardware",
      row.label,
      row.hardwareName,
      row.powerW === undefined ? "" : String(row.powerW),
      row.batteryWh === undefined ? "" : String(row.batteryWh),
      usablePercent,
      row.usableWh === undefined
        ? ""
        : row.usableWhOutOfRange
          ? "Outside numeric range"
          : String(row.usableWh),
      row.dataRateMbps === undefined ? "" : String(row.dataRateMbps),
      row.linkCapacityMbps === undefined ? "" : String(row.linkCapacityMbps),
      row.storageGB === undefined ? "" : String(row.storageGB),
      row.powerBusId ?? "",
      String(row.dataLinkCount),
      row.unknownInputs.join("; "),
      row.sourceNote ?? "",
    ]);
  }
  const metadata = [
    `# Vizio system budgets — ${project.name}`,
    "# Advisory estimate from user-entered profiles; not a certification of protocol compliance or load adequacy.",
    `# Mission duration: ${fmtNumber(report.durationHours)} h${
      report.durationAssumed ? " (assumed default)" : " (saved)"
    }`,
    `# Supported runtime: ${runtimeLabel(report)}`,
    ...report.assumptions.map((assumption) => `# Assumption: ${assumption}`),
    ...report.power.unknowns.map(
      (unknown) =>
        `# Unknown — ${unknown.label}: ${unknown.input} (${unknown.detail})`,
    ),
    ...report.storage.islands
      .filter((island) => island.capacityGB !== null)
      .map(
        (island) =>
          `Recording island — ${island.memberLabels.join(", ")}: known ${fmtNumber(island.rateMbps)} Mbps, ${
            island.volumeOutOfRange
              ? "outside numeric range"
              : `${fmtNumber(island.volumeGB, 3)} GB`
          } vs ${fmtNumber(island.capacityGB!)} GB; ${islandVerdict(island)}`,
      ),
    ...report.storage.unreachable.map(
      (producer) =>
        `No recording path — ${producer.label}: ${fmtNumber(producer.dataRateMbps)} Mbps`,
    ),
  ];
  const metadataRows = metadata.map((text) => [
    "metadata",
    "Report context",
    ...Array<string>(rows[0].length - 3).fill(""),
    text,
  ]);
  return `${[rows[0], ...metadataRows, ...rows.slice(1)]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n")}\r\n`;
}

export function downloadBudgetMarkdown(project: Project) {
  downloadBlob(
    new Blob([budgetMarkdown(project)], {
      type: "text/markdown;charset=utf-8",
    }),
    `${safeFilename(project.name)}-budgets.md`,
  );
}

export function downloadBudgetCsv(project: Project) {
  downloadBlob(
    new Blob([budgetCsv(project)], { type: "text/csv;charset=utf-8" }),
    `${safeFilename(project.name)}-budgets.csv`,
  );
}

export type { BudgetReport };
