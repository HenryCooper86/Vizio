import { it, expect, vi } from "vitest";
import { createBehaviorBlock, createBehaviorModel } from "./model";
import { createBehaviorSimulation } from "./engine";
import type { BehaviorRun } from "./types";
import { BehaviorRunInvalid } from "./storage";
import { behaviorRunCsv, behaviorRunJson, downloadBehaviorRun } from "./export";
import { safeFilename } from "../export/export";

/** Genuine engine fixtures: real fixed-step simulations, not hand-assembled
 * snapshots, so accepted data is data the solver actually produced. */
function runFixture(options?: { fail?: boolean }): BehaviorRun {
  const model = createBehaviorModel("response");
  if (options?.fail) {
    const assertion = model.scenarios[0]!.assertions[0]!;
    model.scenarios[0]!.assertions[0] = { ...assertion, min: 1.5, max: 2 };
  }
  const simulation = createBehaviorSimulation(model, model.scenarios[0]!.id);
  simulation.step(100000);
  if (!simulation.completed) throw Error("fixture simulation did not finish");
  return simulation.result();
}

/** Engine results are deep-frozen; variants copy the way tampered data
 * would differ from the genuine article. */
function edited(run: BehaviorRun, over: Partial<BehaviorRun>): BehaviorRun {
  return { ...structuredClone(run), ...over };
}

/** Quote-aware RFC 4180 row splitter, so tests can assert shape, not text. */
function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\r" && text[i + 1] === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i++;
    } else cell += char;
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

it("exports completed negative evidence with its model and scenario context", () => {
  const run = runFixture({ fail: true });
  expect(run.completed).toBe(true);
  expect(run.assertions[0]!.status).toBe("failed");
  const snapshot = JSON.parse(behaviorRunJson(run));
  expect(snapshot.completed).toBe(true);
  expect(snapshot.error).toBeUndefined();
  const replay = createBehaviorSimulation(
    snapshot.model,
    snapshot.scenarioId,
    snapshot.requirements,
  );
  replay.step(10000);
  expect(replay.result().signals[0].values.at(-1)).toBe(
    snapshot.signals[0].values.at(-1),
  );
  expect(replay.result().assertions[0].status).toBe("failed");
});

it("exports a rectangular signal table with original numeric text", () => {
  const run = runFixture();
  const rows = csvRows(behaviorRunCsv(run));
  expect(rows).toHaveLength(run.times.length + 1);
  expect(rows.every((row) => row.length === run.signals.length + 1)).toBe(true);
  expect(rows[0]).toEqual([
    "Time (s)",
    ...run.signals.map((signal) => signal.name),
  ]);
  const sample = 3;
  expect(rows[sample + 1]).toEqual([
    String(run.times[sample]),
    ...run.signals.map((signal) => String(signal.values[sample])),
  ]);
  expect(behaviorRunCsv(run).endsWith("\r\n")).toBe(true);
});

it("keeps spreadsheet formulas and quote attacks in headers as text", () => {
  const model = createBehaviorModel("empty");
  const formula = createBehaviorBlock("constant");
  formula.name = "=SUM(A1:A2)";
  formula.unit = "@risk";
  formula.watch = true;
  const quoted = createBehaviorBlock("constant");
  quoted.name = 'Say "hi", ok';
  quoted.params.value = -0.5;
  quoted.watch = true;
  model.blocks = [formula, quoted];
  const session = createBehaviorSimulation(model);
  session.step(10000);
  const run = session.result();
  const rows = csvRows(behaviorRunCsv(run));
  expect(rows[0]).toEqual(["Time (s)", "'=SUM(A1:A2) (@risk)", 'Say "hi", ok']);
  expect(rows.every((row) => row.length === 3)).toBe(true);
  expect(rows[1][2]).toBe("-0.5");
});

it("refuses to export truncated snapshots that still claim completion", () => {
  const run = runFixture();
  const truncated = edited(run, {
    times: run.times.slice(0, 2),
    signals: run.signals.map((signal) => ({
      ...signal,
      values: signal.values.slice(0, 2),
    })),
  });
  expect(() => behaviorRunJson(truncated)).toThrow(BehaviorRunInvalid);
  expect(() => behaviorRunCsv(truncated)).toThrow(BehaviorRunInvalid);
  const falsePass = edited(truncated, {
    completed: false,
    assertions: truncated.assertions.map((result) => ({
      ...result,
      status: "passed" as const,
    })),
  });
  expect(() => behaviorRunCsv(falsePass)).toThrow(BehaviorRunInvalid);
});

it("exports genuine partial runs that do not claim completion", () => {
  const model = createBehaviorModel("response");
  const simulation = createBehaviorSimulation(model, model.scenarios[0]!.id);
  simulation.step(5);
  const partial = simulation.result();
  expect(partial.completed).toBe(false);
  const rows = csvRows(behaviorRunCsv(partial));
  expect(rows).toHaveLength(partial.times.length + 1);
  expect(() => behaviorRunJson(partial)).not.toThrow();
});

it("downloads run files under safe names with the serialized bytes", async () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  const created: Blob[] = [];
  let downloaded = "";
  URL.createObjectURL = ((blob: Blob) => {
    created.push(blob);
    return "blob:behavior-run";
  }) as typeof URL.createObjectURL;
  URL.revokeObjectURL = (() => {}) as typeof URL.revokeObjectURL;
  const click = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(function (this: HTMLAnchorElement) {
      downloaded = this.download;
    });
  try {
    const run = runFixture();
    downloadBehaviorRun(run, "csv");
    downloadBehaviorRun(run, "json");
    expect(created).toHaveLength(2);
    expect(created[0]!.type).toBe("text/csv;charset=utf-8");
    expect(created[1]!.type).toBe("application/json");
    expect(await created[0]!.text()).toBe(behaviorRunCsv(run));
    expect(await created[1]!.text()).toBe(behaviorRunJson(run));
    const base = [
      safeFilename(run.modelName),
      "run",
      safeFilename(run.scenarioName || "baseline"),
      safeFilename(run.createdAt.slice(0, 10)),
    ].join("-");
    expect(downloaded).toBe(`${base}.json`);
  } finally {
    click.mockRestore();
    if (originalCreateObjectURL) URL.createObjectURL = originalCreateObjectURL;
    else Reflect.deleteProperty(URL, "createObjectURL");
    if (originalRevokeObjectURL) URL.revokeObjectURL = originalRevokeObjectURL;
    else Reflect.deleteProperty(URL, "revokeObjectURL");
  }
});
