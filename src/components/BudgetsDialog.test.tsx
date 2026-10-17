import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { useEditor, type Editor } from "../editor/useEditor";
import { createProject, makeComponent } from "../model/projects";
import type { ComponentItem, Project } from "../model/types";
import { BudgetsDialog } from "./BudgetsDialog";
import { ChecksPanel } from "./ChecksPanel";
import { Inspector } from "./Inspector";

function budgetedProject(): Project {
  const p = createProject("Budgeted");
  const bat = {
    ...makeComponent("battery", { x: 0, y: 0 }),
    id: "bat",
    label: "Pack",
    hardware: { batteryWh: 90, usableBatteryPercent: 90 },
  } as ComponentItem;
  const cam = {
    ...makeComponent("camera", { x: 0, y: 0 }),
    id: "cam",
    label: "Cam",
    hardware: { powerW: 27, dataRateMbps: 8 },
  } as ComponentItem;
  const ecu = {
    ...makeComponent("ecu", { x: 0, y: 0 }),
    id: "ecu",
    label: "ECU",
    hardware: { storageGB: 10, dataRateMbps: 0 },
  } as ComponentItem;
  p.items = [bat, cam, ecu];
  p.connections.push(
    {
      id: "p1",
      source: "bat",
      target: "cam",
      kind: "power",
      label: "",
      arrow: true,
      color: "#8499AB",
    },
    {
      id: "d1",
      source: "cam",
      target: "ecu",
      kind: "data",
      label: "",
      arrow: true,
      color: "#8499AB",
    },
  );
  return p;
}

function setupPanel(project = createProject("Empty")) {
  let editor!: Editor;
  function Harness() {
    editor = useEditor(project);
    return <ChecksPanel editor={editor} />;
  }
  render(<Harness />);
  return { editor: () => editor };
}

function setupDialog(project = budgetedProject()) {
  let editor!: Editor;
  function Harness() {
    editor = useEditor(project);
    return <BudgetsDialog editor={editor} onClose={() => {}} />;
  }
  render(<Harness />);
  return { editor: () => editor };
}

function setupInspector(project = budgetedProject()) {
  let editor!: Editor;
  function Harness() {
    editor = useEditor(project);
    return <Inspector editor={editor} close={() => {}} embedded />;
  }
  render(<Harness />);
  return { editor: () => editor };
}

it("opens the budgets dialog from the checks panel without findings", () => {
  setupPanel();
  fireEvent.click(screen.getByRole("button", { name: "System budgets" }));
  expect(screen.getByRole("dialog", { name: "System budgets" })).toBeTruthy();
});

it("offers budgets from the findings branch too", () => {
  const withFindings = createProject("Findings");
  withFindings.items = [
    { ...makeComponent("camera", { x: 0, y: 0 }), id: "cam", label: "Cam" },
  ];
  setupPanel(withFindings);
  expect(screen.getByRole("button", { name: "System budgets" })).toBeTruthy();
});

it("shows honest runtime, storage and per-item numbers", () => {
  setupDialog();
  expect(
    screen.getByText(/3 h on Bus 1 \(theoretical, ideal bus\)/),
  ).toBeTruthy();
  expect(screen.getByText(/81 Wh/)).toBeTruthy();
  expect(screen.getByText(/3\.6 GB over 1 h vs 10 GB — fits/)).toBeTruthy();
  expect(screen.getByText("Pack")).toBeTruthy();
  expect(screen.getByText("Cam")).toBeTruthy();
  expect(screen.getByText("ECU")).toBeTruthy();
  expect(screen.getByText(/No duration saved with this project/)).toBeTruthy();
});

it("flags unattributed and partial data instead of completing it", () => {
  const p = budgetedProject();
  (p.items[2] as ComponentItem).hardware = {}; // ECU loses its storage
  p.items.push({
    ...makeComponent("radar", { x: 0, y: 0 }),
    id: "radar",
    label: "Orphan radar",
    hardware: { dataRateMbps: 6 },
  } as ComponentItem);
  setupDialog(p);
  expect(screen.getByText(/1 link with no declared capacity/)).toBeTruthy();
  expect(screen.getByText("Not on any data link")).toBeTruthy();
  expect(screen.getByText("Orphan radar (6 Mbps)")).toBeTruthy();
  expect(screen.getByText(/No path to storage: Cam \(8 Mbps\)/)).toBeTruthy();
});

it("saves the edited mission duration with the project", () => {
  const { editor } = setupDialog();
  const duration = screen.getByLabelText("Mission duration in hours");
  fireEvent.change(duration, { target: { value: "2" } });
  fireEvent.blur(duration);
  expect(editor().project.budget?.durationHours).toBe(2);
  expect(screen.getByText(/7\.2 GB over 2 h vs 10 GB — fits/)).toBeTruthy();
  expect(screen.queryByText(/No duration saved with this project/)).toBeNull();
});

it("exposes hardware and physical profiles in the Inspector", () => {
  const { editor } = setupInspector();
  act(() => editor().setSelection("cam"));
  expect(screen.getByText("Hardware profile")).toBeTruthy();
  expect(screen.getByText("Physical profile")).toBeTruthy();
  act(() => editor().setSelection(editor().project.vehicle!.id));
  expect(screen.queryByText("Hardware profile")).toBeNull();
  expect(screen.getByText("Physical profile")).toBeTruthy();
});

it("locks profile fields while a gesture owns the preview", () => {
  const { editor } = setupInspector();
  act(() => editor().setSelection("cam"));
  const power = screen.getByLabelText(
    "Power draw in watts",
  ) as HTMLInputElement;
  expect(power.disabled).toBe(false);
  act(() => editor().beginGesture());
  expect(
    (screen.getByLabelText("Power draw in watts") as HTMLInputElement).disabled,
  ).toBe(true);
  expect(
    (screen.getByLabelText("Rigid body type") as HTMLSelectElement).disabled,
  ).toBe(true);
  act(() => editor().cancelGesture());
  expect(
    (screen.getByLabelText("Power draw in watts") as HTMLInputElement).disabled,
  ).toBe(false);
});
