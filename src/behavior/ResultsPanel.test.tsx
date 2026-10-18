import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { createBehaviorModel } from "./model";
import { behaviorFingerprint, createBehaviorSimulation } from "./engine";
import { createBehaviorRunRepository } from "./storage";
import { useBehaviorRunArchive } from "./useBehaviorRunArchive";
import { useBehaviorRunSession } from "./useBehaviorRunSession";
import { ResultsPanel } from "./ResultsPanel";
import type { BehaviorRequirement, BehaviorRun } from "./types";

const REQUIREMENTS: BehaviorRequirement[] = [];
beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("IDBKeyRange", IDBKeyRange);
});
afterEach(() => vi.unstubAllGlobals());

it("does not let an old results instance clear a newly inspected snapshot after saving", async () => {
  const model = createBehaviorModel();
  const original = createBehaviorSimulation(model);
  original.step(10000);
  const repository = createBehaviorRunRepository(indexedDB);
  await repository.save("project", original.result());
  const saved = (await repository.list("project")).runs[0];
  const fingerprint = behaviorFingerprint(model);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });

  function Harness() {
    const [visible, setVisible] = useState(true);
    const [viewed, setViewed] = useState<BehaviorRun | null>(null);
    const [scenario, setScenario] = useState<string | null>(
      model.scenarios[0].id,
    );
    const session = useBehaviorRunSession(model, scenario, REQUIREMENTS);
    const archive = useBehaviorRunArchive("project");
    return (
      <>
        <button onClick={() => setVisible((value) => !value)}>
          Toggle results
        </button>
        <button onClick={() => setViewed(saved)}>Inspect saved snapshot</button>
        <output data-testid="selected-run">{viewed?.id ?? "live"}</output>
        <output data-testid="archive-count">{archive.runs.length}</output>
        {visible && (
          <ResultsPanel
            model={model}
            models={[model]}
            diagnostics={[]}
            currentFingerprint={fingerprint}
            session={session}
            archive={{
              ...archive,
              save: async (run) => {
                const error = await archive.save(run);
                await gate;
                return error;
              },
            }}
            runScenarioId={scenario}
            setRunScenarioId={setScenario}
            viewedRun={viewed}
            onViewRun={setViewed}
            focusBlock={() => {}}
          />
        )}
      </>
    );
  }

  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "Run" }));
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Save completed run" }),
    ).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole("button", { name: "Save completed run" }));
  fireEvent.click(screen.getByRole("button", { name: "Toggle results" }));
  await waitFor(() =>
    expect(screen.getByTestId("archive-count")).toHaveTextContent("2"),
  );
  fireEvent.click(screen.getByRole("button", { name: "Toggle results" }));
  fireEvent.click(
    screen.getByRole("button", { name: "Inspect saved snapshot" }),
  );
  expect(screen.getByTestId("selected-run")).toHaveTextContent(saved.id);
  await act(async () => {
    release();
    await gate;
  });
  expect(screen.getByTestId("selected-run")).toHaveTextContent(saved.id);
});
