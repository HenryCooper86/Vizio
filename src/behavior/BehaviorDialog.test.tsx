import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import BehaviorDialog from "./BehaviorDialog";
import { useEditor } from "../editor/useEditor";
import { createProject } from "../model/projects";
import { createBehaviorModel } from "./model";
import type { Project } from "../model/types";

/**
 * Dialog-level regressions run through a real `useEditor` and the real
 * engine; the saved-run archive uses real fake-indexeddb behind the native
 * `indexedDB` global. Covered behaviors:
 *   - a node drag is local until committed, commits as exactly one undo
 *     step, and reverts on Escape/pointercancel or any foreign pointer
 *     (down on another header, cancel, move or up);
 *   - Escape during a pending connection cancels it without closing the
 *     dialog (onClose is a real, controlled unmount);
 *   - Step pauses the run and locks diagram authoring, Reset releases it;
 *   - a supported small nonzero parameter commits losslessly (1e-6);
 *   - a completed run with failed checks is savable negative evidence and
 *     stays accessible in the project-wide archive after its (last) model
 *     is deleted.
 *
 * Fixture: "Negative evidence" is `createBehaviorModel("response")` with the
 * scenario assertion range narrowed to [0, 0.5], so the settled output
 * (~0.98) fails the check while the run still completes. It is the project's
 * only model, so deletion exercises the no-models archive path.
 */

beforeAll(() => {
  class TestPointerEvent extends MouseEvent {
    pointerId: number;
    constructor(type: string, props: PointerEventInit = {}) {
      super(type, props);
      this.pointerId = props.pointerId ?? 1;
    }
  }
  window.PointerEvent = TestPointerEvent as unknown as typeof PointerEvent;
  HTMLElement.prototype.setPointerCapture = () => {};
  HTMLElement.prototype.releasePointerCapture = () => {};
  HTMLElement.prototype.hasPointerCapture = () => true;
});

beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("IDBKeyRange", IDBKeyRange);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function fixtureProject(): Project {
  const project = createProject();
  const negative = createBehaviorModel("response");
  negative.name = "Negative evidence";
  negative.scenarios[0].assertions[0].min = 0;
  negative.scenarios[0].assertions[0].max = 0.5;
  project.behavior = { models: [negative] };
  return project;
}

function Harness({ project = fixtureProject() }: { project?: Project }) {
  const editor = useEditor(project);
  return (
    <>
      <BehaviorDialog editor={editor} onClose={() => {}} />
      <output data-testid="project">
        {JSON.stringify(editor.committedProject)}
      </output>
    </>
  );
}

/** onClose actually unmounts the dialog, so a bubbled Escape that wrongly
 * closes it is observable rather than swallowed by a no-op handler. */
function ControlledHarness() {
  const [open, setOpen] = useState(true);
  const editor = useEditor(fixtureProject());
  if (!open) return null;
  return <BehaviorDialog editor={editor} onClose={() => setOpen(false)} />;
}

const committed = (): Project =>
  JSON.parse(screen.getByTestId("project").textContent ?? "null") as Project;

const block = (kind: "step" | "firstOrder") =>
  committed().behavior!.models[0].blocks.find(
    (candidate) => candidate.kind === kind,
  )!;

const handleFor = (id: string) =>
  document.querySelector<HTMLElement>(
    `[data-block-id="${id}"] .behavior-node-handle`,
  )!;

describe("BehaviorDialog", () => {
  it("commits a completed node drag as exactly one project undo step", () => {
    render(<Harness />);
    const { id } = block("step");
    const handle = handleFor(id);

    fireEvent.pointerDown(handle, {
      pointerId: 1,
      button: 0,
      clientX: 30,
      clientY: 100,
    });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 130, clientY: 200 });
    // The preview stays local until the owning pointer releases.
    expect(
      committed().behavior!.models[0].blocks.find((b) => b.id === id),
    ).toMatchObject({ x: 30, y: 100 });

    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(
      committed().behavior!.models[0].blocks.find((b) => b.id === id),
    ).toMatchObject({ x: 130, y: 200 });

    fireEvent.click(
      screen.getByRole("button", { name: "Undo last project change" }),
    );
    expect(
      committed().behavior!.models[0].blocks.find((b) => b.id === id),
    ).toMatchObject({ x: 30, y: 100 });
  });

  it("reverts a node drag on Escape without recording an undo entry", () => {
    render(<Harness />);
    const { id } = block("step");
    const handle = handleFor(id);

    fireEvent.pointerDown(handle, {
      pointerId: 1,
      button: 0,
      clientX: 30,
      clientY: 100,
    });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 130, clientY: 200 });
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.pointerUp(handle, { pointerId: 1 });

    expect(
      committed().behavior!.models[0].blocks.find((b) => b.id === id),
    ).toMatchObject({ x: 30, y: 100 });
    expect(
      screen.getByRole("button", { name: "Undo last project change" }),
    ).toBeDisabled();
  });

  it("reverts a node drag on pointercancel", () => {
    render(<Harness />);
    const { id } = block("step");
    const handle = handleFor(id);

    fireEvent.pointerDown(handle, {
      pointerId: 1,
      button: 0,
      clientX: 30,
      clientY: 100,
    });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 130, clientY: 200 });
    fireEvent.pointerCancel(handle, { pointerId: 1 });
    fireEvent.pointerUp(handle, { pointerId: 1 });

    expect(
      committed().behavior!.models[0].blocks.find((b) => b.id === id),
    ).toMatchObject({ x: 30, y: 100 });
    expect(
      screen.getByRole("button", { name: "Undo last project change" }),
    ).toBeDisabled();
  });

  it("ignores a foreign pointer's down, cancel, move and up; only the owning pointer commits", () => {
    render(<Harness />);
    const step = block("step");
    const plant = block("firstOrder");
    const handleA = handleFor(step.id);
    const handleB = handleFor(plant.id);

    fireEvent.pointerDown(handleA, {
      pointerId: 1,
      button: 0,
      clientX: step.x,
      clientY: step.y,
    });
    fireEvent.pointerMove(handleA, {
      pointerId: 1,
      clientX: 130,
      clientY: 200,
    });

    // A second pointer pressing another header must not steal the gesture.
    fireEvent.pointerDown(handleB, {
      pointerId: 2,
      button: 0,
      clientX: plant.x,
      clientY: plant.y,
    });
    // A foreign pointer's cancel, move and release must not touch it.
    fireEvent.pointerCancel(handleA, { pointerId: 2 });
    fireEvent.pointerMove(handleA, {
      pointerId: 2,
      clientX: 900,
      clientY: 900,
    });
    fireEvent.pointerUp(handleA, { pointerId: 2 });
    // Still uncommitted, and the owning gesture is intact.
    expect(
      committed().behavior!.models[0].blocks.find((b) => b.id === step.id),
    ).toMatchObject({ x: step.x, y: step.y });

    fireEvent.pointerUp(handleA, { pointerId: 1 });
    expect(
      committed().behavior!.models[0].blocks.find((b) => b.id === step.id),
    ).toMatchObject({ x: 130, y: 200 });
    expect(
      committed().behavior!.models[0].blocks.find((b) => b.id === plant.id),
    ).toMatchObject({ x: plant.x, y: plant.y });
  });

  it("cancels a pending connection with Escape without closing the dialog", () => {
    render(<ControlledHarness />);
    fireEvent.click(
      screen.getByRole("button", {
        name: "Output of Step — starts a connection",
      }),
    );
    expect(screen.getByRole("status")).toBeInTheDocument();

    fireEvent.keyDown(screen.getByRole("application"), { key: "Escape" });

    // Connection cancelled, dialog still open.
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("commits a supported small parameter value losslessly", () => {
    render(<Harness />);
    const plant = block("firstOrder");
    const handle = handleFor(plant.id);
    fireEvent.pointerDown(handle, {
      pointerId: 1,
      button: 0,
      clientX: plant.x,
      clientY: plant.y,
    });
    fireEvent.pointerUp(handle, { pointerId: 1 });

    const tau = screen.getByLabelText("Time constant (s) of First-order plant");
    fireEvent.change(tau, { target: { value: "0.000001" } });
    fireEvent.blur(tau);

    expect(
      committed().behavior!.models[0].blocks.find((b) => b.id === plant.id)!
        .params.tau,
    ).toBe(0.000001);
    expect(
      Number(
        (
          screen.getByLabelText(
            "Time constant (s) of First-order plant",
          ) as HTMLInputElement
        ).value,
      ),
    ).toBe(0.000001);
  });

  it("locks diagram authoring while paused and releases it after Reset", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("tab", { name: "Results" }));
    fireEvent.click(screen.getByRole("button", { name: "Step" }));

    fireEvent.click(screen.getByRole("tab", { name: "Diagram" }));
    expect(
      screen.getByRole("button", { name: "Add to diagram" }),
    ).toBeDisabled();
    expect(screen.getByLabelText("Block kind to add")).toBeDisabled();

    fireEvent.click(screen.getByRole("tab", { name: "Results" }));
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));

    fireEvent.click(screen.getByRole("tab", { name: "Diagram" }));
    expect(
      screen.getByRole("button", { name: "Add to diagram" }),
    ).toBeEnabled();
    expect(screen.getByLabelText("Block kind to add")).toBeEnabled();
  });

  it("clears a removed run scenario so the remaining baseline stays runnable", () => {
    const project = fixtureProject();
    const scenario = project.behavior!.models[0].scenarios[0];
    render(<Harness project={project} />);
    fireEvent.click(screen.getByRole("tab", { name: "Results" }));
    fireEvent.change(screen.getByLabelText("Scenario to run"), {
      target: { value: scenario.id },
    });
    fireEvent.click(screen.getByRole("tab", { name: "Scenarios" }));
    fireEvent.click(
      screen.getByRole("button", { name: `Delete scenario ${scenario.name}` }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Really delete" }));
    fireEvent.click(screen.getByRole("tab", { name: "Results" }));
    expect(
      (screen.getByLabelText("Scenario to run") as HTMLSelectElement).value,
    ).toBe("");
    expect(screen.getByRole("button", { name: "Run" })).toBeEnabled();
    expect(committed().behavior!.models[0].scenarios).toHaveLength(0);
  });

  it("saves a completed run with failed checks and keeps it accessible after the last model is deleted", async () => {
    render(<Harness />);
    const negative = committed().behavior!.models[0];
    const scenarioId = negative.scenarios[0].id;

    fireEvent.click(screen.getByRole("tab", { name: "Results" }));
    fireEvent.change(
      screen.getByRole("combobox", { name: "Scenario to run" }),
      { target: { value: scenarioId } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Run" }));

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Save completed run" }),
      ).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save completed run" }));

    await waitFor(() =>
      expect(
        screen.getAllByRole("button", { name: /^Delete saved run of/ }),
      ).toHaveLength(1),
    );
    // Negative evidence: the completed run's single check failed (0 of 1).
    expect(screen.getByText("0/1 checks passed")).toBeInTheDocument();

    // Delete the only model — the archive must stay reachable from Results.
    fireEvent.click(screen.getByRole("tab", { name: "Model" }));
    fireEvent.click(
      screen.getByRole("button", { name: `Delete model ${negative.name}` }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Really delete" }));

    fireEvent.click(screen.getByRole("tab", { name: "Results" }));
    expect(
      screen.getAllByRole("button", { name: /^Delete saved run of/ }),
    ).toHaveLength(1);
    expect(screen.getByText(/model deleted/)).toBeInTheDocument();
  });
});
