import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setTestParts } from "../parts/catalog";
import { runChecks } from "./index";
import {
  TEST_BOARD,
  TEST_CAMERA,
  TEST_HUB_CSI,
  builder,
  installTestPorts,
  removeTestPorts,
} from "./testing";

beforeAll(installTestPorts);
afterAll(removeTestPorts);

const plugFit = (d: ReturnType<typeof builder>["design"]) =>
  runChecks(d).filter((w) => w.rule === "plug-fit");

describe("plug fit", () => {
  it("a plug that fits gives no warning", () => {
    const b = builder();
    const board = b.add("test-board");
    const cam = b.add("test-camera");
    b.cable([cam, "cam"], [board, "cam1"]);
    expect(plugFit(b.design)).toEqual([]);
    expect(runChecks(b.design)).toEqual([]);
  });

  it("a plug that doesn't fit warns and names the bridge part", () => {
    const b = builder();
    const board = b.add("test-board");
    const cam = b.add("test-camera");
    const id = b.cable([cam, "cam"], [board, "cam0"]);
    const [w] = plugFit(b.design);
    expect(w).toMatchObject({
      id: `plug-fit:${id}`,
      severity: "problem",
      what: "Test camera Camera ribbon and Test board CAM 0 don't take the same plug.",
      why: "A 15-pin MIPI CSI camera socket can't connect to a 22-pin MIPI CSI camera socket.",
      fix: "Put the Test bridge between them.",
      parts: [cam, board],
      wires: [id],
    });
  });

  it("without a bridge, it suggests a port that fits", () => {
    setTestParts([TEST_BOARD, TEST_CAMERA]);
    try {
      const b = builder();
      const board = b.add("test-board");
      const cam = b.add("test-camera");
      b.cable([cam, "cam"], [board, "cam0"]);
      const [w] = plugFit(b.design);
      expect(w.fix).toBe(
        "Plug it into a 15-pin MIPI CSI camera socket instead, like Test board's CAM 1.",
      );
    } finally {
      installTestPorts();
    }
  });

  it("an accessory on a board it isn't made for warns", () => {
    const b = builder();
    const other = b.add("test-other-board");
    const cam = b.add("test-camera");
    const id = b.cable([cam, "cam"], [other, "cam"]);
    const ws = plugFit(b.design);
    expect(ws).toHaveLength(1);
    expect(ws[0]).toMatchObject({
      id: `plug-fit:${id}`,
      severity: "problem",
      what: "Test camera isn't made for Other board.",
      why: "Its maker's documents list it for Test board only.",
      fix: "Use it with Test board, or pick a camera made for Other board.",
      parts: [cam, other],
      wires: [id],
    });
  });

  it("an unplugged required port is unfinished; an empty board port is not", () => {
    const b = builder();
    b.add("test-board");
    expect(runChecks(b.design)).toEqual([]);
    const cam = b.add("test-camera");
    const ws = runChecks(b.design);
    expect(ws).toHaveLength(1);
    expect(ws[0]).toMatchObject({
      rule: "unfinished",
      severity: "todo",
      what: "Test camera Camera ribbon isn't connected yet.",
      parts: [cam],
    });
  });

  it("an unplugged required port with required lines gives one todo", () => {
    const b = builder();
    const part = b.add("test-strict");
    const ws = runChecks(b.design);
    expect(ws).toHaveLength(1);
    expect(ws[0]).toMatchObject({
      rule: "unfinished",
      what: "Test strict USB-C in isn't connected yet.",
      parts: [part],
    });
  });

  it("a part fed only through a port line asks for a supply, not a wire", () => {
    const b = builder();
    const load = b.add("test-load");
    const [w] = runChecks(b.design);
    expect(w).toMatchObject({
      rule: "unfinished",
      what: "Test load has no power.",
      fix: "Plug a power supply into USB-C in.",
      parts: [load],
    });
    expect(w.fix).not.toMatch(/wire/i);
  });

  it("with no free port that fits, it names only the socket type", () => {
    setTestParts([TEST_CAMERA, TEST_HUB_CSI]);
    try {
      const b = builder();
      const hub = b.add("test-csi-only");
      const cam = b.add("test-camera");
      b.cable([cam, "cam"], [hub, "big"]);
      const [w] = plugFit(b.design);
      expect(w.fix).toBe(
        "Plug it into a 15-pin MIPI CSI camera socket instead.",
      );
    } finally {
      installTestPorts();
    }
  });

  it("warnings sort plug-fit after pin-capability", () => {
    const b = builder();
    const board = b.add("test-board");
    const cam = b.add("test-camera");
    b.cable([cam, "cam"], [board, "cam0"]);
    const uno = b.add("arduino-uno-r3");
    const servo = b.add("sg90");
    b.wire([servo, "signal"], [uno, "d4"]);
    const rules = runChecks(b.design).map((w) => w.rule);
    expect(rules.indexOf("pin-capability")).toBeGreaterThanOrEqual(0);
    expect(rules.indexOf("plug-fit")).toBeGreaterThan(
      rules.indexOf("pin-capability"),
    );
  });
});
