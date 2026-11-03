import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setTestParts } from "../parts/catalog";
import { partsList } from "../tables/partsList";
import { runChecks } from "./index";
import { analyzePower, buildNets } from "./nets";
import {
  TEST_BOARD,
  TEST_BRIDGE,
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
      why: "A 15-pin CSI camera connector can't connect to a 22-pin CSI camera connector.",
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
        "Plug it into a 15-pin CSI camera connector instead, like Test board's CAM 1.",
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
      expect(w.fix).toBe("Plug it into a 15-pin CSI camera connector instead.");
    } finally {
      installTestPorts();
    }
  });

  it("a board with both kinds of socket is never named as the part to put between", () => {
    // TEST_BOARD has a 15-pin and a 22-pin socket, but it is a board.
    setTestParts([TEST_BOARD, TEST_CAMERA, TEST_HUB_CSI]);
    try {
      const b = builder();
      const hub = b.add("test-csi-only");
      const cam = b.add("test-camera");
      b.cable([cam, "cam"], [hub, "big"]);
      const [w] = plugFit(b.design);
      expect(w.fix).toBe("Plug it into a 15-pin CSI camera connector instead.");
    } finally {
      installTestPorts();
    }
  });

  it("an accessory on an adapter isn't checked against the adapter's name", () => {
    // Test camera is made for Test board only; Test bridge is a helper, not a board.
    const b = builder();
    const bridge = b.add("test-bridge");
    const cam = b.add("test-camera");
    b.cable([cam, "cam"], [bridge, "small"]);
    expect(plugFit(b.design)).toEqual([]);
  });

  it("no bridge is named for an accessory onto a board it isn't made for", () => {
    // Test bridge could join them, but Test camera is made for Test board only.
    setTestParts([TEST_CAMERA, TEST_HUB_CSI, TEST_BRIDGE]);
    try {
      const b = builder();
      const hub = b.add("test-csi-only");
      const cam = b.add("test-camera");
      b.cable([cam, "cam"], [hub, "big"]);
      const [w] = plugFit(b.design);
      expect(w.fix).toBe("Plug it into a 15-pin CSI camera connector instead.");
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

// Real catalog parts and cable types, without the fixtures.
describe("a Raspberry Pi camera on a Pi 5", () => {
  beforeAll(removeTestPorts);
  afterAll(installTestPorts);

  it("Pi Camera Module 3 on a Pi 5 camera port fits, is powered, and adds the 22-to-15 cable to the parts list", () => {
    for (const port of ["cam0", "cam1"]) {
      const b = builder();
      const pi = b.add("raspberry-pi-5");
      const cam = b.add("pi-camera-module-3");
      const id = b.cable([cam, "cam"], [pi, port]);
      expect(runChecks(b.design), port).toEqual([]);

      const nets = buildNets(b.design);
      const power = analyzePower(b.design, nets);
      expect(power.poweredParts.has(cam), port).toBe(true);
      const supply = nets.find((n) =>
        n.pins.some((p) => p.ref.part === cam && p.def.id === "cam-3v3"),
      )!;
      expect(supply.wireIds).toEqual([id]);
      expect(power.netVolts.get(supply.id)?.volts).toBe(3.3);
      // The camera's ground is the Pi's ground.
      const ground = nets.find((n) =>
        n.pins.some((p) => p.ref.part === cam && p.def.id === "cam-gnd"),
      )!;
      expect(
        ground.pins.some((p) => p.ref.part === pi && p.def.id === "pin6"),
      ).toBe(true);

      expect(
        partsList(b.design).rows.map((r) => [r.kind, r.type, r.qty, r.unitUsd]),
      ).toEqual([
        ["part", "raspberry-pi-5", 1, 110],
        ["part", "pi-camera-module-3", 1, 25],
        ["cable", "pi-5-camera-cable", 1, 1],
      ]);
    }
  });

  it("two cameras on one Pi need two cables", () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5");
    const a = b.add("pi-camera-module-3");
    const c = b.add("pi-camera-module-3");
    b.cable([a, "cam"], [pi, "cam0"]);
    b.cable([c, "cam"], [pi, "cam1"]);
    expect(runChecks(b.design)).toEqual([]);
    const row = partsList(b.design).rows.find((r) => r.kind === "cable");
    expect(row).toMatchObject({ type: "pi-5-camera-cable", qty: 2 });
  });

  it("an unplugged camera is unfinished", () => {
    const b = builder();
    b.add("raspberry-pi-5");
    const cam = b.add("pi-camera-module-3");
    const ws = runChecks(b.design);
    expect(ws).toHaveLength(1);
    expect(ws[0]).toMatchObject({
      rule: "unfinished",
      severity: "todo",
      what: "Raspberry Pi Camera Module 3 Camera connector isn't connected yet.",
      parts: [cam],
    });
    expect(partsList(b.design).rows.map((r) => r.kind)).toEqual([
      "part",
      "part",
    ]);
  });

  it("an empty port's lines stay out of the Pi's nets", () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5");
    const servo = b.add("sg90");
    b.wire([servo, "vplus"], [pi, "pin2"]);
    b.wire([servo, "gnd"], [pi, "pin6"]);
    const onPi = (pin: string) =>
      buildNets(b.design)
        .find((n) => n.pins.some((p) => p.ref.part === pi && p.def.id === pin))!
        .pins.filter((p) => p.ref.part === pi)
        .map((p) => p.def.id);
    expect(onPi("pin2")).toEqual(["pin2", "pin4"]);
    expect(onPi("pin6")).not.toContain("cam0-gnd");

    // A plugged port's lines join through the Pi's ties.
    const cam = b.add("pi-camera-module-3");
    b.cable([cam, "cam"], [pi, "cam0"]);
    expect(onPi("pin6")).toContain("cam0-gnd");
    expect(onPi("pin6")).not.toContain("cam1-gnd");
    expect(onPi("pin6")).not.toContain("usb-gnd");
    expect(onPi("pin2")).toEqual(["pin2", "pin4"]);
  });

  it("a camera socket's 3V3 is never offered as a place to wire to", () => {
    // The camera comes first so its socket's net is the first supply found.
    const b = builder();
    const cam = b.add("pi-camera-module-3");
    const pi = b.add("raspberry-pi-5");
    b.cable([cam, "cam"], [pi, "cam0"]);
    const buck = b.add("lm2596", { outVolts: 1.25 });
    const imu = b.add("mpu6050-gy521");
    b.wire([buck, "in_plus"], [pi, "pin2"]);
    b.wire([buck, "in_minus"], [pi, "pin6"]);
    b.wire([imu, "vcc"], [buck, "out_plus"]);
    b.wire([imu, "gnd"], [buck, "out_minus"]);
    const low = runChecks(b.design).find((w) => w.parts.includes(imu));
    expect(low?.rule).toBe("power-wrong-place");
    expect(low?.fix).not.toMatch(/CAM\/DISP|VBUS/);
  });
});

// Real catalog parts and cable types, without the fixtures.
describe("the D-Robotics cameras", () => {
  beforeAll(removeTestPorts);
  afterAll(installTestPorts);

  /** A board with one camera on each of the given ports. */
  function plugged(board: string, camera: string, ports: [string, string][]) {
    const b = builder();
    const brd = b.add(board);
    const cam = b.add(camera);
    const ids = ports.map(([c, p]) => b.cable([cam, c], [brd, p]));
    return { b, brd, cam, ids };
  }

  const rows = (d: ReturnType<typeof builder>["design"]) =>
    partsList(d).rows.map((r) => [r.kind, r.type]);

  it("each camera fits its own board with no warnings, powered, its ribbon in the box", () => {
    const cases: [string, string, [string, string][]][] = [
      ["rdk-x5", "rdk-x5-camera-rs800w", [["cam", "cam1"]]],
      ["rdk-x5", "rdk-x5-camera-rs800w", [["cam", "cam2"]]],
      ["rdk-x3", "rdk-x3-camera-rs400w", [["cam", "cam"]]],
      ["rdk-x3", "rdk-x3-camera-rs800w", [["cam", "cam"]]],
      ["rdk-x3-module", "rdk-x3-camera-rs400w", [["cam", "cam1"]]],
      ["rdk-x3-module", "rdk-x3-camera-rs800w", [["cam", "cam1"]]],
      [
        "rdk-x5",
        "rdk-stereo-camera",
        [
          ["j1", "cam1"],
          ["j2", "cam2"],
        ],
      ],
    ];
    for (const [board, camera, ports] of cases) {
      const tag = `${camera} on ${board} ${ports.map((p) => p[1]).join("+")}`;
      const { b, cam } = plugged(board, camera, ports);
      expect(runChecks(b.design), tag).toEqual([]);

      const nets = buildNets(b.design);
      const power = analyzePower(b.design, nets);
      expect(power.poweredParts.has(cam), tag).toBe(true);
      for (const [c] of ports) {
        const supply = nets.find((n) =>
          n.pins.some((p) => p.ref.part === cam && p.def.id === `${c}-3v3`),
        )!;
        expect(power.netVolts.get(supply.id)?.volts, tag).toBe(3.3);
      }
      // The ribbon comes with the camera, so only the two parts are listed.
      expect(rows(b.design), tag).toEqual([
        ["part", board],
        ["part", camera],
      ]);
    }
  });

  it("two RDK X5 cameras share the board's camera supply without a warning", () => {
    const b = builder();
    const x5 = b.add("rdk-x5");
    const one = b.add("rdk-x5-camera-rs800w");
    const two = b.add("rdk-x5-camera-rs800w");
    b.cable([one, "cam"], [x5, "cam1"]);
    b.cable([two, "cam"], [x5, "cam2"]);
    expect(runChecks(b.design)).toEqual([]);
  });

  it("the stereo camera with one socket plugged is unfinished", () => {
    const { b, cam } = plugged("rdk-x5", "rdk-stereo-camera", [["j1", "cam1"]]);
    const ws = runChecks(b.design);
    expect(ws).toHaveLength(1);
    expect(ws[0]).toMatchObject({
      rule: "unfinished",
      what: "RDK Stereo Camera Module J2 isn't connected yet.",
      parts: [cam],
    });
  });

  it("an RDK X5 camera on the RDK X3 doesn't fit", () => {
    const { b, brd, cam, ids } = plugged("rdk-x3", "rdk-x5-camera-rs800w", [
      ["cam", "cam"],
    ]);
    expect(runChecks(b.design)).toEqual([
      expect.objectContaining({
        rule: "plug-fit",
        severity: "problem",
        what: "RDK X5 Camera RS800W Camera connector and RDK X3 MIPI CSI don't take the same plug.",
        why: "A 15-pin CSI camera connector can't connect to a 24-pin CSI camera connector.",
        fix: "Plug it into a 15-pin CSI camera connector instead.",
        parts: [cam, brd],
        wires: ids,
      }),
    ]);
  });

  it("the stereo camera on the RDK X3 doesn't fit", () => {
    const { b, brd, cam, ids } = plugged("rdk-x3", "rdk-stereo-camera", [
      ["j1", "cam"],
    ]);
    expect(plugFit(b.design)).toEqual([
      expect.objectContaining({
        what: "RDK Stereo Camera Module J1 and RDK X3 MIPI CSI don't take the same plug.",
        why: "A 22-pin CSI camera connector can't connect to a 24-pin CSI camera connector.",
        fix: "Plug it into a 22-pin CSI camera connector instead.",
        parts: [cam, brd],
        wires: ids,
      }),
    ]);
  });

  it("an RDK X3 camera on the RDK X5 doesn't fit", () => {
    for (const camera of ["rdk-x3-camera-rs400w", "rdk-x3-camera-rs800w"]) {
      const { b, brd, cam, ids } = plugged("rdk-x5", camera, [["cam", "cam1"]]);
      const name =
        camera === "rdk-x3-camera-rs400w"
          ? "RDK X3 Camera RS400W"
          : "RDK X3 Camera RS800W";
      expect(runChecks(b.design), camera).toEqual([
        expect.objectContaining({
          rule: "plug-fit",
          severity: "problem",
          what: `${name} Camera connector and RDK X5 CAM1 don't take the same plug.`,
          why: "A 24-pin CSI camera connector can't connect to a 22-pin CSI camera connector.",
          fix: "Plug it into a 24-pin CSI camera connector instead.",
          parts: [cam, brd],
          wires: ids,
        }),
      ]);
    }
  });

  it("an RDK X3 camera on the RDK X3 Module's 15-pin socket points to its 24-pin one", () => {
    const { b } = plugged("rdk-x3-module", "rdk-x3-camera-rs800w", [
      ["cam", "cam0"],
    ]);
    const [w] = plugFit(b.design);
    expect(w.fix).toBe(
      "Plug it into a 24-pin CSI camera connector instead, like RDK X3 Module's CAM1.",
    );
  });

  it("an RDK X5 camera on the RDK X3 Module's 15-pin socket lists the Standard camera cable at $0", () => {
    // Its own ribbon is 15-pin to 22-pin, so a 15-pin to 15-pin one is needed;
    // that cable only ships in a box, so it has no price of its own.
    const { b, brd, cam } = plugged("rdk-x3-module", "rdk-x5-camera-rs800w", [
      ["cam", "cam0"],
    ]);
    expect(
      partsList(b.design).rows.map((r) => [r.kind, r.type, r.name, r.unitUsd]),
    ).toEqual([
      ["part", "rdk-x3-module", "RDK X3 Module", 138],
      ["part", "rdk-x5-camera-rs800w", "RDK X5 Camera RS800W", 23],
      ["cable", "pi-camera-ribbon", "Standard camera cable", 0],
    ]);
    expect(runChecks(b.design)).toEqual([
      expect.objectContaining({
        rule: "plug-fit",
        what: "RDK X5 Camera RS800W isn't made for RDK X3 Module.",
        parts: [cam, brd],
      }),
    ]);
  });

  it("an RDK X5 camera on a Raspberry Pi 5 fits but isn't made for it", () => {
    const { b, brd, cam, ids } = plugged(
      "raspberry-pi-5",
      "rdk-x5-camera-rs800w",
      [["cam", "cam0"]],
    );
    expect(runChecks(b.design)).toEqual([
      expect.objectContaining({
        rule: "plug-fit",
        what: "RDK X5 Camera RS800W isn't made for Raspberry Pi 5.",
        why: "Its maker's documents list it for RDK X5 only.",
        fix: "Use it with RDK X5, or pick a camera made for Raspberry Pi 5.",
        parts: [cam, brd],
        wires: ids,
      }),
    ]);
  });
});

// Spec success test 2 (ruling R15): a 15-pin camera on the RDK X3's 24-pin
// socket names the adapter, and putting the adapter between them clears it.
describe("the RDK X3 Camera Adapter", () => {
  beforeAll(removeTestPorts);
  afterAll(installTestPorts);

  /** Camera → adapter's 15-pin socket, adapter's 24-pin tail → board. */
  function through(board: string, camera: string, boardPort = "cam") {
    const b = builder();
    const brd = b.add(board);
    const cam = b.add(camera);
    const adapter = b.add("rdk-x3-camera-adapter");
    const toCam = b.cable([cam, "cam"], [adapter, "csi15"]);
    const toBoard = b.cable([adapter, "csi24"], [brd, boardPort]);
    return { b, brd, cam, adapter, toCam, toBoard };
  }

  it("a Pi camera on the RDK X3 doesn't fit and names the adapter", () => {
    const b = builder();
    const x3 = b.add("rdk-x3");
    const cam = b.add("pi-camera-module-3");
    const id = b.cable([cam, "cam"], [x3, "cam"]);
    expect(runChecks(b.design)).toEqual([
      expect.objectContaining({
        rule: "plug-fit",
        severity: "problem",
        what: "Raspberry Pi Camera Module 3 Camera connector and RDK X3 MIPI CSI don't take the same plug.",
        why: "A 15-pin CSI camera connector can't connect to a 24-pin CSI camera connector.",
        fix: "Put the RDK X3 Camera Adapter between them.",
        parts: [cam, x3],
        wires: [id],
      }),
    ]);
  });

  it("with the adapter between them there are no warnings, and the camera runs on the X3's 3.3 V", () => {
    const { b, brd, cam, adapter, toCam, toBoard } = through(
      "rdk-x3",
      "pi-camera-module-3",
    );
    expect(runChecks(b.design)).toEqual([]);

    const nets = buildNets(b.design);
    const power = analyzePower(b.design, nets);
    expect(power.poweredParts.has(cam)).toBe(true);
    const supply = nets.find((n) =>
      n.pins.some((p) => p.ref.part === cam && p.def.id === "cam-3v3"),
    )!;
    expect(supply.pins.map((p) => [p.ref.part, p.def.id]).sort()).toEqual(
      [
        [brd, "cam-3v3"],
        [cam, "cam-3v3"],
        [adapter, "csi24-3v3"],
        [adapter, "csi15-3v3"],
      ].sort(),
    );
    expect(supply.wireIds.sort()).toEqual([toCam, toBoard].sort());
    expect(power.netVolts.get(supply.id)?.volts).toBe(3.3);
    const ground = nets.find((n) =>
      n.pins.some((p) => p.ref.part === cam && p.def.id === "cam-gnd"),
    )!;
    expect(
      ground.pins.some((p) => p.ref.part === brd && p.def.id === "cam-gnd"),
    ).toBe(true);

    // The camera's ribbon is in its box and the adapter's tail is part of it.
    expect(
      partsList(b.design).rows.map((r) => [r.kind, r.type, r.unitUsd]),
    ).toEqual([
      ["part", "rdk-x3", 45],
      ["part", "pi-camera-module-3", 25],
      ["part", "rdk-x3-camera-adapter", 4],
    ]);
  });

  it("an adapter with a side empty is not a warning", () => {
    const b = builder();
    expect(runChecks(b.design)).toEqual([]);
    const x3 = b.add("rdk-x3");
    const adapter = b.add("rdk-x3-camera-adapter");
    expect(runChecks(b.design)).toEqual([]);
    b.cable([adapter, "csi24"], [x3, "cam"]);
    expect(runChecks(b.design)).toEqual([]);
  });

  it("an RDK X5 camera on the adapter isn't told it isn't made for the adapter", () => {
    const { b, toCam } = through("rdk-x3", "rdk-x5-camera-rs800w");
    expect(plugFit(b.design).filter((w) => w.wires.includes(toCam))).toEqual(
      [],
    );
  });

  it("an RDK X5 camera straight into a board it fits still isn't made for it", () => {
    const b = builder();
    const mod = b.add("rdk-x3-module");
    const cam = b.add("rdk-x5-camera-rs800w");
    b.cable([cam, "cam"], [mod, "cam0"]);
    expect(plugFit(b.design)).toEqual([
      expect.objectContaining({
        what: "RDK X5 Camera RS800W isn't made for RDK X3 Module.",
      }),
    ]);
  });

  it("the adapter isn't named for a camera its maker made for other boards", () => {
    // The RDK X5 camera and the stereo camera are made for the RDK X5 only;
    // the RDK X3 cameras would need the adapter backwards on the RDK X5.
    const cases: [string, string, string, string][] = [
      ["rdk-x3", "rdk-x5-camera-rs800w", "cam", "cam"],
      ["rdk-x3", "rdk-stereo-camera", "j1", "cam"],
      ["rdk-x5", "rdk-x3-camera-rs400w", "cam", "cam1"],
      ["rdk-x5", "rdk-x3-camera-rs800w", "cam", "cam1"],
    ];
    for (const [board, camera, camPort, boardPort] of cases) {
      const b = builder();
      const brd = b.add(board);
      const cam = b.add(camera);
      b.cable([cam, camPort], [brd, boardPort]);
      const [w] = plugFit(b.design);
      expect(w.fix, `${camera} on ${board}`).not.toMatch(/Adapter/);
    }
  });

  it("on the RDK X3 Module a Pi camera is pointed to a 15-pin socket, not the adapter", () => {
    const b = builder();
    const mod = b.add("rdk-x3-module");
    const cam = b.add("pi-camera-module-3");
    b.cable([cam, "cam"], [mod, "cam1"]);
    const [w] = plugFit(b.design);
    expect(w.fix).toBe(
      "Plug it into a 15-pin CSI camera connector instead, like RDK X3 Module's CAM0.",
    );
  });

  it("the adapter on the RDK X3 Module's 24-pin socket isn't made for it", () => {
    const { b, brd, adapter, toBoard } = through(
      "rdk-x3-module",
      "pi-camera-module-3",
      "cam1",
    );
    expect(runChecks(b.design)).toEqual([
      expect.objectContaining({
        rule: "plug-fit",
        what: "RDK X3 Camera Adapter isn't made for RDK X3 Module.",
        why: "Its maker's documents list it for RDK X3 only.",
        fix: "Use it with RDK X3, or pick an adapter made for RDK X3 Module.",
        parts: [adapter, brd],
        wires: [toBoard],
      }),
    ]);
  });
});
