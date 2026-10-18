import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { useEditor, type Editor } from "../editor/useEditor";
import { createProject, makeComponent, makeVehicle } from "../model/projects";
import type { ComponentItem, VehicleItem } from "../model/types";
import {
  HardwareProfileFields,
  PhysicalProfileFields,
} from "./HardwareProfiles";

const first = (editor: Editor) => editor.project.items[0] as ComponentItem;

function setup(item: ComponentItem) {
  let editor!: Editor;
  const project = { ...createProject("Profiles"), items: [item] };
  function Harness() {
    editor = useEditor(project);
    const current = editor.project.items[0] as ComponentItem;
    return (
      <>
        <HardwareProfileFields editor={editor} item={current} />
        <PhysicalProfileFields editor={editor} item={current} />
      </>
    );
  }
  render(<Harness />);
  return { editor: () => editor };
}

function setupVehicle(vehicle: VehicleItem) {
  let editor!: Editor;
  const project = { ...createProject("Profiles"), vehicle, items: [] };
  function Harness() {
    editor = useEditor(project);
    return (
      <PhysicalProfileFields editor={editor} item={editor.project.vehicle!} />
    );
  }
  render(<Harness />);
  return { editor: () => editor };
}

const camera = () =>
  ({
    ...makeComponent("camera", { x: 0, y: 0 }),
    id: "cam",
    label: "Cam",
  }) as ComponentItem;

it("shows unknown placeholders until a value is entered", () => {
  setup(camera());
  expect(screen.getByLabelText("Power draw in watts")).toHaveProperty(
    "placeholder",
    "unknown",
  );
  expect(
    (
      screen.getByLabelText(
        "Battery capacity in watt-hours",
      ) as HTMLInputElement
    ).value,
  ).toBe("");
  expect(screen.getByLabelText("Usable battery percent")).toHaveProperty(
    "placeholder",
    "assumed 100",
  );
  expect(screen.getByLabelText("Hardware source or evidence")).toBeTruthy();
});

it("commits entered hardware values through the shared command", () => {
  const { editor } = setup(camera());
  const power = screen.getByLabelText("Power draw in watts");
  fireEvent.change(power, { target: { value: "12.5" } });
  fireEvent.blur(power);
  expect(first(editor()).hardware?.powerW).toBe(12.5);
  const battery = screen.getByLabelText("Battery capacity in watt-hours");
  fireEvent.change(battery, { target: { value: "90" } });
  fireEvent.blur(battery);
  expect(first(editor()).hardware?.batteryWh).toBe(90);
});

it("clearing a number commits unknown and an empty profile disappears", () => {
  const { editor } = setup(camera());
  const power = screen.getByLabelText("Power draw in watts");
  fireEvent.change(power, { target: { value: "12" } });
  fireEvent.blur(power);
  expect(first(editor()).hardware?.powerW).toBe(12);
  fireEvent.change(power, { target: { value: "" } });
  fireEvent.blur(power);
  expect(first(editor()).hardware).toBeUndefined();
});

it("Escape cancels the edit without dispatching", () => {
  const { editor } = setup(camera());
  const power = screen.getByLabelText("Power draw in watts");
  fireEvent.change(power, { target: { value: "12" } });
  fireEvent.keyDown(power, { key: "Escape" });
  expect(first(editor()).hardware).toBeUndefined();
  expect((power as HTMLInputElement).value).toBe("");
});

it("clamps entries to the schema range instead of rejecting known zeros", () => {
  const { editor } = setup(camera());
  const percent = screen.getByLabelText("Usable battery percent");
  fireEvent.change(percent, { target: { value: "150" } });
  fireEvent.blur(percent);
  expect(first(editor()).hardware?.usableBatteryPercent).toBe(100);
  const storage = screen.getByLabelText("Storage in gigabytes");
  fireEvent.change(storage, { target: { value: "0" } });
  fireEvent.blur(storage);
  expect(first(editor()).hardware?.storageGB).toBe(0);
});

it("stores the source evidence string with the profile", () => {
  const { editor } = setup(camera());
  const source = screen.getByLabelText("Hardware source or evidence");
  fireEvent.change(source, { target: { value: "datasheet p.4" } });
  fireEvent.blur(source);
  expect(first(editor()).hardware?.source).toBe("datasheet p.4");
});

it("disables every field while the item is locked", () => {
  const locked = camera();
  locked.locked = true;
  setup(locked);
  expect(
    (screen.getByLabelText("Power draw in watts") as HTMLInputElement).disabled,
  ).toBe(true);
  expect(
    (screen.getByLabelText("Rigid body type") as HTMLSelectElement).disabled,
  ).toBe(true);
  expect(
    (screen.getByLabelText("Hardware source or evidence") as HTMLInputElement)
      .disabled,
  ).toBe(true);
});

it("creates a physical profile from the body select and edits its mass", () => {
  const { editor } = setup(camera());
  const body = screen.getByLabelText("Rigid body type");
  fireEvent.change(body, { target: { value: "dynamic" } });
  expect(first(editor()).physical).toEqual({ body: "dynamic" });
  const mass = screen.getByLabelText("Total mass in kilograms");
  fireEvent.change(mass, { target: { value: "2.5" } });
  fireEvent.blur(mass);
  expect(first(editor()).physical).toEqual({
    body: "dynamic",
    massKg: 2.5,
  });
  const friction = screen.getByLabelText("Friction coefficient");
  fireEvent.change(friction, { target: { value: "0.8" } });
  fireEvent.blur(friction);
  expect(first(editor()).physical?.friction).toBe(0.8);
});

it("clears the physical profile on request", () => {
  const withProfile = camera();
  withProfile.physical = { body: "fixed", massKg: 3 };
  const { editor } = setup(withProfile);
  fireEvent.click(
    screen.getByRole("button", { name: /Clear physical profile/ }),
  );
  expect(first(editor()).physical).toBeUndefined();
});

it("edits the vehicle's physical profile", () => {
  const vehicle = makeVehicle("car", "top");
  vehicle.locked = false;
  const { editor } = setupVehicle(vehicle);
  fireEvent.change(screen.getByLabelText("Rigid body type"), {
    target: { value: "dynamic" },
  });
  const mass = screen.getByLabelText("Total mass in kilograms");
  fireEvent.change(mass, { target: { value: "1200" } });
  fireEvent.blur(mass);
  expect(editor().project.vehicle?.physical).toEqual({
    body: "dynamic",
    massKg: 1200,
  });
});


it("does not dispatch when nothing changed", () => {
  const { editor } = setup(camera());
  fireEvent.blur(screen.getByLabelText("Power draw in watts"));
  expect(first(editor()).hardware).toBeUndefined();
});

function commitPhysicalNumber(label: string, value: string) {
  const input = screen.getByLabelText(label);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
}

it("preserves manual overrides when a physical preset is selected and clears only requested overrides", () => {
  const item = camera();
  item.physical = {
    body: "dynamic", massKg: 12, densityKgM3: 1500, volumeM3: 0.002,
    friction: 0, restitution: 0, source: "Measured assembly",
  };
  const { editor } = setup(item);
  fireEvent.change(screen.getByLabelText("Physical material preset"), { target: { value: "rubber" } });
  expect(first(editor()).physical).toEqual({
    ...item.physical, materialPreset: { id: "rubber", version: 1 },
  });
  expect(screen.getByRole("status")).toHaveTextContent(/declared.*12 kg/);
  fireEvent.click(screen.getByRole("button", { name: "Use preset density and contact values" }));
  expect(first(editor()).physical).toMatchObject({
    body: "dynamic", massKg: 12, volumeM3: 0.002,
    source: "Measured assembly", materialPreset: { id: "rubber", version: 1 },
  });
  expect(first(editor()).physical?.friction).toBeUndefined();
  expect(first(editor()).physical?.restitution).toBeUndefined();
  expect(first(editor()).physical?.densityKgM3).toBeUndefined();
  commitPhysicalNumber("Total mass in kilograms", "");
  expect(screen.getByRole("status")).toHaveTextContent(/Estimated.*2.2 kg/);
  act(() => editor().undo());
  expect(first(editor()).physical?.massKg).toBe(12);
  expect(screen.getByRole("status")).toHaveTextContent(/declared.*12 kg/);
});

it("requires an explicit volume and preserves small material volumes exactly", () => {
  const { editor } = setup(camera());
  fireEvent.change(screen.getByLabelText("Rigid body type"), { target: { value: "dynamic" } });
  fireEvent.change(screen.getByLabelText("Physical material preset"), { target: { value: "aluminium" } });
  expect(first(editor()).physical?.massKg).toBeUndefined();
  expect(first(editor()).physical?.volumeM3).toBeUndefined();
  expect(screen.getByRole("status")).not.toHaveTextContent(/Estimated/);
  commitPhysicalNumber("Total material volume in cubic meters", "0.000002");
  expect(first(editor()).physical?.volumeM3).toBe(0.000002);
  expect(screen.getByLabelText("Total material volume in cubic meters")).toHaveValue(0.000002);
  expect(screen.getByRole("status")).toHaveTextContent(/Estimated.*0.0054 kg/);
  commitPhysicalNumber("Total material volume in cubic meters", "");
  expect(screen.getByRole("status")).not.toHaveTextContent(/Estimated/);
  act(() => editor().undo());
  expect(screen.getByLabelText("Total material volume in cubic meters")).toHaveValue(0.000002);
  expect(screen.getByRole("status")).toHaveTextContent(/Estimated.*0.0054 kg/);
});

it("rejects invalid density or volume without substituting a clamped value", () => {
  const { editor } = setup(camera());
  fireEvent.change(screen.getByLabelText("Physical material preset"), { target: { value: "steel" } });
  commitPhysicalNumber("Density in kilograms per cubic meter", "0");
  expect(first(editor()).physical?.densityKgM3).toBeUndefined();
  expect(screen.getByRole("alert")).toBeVisible();
  commitPhysicalNumber("Total material volume in cubic meters", "1000000001");
  expect(first(editor()).physical?.volumeM3).toBeUndefined();
  expect(screen.getByRole("alert")).toBeVisible();
  commitPhysicalNumber("Total material volume in cubic meters", "0.001");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByRole("status")).toHaveTextContent(/Estimated.*7.85 kg/);
});

it("removing a physical preset retains explicit density and contact choices", () => {
  const item = camera();
  item.physical = {
    body: "dynamic", materialPreset: { id: "glass", version: 1 },
    densityKgM3: 1000, volumeM3: 0.001, friction: 0, restitution: 0,
  };
  const { editor } = setup(item);
  fireEvent.change(screen.getByLabelText("Physical material preset"), { target: { value: "" } });
  expect(first(editor()).physical?.materialPreset).toBeUndefined();
  expect(first(editor()).physical).toMatchObject({
    densityKgM3: 1000, volumeM3: 0.001, friction: 0, restitution: 0,
  });
  expect(screen.getByRole("status")).toHaveTextContent(/Estimated.*1 kg/);
});

it("accepts small declared masses exactly and rejects zero without changing the previous mass", () => {
  const { editor } = setup(camera());
  fireEvent.change(screen.getByLabelText("Rigid body type"), { target: { value: "dynamic" } });
  commitPhysicalNumber("Total mass in kilograms", "0.0054");
  expect(first(editor()).physical?.massKg).toBe(0.0054);
  expect(screen.getByLabelText("Total mass in kilograms")).toHaveValue(0.0054);
  commitPhysicalNumber("Total mass in kilograms", "0");
  expect(first(editor()).physical?.massKg).toBe(0.0054);
  expect(screen.getByRole("alert")).toBeVisible();
  act(() => editor().undo());
  expect(first(editor()).physical?.massKg).toBeUndefined();
});
