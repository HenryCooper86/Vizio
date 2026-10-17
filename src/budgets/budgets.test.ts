import { describe, expect, it } from "vitest";
import { createProject, makeComponent } from "../model/projects";
import type {
  ComponentAsset,
  ComponentItem,
  Connection,
  Project,
} from "../model/types";
import type { ConnectionKind } from "../assets/interactions";
import type { HardwareProfile } from "../model/prototyping";
import {
  budgetCsv,
  budgetMarkdown,
  calculateBudgets,
  fmtNumber,
  runtimeLabel,
} from "./index";
import { reviewSections } from "../export/review";
import { parseProject } from "../model/schema";

function comp(
  id: string,
  asset: ComponentAsset,
  label: string,
  hardware?: HardwareProfile,
): ComponentItem {
  return {
    ...makeComponent(asset, { x: 0, y: 0 }),
    id,
    label,
    ...(hardware ? { hardware } : {}),
  };
}
function project(...components: ComponentItem[]): Project {
  return { ...createProject("Budget test"), items: components };
}
function edge(
  p: Project,
  source: string,
  target: string,
  kind: ConnectionKind,
) {
  const connection: Connection = {
    id: `e${p.connections.length + 1}`,
    source,
    target,
    kind,
    label: "",
    arrow: true,
    color: "#8499AB",
  };
  p.connections.push(connection);
}

/** Decode actual CSV records, including quoted commas, quotes and newlines. */
function csvRecords(text: string): string[][] {
  const records: string[][] = [];
  let row: string[] = [],
    value = "",
    quoted = false;
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (character === '"') {
      if (quoted && text[index + 1] === '"') {
        value += '"';
        index++;
      } else quoted = !quoted;
    } else if (!quoted && character === ",") {
      row.push(value);
      value = "";
    } else if (!quoted && character === "\n") {
      row.push(value.endsWith("\r") ? value.slice(0, -1) : value);
      records.push(row);
      row = [];
      value = "";
    } else {
      value += character;
    }
  }
  if (value || row.length) records.push([...row, value]);
  return records;
}

describe("calculateBudgets with no data", () => {
  it("reports an empty project without inventing totals", () => {
    const report = calculateBudgets(project());
    expect(report.durationAssumed).toBe(true);
    expect(report.rows).toEqual([]);
    expect(report.power.buses).toEqual([]);
    expect(report.power.totalKnownDrawW).toBe(0);
    expect(report.power.runtimeHours).toBeNull();
  });

  it("keeps a component without a profile fully unknown", () => {
    const report = calculateBudgets(project(comp("cam", "camera", "Cam")));
    const row = report.rows[0];
    expect(row.powerW).toBeUndefined();
    expect(row.batteryWh).toBeUndefined();
    expect(row.dataRateMbps).toBeUndefined();
    expect(row.unknownInputs).toEqual([]);
    expect(report.power.totalKnownDrawW).toBe(0);
    expect(report.storage.volumeGB).toBe(0);
  });

  it("treats a declared zero as known, never as unknown", () => {
    const p = project(
      comp("bat", "battery", "Flat pack", {
        batteryWh: 0,
        dataRateMbps: 0,
        linkCapacityMbps: 0,
        storageGB: 0,
      }),
      comp("cam", "camera", "Cam", { powerW: 5, dataRateMbps: 2 }),
    );
    edge(p, "bat", "cam", "power");
    edge(p, "bat", "cam", "data");
    const report = calculateBudgets(p);
    expect(report.power.runtimeHours).toBe(0);
    expect(report.power.runtimeBound).toBe("exact");
    expect(report.power.unknownSourceCount).toBe(0);
    const bat = report.rows.find((r) => r.itemId === "bat")!;
    expect(bat.unknownInputs).toEqual([]);
    expect(report.data.links[0].capacityMbps).toBe(0);
    expect(report.data.links[0].oversubscribed).toBe(true);
    expect(report.data.links[0].utilization).toBeNull();
  });
});

describe("power runtime", () => {
  it("computes theoretical runtime from Wh, usable percent, and draw", () => {
    const p = project(
      comp("bat", "battery", "Pack", {
        batteryWh: 90,
        usableBatteryPercent: 90,
      }),
      comp("cam", "camera", "Cam", { powerW: 27 }),
    );
    edge(p, "bat", "cam", "power");
    const report = calculateBudgets(p);
    expect(report.power.totalUsableWh).toBeCloseTo(81);
    expect(report.power.suppliedDrawW).toBe(27);
    expect(report.power.runtimeHours).toBeCloseTo(3);
    expect(report.power.runtimeBound).toBe("exact");
  });

  it("assumes 100 % usable capacity when the percent is missing and says so", () => {
    const p = project(
      comp("bat", "battery", "Pack", { batteryWh: 27 }),
      comp("cam", "camera", "Cam", { powerW: 27 }),
    );
    edge(p, "bat", "cam", "power");
    const report = calculateBudgets(p);
    expect(report.power.totalUsableWh).toBe(27);
    expect(report.power.runtimeHours).toBeCloseTo(1);
    expect(report.power.assumedPercentSources).toBe(1);
    expect(report.assumptions).toContain(
      "Usable battery share defaults to 100 % of declared Wh where a source omits it.",
    );
  });

  it("turns zero usable energy against positive draw into a real 0 h runtime", () => {
    const p = project(
      comp("bat", "battery", "Flat pack", { batteryWh: 0 }),
      comp("cam", "camera", "Cam", { powerW: 5 }),
    );
    edge(p, "bat", "cam", "power");
    const report = calculateBudgets(p);
    expect(report.power.runtimeHours).toBe(0);
    expect(report.power.runtimeBound).toBe("exact");
  });

  it("calls runtime unbounded when nothing draws", () => {
    const p = project(
      comp("bat", "battery", "Pack", { batteryWh: 100 }),
      comp("cam", "camera", "Cam", { powerW: 0 }),
    );
    edge(p, "bat", "cam", "power");
    const report = calculateBudgets(p);
    expect(report.power.runtimeHours).toBeNull();
    expect(report.power.zeroDrawOnly).toBe(true);
  });

  it("pools a power island transitively through intermediate components", () => {
    const p = project(
      comp("bat", "battery", "Pack", { batteryWh: 100 }),
      comp("ecu", "ecu", "ECU"),
      comp("cam", "camera", "Cam", { powerW: 20 }),
    );
    edge(p, "bat", "ecu", "power");
    edge(p, "ecu", "cam", "power");
    const report = calculateBudgets(p);
    expect(report.power.buses).toHaveLength(1);
    expect(report.power.buses[0].memberIds).toEqual(["bat", "ecu", "cam"]);
    expect(report.power.suppliedDrawW).toBe(20);
    expect(report.power.runtimeHours).toBeCloseTo(5);
  });

  it("flags unconnected loads separately and never pools them into runtime", () => {
    const p = project(
      comp("bat", "battery", "Pack", { batteryWh: 50 }),
      comp("cam", "camera", "Wired cam", { powerW: 10 }),
      comp("radar", "radar", "Loose radar", { powerW: 40 }),
    );
    edge(p, "bat", "cam", "power");
    const report = calculateBudgets(p);
    expect(report.power.unconnectedLoads.map((l) => l.label)).toEqual([
      "Loose radar",
    ]);
    expect(report.power.unconnectedDrawW).toBe(40);
    expect(report.power.suppliedDrawW).toBe(10);
    expect(report.power.runtimeHours).toBeCloseTo(5);
    expect(report.power.totalKnownDrawW).toBe(50);
  });

  it("reports an isolated battery as an unused source", () => {
    const p = project(comp("bat", "battery", "Spare pack", { batteryWh: 60 }));
    const report = calculateBudgets(p);
    expect(report.power.unconnectedSources).toHaveLength(1);
    expect(report.power.totalUsableWh).toBe(0);
    expect(report.power.buses).toEqual([]);
  });

  it("bounds runtime when connected inputs are missing", () => {
    const partialDraw = project(
      comp("bat", "battery", "Pack", { batteryWh: 20 }),
      comp("cam", "camera", "Cam", { powerW: 10 }),
      comp("radar", "radar", "Radar"),
    );
    edge(partialDraw, "bat", "cam", "power");
    edge(partialDraw, "bat", "radar", "power");
    const drawUnknown = calculateBudgets(partialDraw);
    expect(drawUnknown.power.unknownLoadCount).toBe(1);
    expect(drawUnknown.power.runtimeBound).toBe("at-most");
    expect(runtimeLabel(drawUnknown)).toContain("≤ 2 h");

    const partialSupply = project(
      comp("bat0", "battery", "Known pack", { batteryWh: 20 }),
      comp("bat1", "battery", "Mystery pack"),
      comp("cam", "camera", "Cam", { powerW: 10 }),
    );
    edge(partialSupply, "bat0", "cam", "power");
    edge(partialSupply, "bat1", "cam", "power");
    const supplyUnknown = calculateBudgets(partialSupply);
    expect(supplyUnknown.power.unknownSourceCount).toBe(1);
    expect(supplyUnknown.power.runtimeBound).toBe("indeterminate");
    const completion: Project = {
      ...partialSupply,
      items: partialSupply.items.map((item) =>
        item.id === "bat1" && item.kind === "component"
          ? { ...item, hardware: { batteryWh: 100 } }
          : item,
      ),
    };
    expect(calculateBudgets(completion).power.runtimeHours).toBeGreaterThan(
      supplyUnknown.power.runtimeHours!,
    );
    expect(runtimeLabel(supplyUnknown)).not.toMatch(/^[≤≥]/);

    const both = project(
      comp("bat", "battery", "Mystery pack"),
      comp("cam", "camera", "Cam", { powerW: 10 }),
      comp("radar", "radar", "Radar"),
    );
    edge(both, "bat", "cam", "power");
    edge(both, "cam", "radar", "power");
    const indeterminate = calculateBudgets(both);
    expect(indeterminate.power.runtimeBound).toBe("none");
    expect(indeterminate.power.runtimeHours).toBeNull();
    expect(indeterminate.power.unknownSourceCount).toBe(1);
    expect(indeterminate.power.unknownLoadCount).toBe(1);
  });
});

describe("independent power islands", () => {
  it("limits system runtime to the shortest bus, never pooling energy", () => {
    const p = project(
      comp("bat1", "battery", "Small pack", { batteryWh: 10 }),
      comp("cam1", "camera", "Hungry cam", { powerW: 10 }),
      comp("bat2", "battery", "Big pack", { batteryWh: 100 }),
      comp("cam2", "camera", "Sip cam", { powerW: 1 }),
    );
    edge(p, "bat1", "cam1", "power");
    edge(p, "bat2", "cam2", "power");
    const report = calculateBudgets(p);
    expect(report.power.buses.map((b) => b.runtimeHours)).toEqual([1, 100]);
    expect(report.power.runtimeHours).toBe(1);
    expect(report.power.runtimeBound).toBe("exact");
    expect(report.power.totalUsableWh).toBe(110);
    expect(report.power.suppliedDrawW).toBe(11);
  });

  it("counts a battery-carrying component without a draw as unknown demand", () => {
    const p = project(
      comp("bat", "battery", "Pack", { batteryWh: 100 }),
      comp("board", "ecu", "Self-powered board", { batteryWh: 50 }),
      comp("cam", "camera", "Cam", { powerW: 10 }),
    );
    edge(p, "bat", "board", "power");
    edge(p, "board", "cam", "power");
    const report = calculateBudgets(p);
    expect(report.power.buses[0].unknownLoads.map((l) => l.label)).toEqual([
      "Self-powered board",
    ]);
    expect(report.power.runtimeBound).toBe("at-most");
    expect(
      report.rows.find((r) => r.itemId === "board")!.unknownInputs,
    ).toContain("power draw (carries a battery)");
  });
});

describe("data attribution", () => {
  it("loads each link with the endpoints' declared rates", () => {
    const p = project(
      comp("cam", "camera", "Cam", { dataRateMbps: 800 }),
      comp("ecu", "ecu", "ECU", { linkCapacityMbps: 1000 }),
    );
    edge(p, "cam", "ecu", "data");
    const report = calculateBudgets(p);
    expect(report.data.links).toHaveLength(1);
    expect(report.data.links[0].loadMbps).toBe(800);
    expect(report.data.links[0].capacityMbps).toBe(1000);
    expect(report.data.links[0].capacityDeclaredBy).toBe("one");
    expect(report.data.links[0].oversubscribed).toBe(false);
    expect(report.data.attributedRateMbps).toBe(800);
  });

  it("flags oversubscribed links and boundaries without dividing by zero", () => {
    const p = project(
      comp("cam", "camera", "Cam", { dataRateMbps: 1200 }),
      comp("ecu", "ecu", "ECU", { linkCapacityMbps: 0 }),
    );
    edge(p, "cam", "ecu", "data");
    const report = calculateBudgets(p);
    const link = report.data.links[0];
    expect(link.capacityMbps).toBe(0);
    expect(link.utilization).toBeNull();
    expect(link.oversubscribed).toBe(true);
    const boundary = report.data.boundaries.find((b) => b.itemId === "ecu")!;
    expect(boundary.ingressMbps).toBe(1200);
    expect(boundary.capacityMbps).toBe(0);
    expect(boundary.oversubscribed).toBe(true);
    expect(report.data.oversubscribedBoundaries).toHaveLength(1);
  });

  it("uses the slower endpoint when both declare capacity", () => {
    const p = project(
      comp("cam", "camera", "Cam", {
        dataRateMbps: 100,
        linkCapacityMbps: 2000,
      }),
      comp("ecu", "ecu", "ECU", { linkCapacityMbps: 500 }),
    );
    edge(p, "cam", "ecu", "data");
    const report = calculateBudgets(p);
    expect(report.data.links[0].capacityMbps).toBe(500);
    expect(report.data.links[0].capacityDeclaredBy).toBe("both");
    expect(report.data.links[0].utilization).toBeCloseTo(0.2);
  });

  it("counts wireless links as data and reports rates without any link", () => {
    const p = project(
      comp("cam", "camera", "Cam", { dataRateMbps: 25 }),
      comp("ivi", "ivi", " display"),
      comp("gnss", "gnss", "Lonely GNSS", { dataRateMbps: 4 }),
    );
    edge(p, "cam", "ivi", "wireless");
    const report = calculateBudgets(p);
    expect(report.data.links[0].kind).toBe("wireless");
    expect(report.data.totalRateMbps).toBe(29);
    expect(report.data.attributedRateMbps).toBe(25);
    expect(report.data.unattributed.map((u) => u.label)).toEqual([
      "Lonely GNSS",
    ]);
    expect(report.data.linksWithUnknownCapacity).toBe(1);
  });

  it("exposes unknown capacity and unknown power draw per item row", () => {
    const p = project(
      comp("bat", "battery", "Pack", { batteryWh: 10 }),
      comp("cam", "camera", "Cam"),
      comp("ecu", "ecu", "ECU"),
    );
    edge(p, "bat", "cam", "power");
    edge(p, "cam", "ecu", "data");
    const report = calculateBudgets(p);
    const cam = report.rows.find((r) => r.itemId === "cam")!;
    expect(cam.unknownInputs).toContain("power draw");
    expect(cam.unknownInputs).toContain("link capacity");
  });
});

describe("storage", () => {
  it("converts Mbps over the mission duration to decimal GB", () => {
    const p = project(
      comp("cam", "camera", "Cam", { dataRateMbps: 8 }),
      comp("ecu", "ecu", "ECU", { storageGB: 10, dataRateMbps: 0 }),
    );
    edge(p, "cam", "ecu", "data");
    const report = calculateBudgets(p);
    expect(report.storage.recordableRateMbps).toBe(8);
    expect(report.storage.volumeGB).toBeCloseTo(3.6);
    expect(report.storage.totalStorageGB).toBe(10);
    expect(report.storage.fits).toBe(true);
    expect(report.durationAssumed).toBe(true);
  });

  it("uses the saved project duration and honors an override", () => {
    const p = project(
      comp("cam", "camera", "Cam", { dataRateMbps: 8 }),
      comp("ecu", "ecu", "ECU", { storageGB: 10 }),
    );
    edge(p, "cam", "ecu", "data");
    p.budget = { durationHours: 2 };
    const saved = calculateBudgets(p);
    expect(saved.durationHours).toBe(2);
    expect(saved.durationAssumed).toBe(false);
    expect(saved.storage.volumeGB).toBeCloseTo(7.2);
    expect(calculateBudgets(p, 0.5).storage.volumeGB).toBeCloseTo(1.8);
  });

  it("reports overflow, zero retention, and producers with no path", () => {
    const p = project(
      comp("cam", "camera", "Cam", { dataRateMbps: 8 }),
      comp("ecu", "ecu", "ECU", { storageGB: 3 }),
      comp("radar", "radar", "Radar", { dataRateMbps: 6 }),
    );
    edge(p, "cam", "ecu", "data");
    const report = calculateBudgets(p);
    expect(report.storage.fits).toBe(false);
    expect(report.storage.unreachable.map((u) => u.label)).toEqual(["Radar"]);
    expect(report.storage.volumeGB).toBeCloseTo(3.6);

    const noStorage = project(
      comp("cam", "camera", "Cam", { dataRateMbps: 8 }),
    );
    const empty = calculateBudgets(noStorage);
    expect(empty.storage.islands.some((i) => i.capacityGB !== null)).toBe(
      false,
    );
    expect(empty.storage.fits).toBeNull();
    expect(empty.storage.unreachable).toHaveLength(1);

    const zeroRetention = project(
      comp("cam", "camera", "Cam", { dataRateMbps: 8 }),
      comp("ecu", "ecu", "ECU", { storageGB: 0 }),
    );
    edge(zeroRetention, "cam", "ecu", "data");
    expect(calculateBudgets(zeroRetention).storage.fits).toBe(false);
  });

  it("never lets a disconnected recorder rescue an overflowing island", () => {
    const p = project(
      comp("cam", "camera", "Cam", { dataRateMbps: 100 }),
      comp("rec", "ecu", "Tiny recorder", { storageGB: 1, dataRateMbps: 0 }),
      comp("far", "ecu", "Big recorder", { storageGB: 100, dataRateMbps: 0 }),
    );
    edge(p, "cam", "rec", "data");
    const report = calculateBudgets(p);
    expect(report.storage.islands).toHaveLength(2);
    expect(report.storage.islands[0].volumeGB).toBeCloseTo(45);
    expect(report.storage.islands[0].fits).toBe(false);
    expect(report.storage.islands[1].fits).toBe(true);
    expect(report.storage.totalStorageGB).toBe(101);
    expect(report.storage.fits).toBe(false);
  });

  it("calls storage unknown rather than fitting when producer rates are missing", () => {
    const p = project(
      comp("cam", "camera", "Cam"),
      comp("rec", "ecu", "Recorder", { storageGB: 1, dataRateMbps: 0 }),
    );
    edge(p, "cam", "rec", "data");
    const report = calculateBudgets(p);
    expect(report.storage.volumeGB).toBe(0);
    expect(report.storage.recordableRateMbps).toBe(0);
    expect(report.storage.missingRateProducers).toBe(1);
    expect(report.storage.islands[0].fits).toBeNull();
    expect(report.storage.fits).toBeNull();
  });

  it("reaches storage through intermediate hops", () => {
    const p = project(
      comp("cam", "camera", "Cam", { dataRateMbps: 8 }),
      comp("hub", "ecu", "Hub"),
      comp("ssd", "ecu", "SSD", { storageGB: 100, dataRateMbps: 0 }),
    );
    edge(p, "cam", "hub", "data");
    edge(p, "hub", "ssd", "data");
    const report = calculateBudgets(p);
    expect(report.storage.recordableRateMbps).toBe(8);
    expect(report.storage.unreachable).toEqual([]);
    // The rateless hub could inject traffic, so the island's fit stays unknown.
    expect(report.storage.missingRateProducers).toBe(1);
    expect(report.storage.fits).toBeNull();
  });
});

describe("export boundaries", () => {
  it("produces rectangular, formula-safe CSV even in report metadata and multiline labels", () => {
    const p = project(
      comp("bat", "battery", "=1+1", {
        batteryWh: 80,
        usableBatteryPercent: 60,
      }),
      comp("cam", "camera", 'Front "cam",\nroof', {
        powerW: 5,
        dataRateMbps: 8,
        source: "@SUM(A1:A3)",
      }),
      comp("rec", "ecu", "Recorder", { storageGB: 10, dataRateMbps: 0 }),
    );
    p.name = "Budget,=1+1\n=Unexpected row";
    edge(p, "bat", "cam", "power");
    edge(p, "cam", "rec", "data");
    const [columns, ...records] = csvRecords(budgetCsv(p));
    for (const row of records) {
      expect(row).toHaveLength(columns.length);
      for (const cell of row)
        expect(cell).not.toMatch(/^[\s\u0000-\u001f]*[=+\-@]/);
    }
    const hardware = records.filter((row) => row[0] === "hardware");
    const battery = hardware.find(
      (row) => row[columns.indexOf("Item")] === "'=1+1",
    );
    expect(battery?.[columns.indexOf("Usable Wh")]).toBe("48");
    expect(
      hardware.find(
        (row) => row[columns.indexOf("Item")] === 'Front "cam",\nroof',
      )?.[columns.indexOf("Source")],
    ).toBe("'@SUM(A1:A3)");
    expect(
      records
        .filter((row) => row[0] === "metadata")
        .flat()
        .some((cell) => cell.includes(p.name)),
    ).toBe(true);
  });

  it("escapes self-powered labels in calculated runtime Markdown, not only in item tables", () => {
    const p = project(
      comp("cam", "camera", "Self powered\n\n# Forged <b>HTML</b>", {
        batteryWh: 10,
        powerW: 1,
      }),
    );
    const markdown = budgetMarkdown(p);
    expect(markdown).not.toMatch(/^# Forged/m);
    expect(markdown).not.toContain("<b>");
    expect(markdown).toContain("&lt;b&gt;");
  });

  it("retains a missing recording path in engineering reports and clears it after wiring", () => {
    const p = project(
      comp("cam", "camera", "Isolated recording camera", { dataRateMbps: 8 }),
      comp("rec", "ecu", "Recorder", { storageGB: 10, dataRateMbps: 0 }),
    );
    const missingPathVisible = () =>
      reviewSections(p)
        .flatMap((section) => section.entries)
        .flatMap((entry) => entry.details)
        .some(
          ([, value]) =>
            value.includes("Isolated recording camera") &&
            value.includes("8 Mbps"),
        );
    expect(missingPathVisible()).toBe(true);
    edge(p, "cam", "rec", "data");
    expect(missingPathVisible()).toBe(false);
  });
});

it("does not assume a storage-capable component produces zero data", () => {
  const recorder = comp("rec", "ecu", "Recorder", { storageGB: 4 });
  const p = project(
    comp("cam", "camera", "Cam", { dataRateMbps: 8 }),
    recorder,
  );
  edge(p, "cam", "rec", "data");
  const partial = calculateBudgets(p);
  expect(partial.storage.volumeGB).toBeCloseTo(3.6);
  expect(partial.storage.fits).toBeNull();
  expect(partial.storage.missingRateProducers).toBe(1);
  recorder.hardware = { ...recorder.hardware, dataRateMbps: 0 };
  expect(calculateBudgets(p).storage.fits).toBe(true);
});

it("reports a known recording overflow even when additional producer rates are unknown", () => {
  const p = project(
    comp("cam", "camera", "Cam", { dataRateMbps: 8 }),
    comp("radar", "radar", "Unknown producer"),
    comp("rec", "ecu", "Recorder", { storageGB: 1, dataRateMbps: 0 }),
  );
  edge(p, "cam", "rec", "data");
  edge(p, "radar", "rec", "data");
  const report = calculateBudgets(p);
  expect(report.storage.missingRateProducers).toBe(1);
  expect(report.storage.volumeGB).toBeCloseTo(3.6);
  expect(report.storage.fits).toBe(false);
});

it("does not call zero known draw unbounded when another independent bus has unknown capacity", () => {
  const p = project(
    comp("known", "battery", "Known pack", { batteryWh: 100 }),
    comp("idle", "camera", "Idle", { powerW: 0 }),
    comp("unknown", "battery", "Unknown pack"),
    comp("load", "camera", "Load", { powerW: 10 }),
  );
  edge(p, "known", "idle", "power");
  edge(p, "unknown", "load", "power");
  const report = calculateBudgets(p);
  expect(report.power.runtimeHours).toBeNull();
  expect(report.power.zeroDrawOnly).toBe(false);
  expect(report.power.unknownOnlySourceBuses).toBe(1);
  expect(runtimeLabel(report)).not.toMatch(/unbounded/);
});

it("names every wired load with no source rather than reporting positive draw across zero loads", () => {
  const p = project(
    comp("a", "camera", "Load A", { powerW: 5 }),
    comp("b", "ecu", "Load B", { powerW: 10 }),
  );
  edge(p, "a", "b", "power");
  const report = calculateBudgets(p);
  expect(report.power.unconnectedDrawW).toBe(15);
  expect(report.power.unconnectedLoads.map((load) => load.itemId)).toEqual([
    "a",
    "b",
  ]);
});

it("marks schema-valid derived ratios outside the numeric range instead of returning exact infinities", () => {
  const p = project(
    comp("bat", "battery", "Pack", { batteryWh: 100 }),
    comp("cam", "camera", "Small declared draw", {
      powerW: 1e-308,
      dataRateMbps: 100,
      linkCapacityMbps: 1e-308,
    }),
    comp("ecu", "ecu", "ECU", { dataRateMbps: 0, linkCapacityMbps: 1e-308 }),
  );
  edge(p, "bat", "cam", "power");
  edge(p, "cam", "ecu", "data");
  const report = calculateBudgets(parseProject(p));
  expect(report.power.runtimeHours).toBeNull();
  expect(report.power.runtimeBound).toBe("out-of-range");
  expect(report.power.outOfRangeBusCount).toBe(1);
  expect(report.power.buses[0].runtimeOutOfRange).toBe(true);
  expect(report.data.links[0].utilization).toBeNull();
  expect(report.data.links[0].utilizationOutOfRange).toBe(true);
  expect(report.data.links[0].oversubscribed).toBe(true);
  expect(Number(fmtNumber(1e-308))).toBeGreaterThan(0);
});

describe("numeric boundary regressions", () => {
  it("keeps a finite runtime out-of-range when a shorter bus underflowed", () => {
    const p = project(
      comp("a", "battery", "Pack A", { batteryWh: 1, powerW: 1 }),
      comp("b", "battery", "Pack B", { batteryWh: 1e-320, powerW: 1e9 }),
    );
    const report = calculateBudgets(p);
    const a = report.power.buses.find((b) => b.memberIds.includes("a"))!;
    const b = report.power.buses.find((b) => b.memberIds.includes("b"))!;
    expect(a.runtimeHours).toBe(1);
    expect(b.runtimeOutOfRange).toBe(true);
    expect(b.runtimeUnderflow).toBe(true);
    expect(report.power.runtimeHours).toBeNull();
    expect(report.power.runtimeBound).toBe("out-of-range");
    expect(runtimeLabel(report)).toContain("numeric range");
  });

  it("bounds the system by a finite bus when a longer bus overflows", () => {
    const p = project(
      comp("a", "battery", "Pack A", { batteryWh: 1, powerW: 1 }),
      comp("b", "battery", "Pack B", { batteryWh: 100, powerW: 1e-308 }),
    );
    const report = calculateBudgets(p);
    expect(report.power.runtimeHours).toBe(1);
    expect(report.power.runtimeBound).toBe("exact");
    expect(report.power.outOfRangeBusCount).toBe(1);
  });

  it("marks a positive battery share that underflowed as outside range, not empty", () => {
    const p = project(
      comp("bat", "battery", "Tiny pack", {
        batteryWh: 1e-200,
        usableBatteryPercent: 1e-200,
      }),
      comp("cam", "camera", "Cam", { powerW: 1e-200 }),
    );
    edge(p, "bat", "cam", "power");
    const report = calculateBudgets(p);
    expect(report.power.totalUsableWhOutOfRange).toBe(true);
    expect(report.power.buses[0].usableWhOutOfRange).toBe(true);
    expect(report.power.buses[0].runtimeOutOfRange).toBe(true);
    expect(report.power.runtimeHours).toBeNull();
    expect(report.power.runtimeBound).toBe("out-of-range");
    expect(
      report.rows.find((r) => r.itemId === "bat")!.usableWhOutOfRange,
    ).toBe(true);
  });

  it("keeps genuine zero Wh and zero share as a real zero, never out-of-range", () => {
    const p = project(
      comp("bat", "battery", "Flat pack", { batteryWh: 0 }),
      comp("cam", "camera", "Cam", { powerW: 5 }),
    );
    edge(p, "bat", "cam", "power");
    const report = calculateBudgets(p);
    expect(report.power.totalUsableWhOutOfRange).toBe(false);
    expect(report.power.buses[0].usableWhOutOfRange).toBe(false);
    expect(report.power.buses[0].runtimeOutOfRange).toBe(false);
    expect(report.power.runtimeHours).toBe(0);
    expect(report.power.runtimeBound).toBe("exact");
  });

  it("rejects positive demand against zero capacity even when volume underflows", () => {
    const p = project(
      comp("cam", "camera", "Cam", { dataRateMbps: 1e-200 }),
      comp("rec", "ecu", "Recorder", { storageGB: 0, dataRateMbps: 0 }),
    );
    edge(p, "cam", "rec", "data");
    p.budget = { durationHours: 1e-200 };
    const report = calculateBudgets(p);
    expect(report.storage.volumeOutOfRange).toBe(true);
    expect(report.storage.islands[0].volumeOutOfRange).toBe(true);
    expect(report.storage.islands[0].fits).toBe(false);
    expect(report.storage.fits).toBe(false);
  });

  it("stays conservative-unknown for a nonrepresentable volume against positive capacity", () => {
    const p = project(
      comp("cam", "camera", "Cam", { dataRateMbps: 1e-200 }),
      comp("rec", "ecu", "Recorder", { storageGB: 1, dataRateMbps: 0 }),
    );
    edge(p, "cam", "rec", "data");
    p.budget = { durationHours: 1e-200 };
    const report = calculateBudgets(p);
    expect(report.storage.volumeOutOfRange).toBe(true);
    expect(report.storage.islands[0].fits).toBeNull();
    expect(report.storage.fits).toBeNull();
  });

  it("discloses underflowed energy and volume in Markdown, CSV, and the engineering review", () => {
    const p = project(
      comp("bat", "battery", "Tiny pack", {
        batteryWh: 1e-200,
        usableBatteryPercent: 1e-200,
      }),
      comp("cam", "camera", "Cam", { powerW: 1e-200, dataRateMbps: 1e-200 }),
      comp("rec", "ecu", "Recorder", { storageGB: 0, dataRateMbps: 0 }),
    );
    edge(p, "bat", "cam", "power");
    edge(p, "cam", "rec", "data");
    p.budget = { durationHours: 1e-200 };

    const markdown = budgetMarkdown(p);
    expect(markdown).toContain(
      "Usable capacity across powered buses: Outside numeric range",
    );
    expect(markdown).toContain("outside numeric range");

    const csv = budgetCsv(p);
    expect(csv).toContain("Outside numeric range");
    expect(csv).toContain("outside numeric range");

    const details = reviewSections(p)
      .flatMap((section) => section.entries)
      .flatMap((entry) => entry.details);
    expect(
      details.find(([key]) => key === "Connected usable battery energy")?.[1],
    ).toContain("Outside the supported numeric range");
    expect(
      details.find(([key]) => key === "Known recording volume")?.[1],
    ).toContain("Outside the supported numeric range");
  });
});
