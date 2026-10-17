import { fireEvent, render, screen } from "@testing-library/react";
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

it("keeps zero mass out of the schema-rejected range", () => {
  const { editor } = setup(camera());
  fireEvent.change(screen.getByLabelText("Rigid body type"), {
    target: { value: "dynamic" },
  });
  const mass = screen.getByLabelText("Total mass in kilograms");
  fireEvent.change(mass, { target: { value: "0" } });
  fireEvent.blur(mass);
  expect(first(editor()).physical?.massKg).toBe(0.01);
});

it("does not dispatch when nothing changed", () => {
  const { editor } = setup(camera());
  fireEvent.blur(screen.getByLabelText("Power draw in watts"));
  expect(first(editor()).hardware).toBeUndefined();
});
