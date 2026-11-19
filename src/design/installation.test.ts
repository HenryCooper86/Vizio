import { afterAll, beforeAll, expect, it } from "vitest";
import { builder, installTestPorts, removeTestPorts } from "../checks/testing";
import { pinTable } from "../tables/pinTable";
import { renamePart, setInstalled } from "./commands";
import { parseDesign } from "./schema";

beforeAll(installTestPorts);
afterAll(removeTestPorts);

it("keeps marks through a backup, renaming parts and reversing a connection", () => {
  const b = builder();
  const board = b.add("test-board");
  const camera = b.add("test-camera");
  const secondCamera = b.add("test-camera");
  const uno = b.add("arduino-uno-r3");
  const sonar = b.add("hc-sr04");
  const wire = b.wire([uno, "d5"], [sonar, "trig"]);
  const cable = b.cable([camera, "cam"], [board, "cam1"]);
  const marked = setInstalled(setInstalled(b.design, wire, true), cable, true);
  expect(setInstalled(marked, wire, true)).toBe(marked);
  expect(pinTable(b.design).some((r) => r.installed)).toBe(false);
  const backup = parseDesign(JSON.parse(JSON.stringify(renamePart(marked, uno, "Controller"))));
  [backup.wires[0].a, backup.wires[0].b] = [backup.wires[0].b, backup.wires[0].a];
  const restored = parseDesign(backup);
  expect(pinTable(restored).map((r) => r.installed)).toEqual([true, true]);
  expect(pinTable(setInstalled(restored, cable, false)).map((r) => !!r.installed)).toEqual([true, false]);

  backup.wires[0].b.pin = "d6";
  expect(pinTable(parseDesign(backup)).map((r) => !!r.installed)).toEqual([false, true]);
  // Move this end to another instance with the same compatible socket.
  backup.cables[0].a.part = secondCamera;
  const edited = parseDesign(backup);
  expect(edited.wires[0].installedFor).toBeUndefined();
  expect(edited.cables[0].installedFor).toBeUndefined();
});
