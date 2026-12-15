import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addPart, addWire } from "../design/commands";
import { newDesign } from "../design/schema";
import { CATALOG, getPart, setTestParts } from "../parts/catalog";
import { defaultSettings, resolvePins, type PartDef } from "../parts/types";
import { partsList } from "../tables/partsList";
import { runChecks } from "./index";
import { analyzePower, buildNets } from "./nets";
import { batteryNames } from "./rules/shared";
import {
  TEST_BOARD,
  TEST_BRIDGE,
  TEST_CAMERA,
  TEST_BENCH_SUPPLY,
  TEST_HUB_CSI,
  TEST_12V_SUPPLY_1A,
  TEST_GMSL_CAMERA_600,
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
      // It points to the board the camera is made for, by its catalog name.
      expect(w.fix).toBe(
        "Plug it into a 15-pin CSI camera connector instead, like Test board's CAM 1.",
      );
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
        partsList(b.design).rows.map((r) => [r.kind, r.type, r.qty, r.unit]),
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
        fix: "Plug it into a 22-pin CSI camera connector instead, like RDK X5's CAM1.",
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
        fix: "Plug it into a 22-pin CSI camera connector instead, like RDK X5's CAM1.",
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
          fix: "Plug it into a 24-pin CSI camera connector instead, like RDK X3's MIPI CSI.",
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
      partsList(b.design).rows.map((r) => [r.kind, r.type, r.name, r.unit]),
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
      partsList(b.design).rows.map((r) => [r.kind, r.type, r.unit]),
    ).toEqual([
      ["part", "rdk-x3", 45],
      ["part", "pi-camera-module-3", 25],
      ["part", "rdk-x3-camera-adapter", 4],
    ]);
  });

  // The adapter only works with both sides plugged in, so each empty side is
  // a todo (spec: an accessory whose only way to work is its cable).
  it("an adapter with a side empty asks for that side", () => {
    const b = builder();
    expect(runChecks(b.design)).toEqual([]);
    const x3 = b.add("rdk-x3");
    const adapter = b.add("rdk-x3-camera-adapter");
    const todo = (port: string, label: string, fix: string) =>
      expect.objectContaining({
        id: `unfinished:${[adapter, port].sort().join(",")}`,
        rule: "unfinished",
        severity: "todo",
        what: `RDK X3 Camera Adapter ${label} isn't connected yet.`,
        why: `RDK X3 Camera Adapter won't work until a cable is plugged into ${label}.`,
        fix,
        parts: [adapter],
      });
    const to24 = todo(
      "csi24",
      "24PIN",
      "Plug 24PIN into an RDK X3's 24-pin CSI camera connector.",
    );
    const to15 = todo(
      "csi15",
      "15PIN",
      "Plug a Raspberry Pi Camera Module 3 into 15PIN.",
    );
    // Warnings come in id order, which follows the generated part ids.
    const ws = runChecks(b.design);
    expect(ws).toHaveLength(2);
    expect(ws).toEqual(expect.arrayContaining([to24, to15]));
    b.cable([adapter, "csi24"], [x3, "cam"]);
    expect(runChecks(b.design)).toEqual([to15]);
  });

  it("a camera on the adapter with its 24PIN unplugged: the adapter asks for it, and the camera points to it", () => {
    const b = builder();
    const cam = b.add("pi-camera-module-3");
    const adapter = b.add("rdk-x3-camera-adapter");
    b.cable([cam, "cam"], [adapter, "csi15"]);
    const ws = runChecks(b.design);
    expect(ws).toHaveLength(2);
    expect(ws).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          rule: "unfinished",
          what: "RDK X3 Camera Adapter 24PIN isn't connected yet.",
          parts: [adapter],
        }),
        {
          id: `unfinished:${cam}`,
          rule: "unfinished",
          severity: "todo",
          what: "Raspberry Pi Camera Module 3 has no power.",
          why: "Raspberry Pi Camera Module 3 won't run until it gets power.",
          fix: "Connect RDK X3 Camera Adapter's 24PIN first, since Camera connector gets its power through it.",
          parts: [cam],
          wires: [],
          estimate: false,
        },
      ]),
    );
  });

  it("the full chain on a powered RDK X3 still gives no warnings", () => {
    const { b } = through("rdk-x3", "pi-camera-module-3");
    expect(runChecks(b.design)).toEqual([]);
  });

  it("the full chain on an RDK X3 with no power points the camera to the X3", () => {
    const b = builder();
    const x3 = b.add("rdk-x3", { usb: false });
    const cam = b.add("pi-camera-module-3");
    const adapter = b.add("rdk-x3-camera-adapter");
    b.cable([cam, "cam"], [adapter, "csi15"]);
    b.cable([adapter, "csi24"], [x3, "cam"]);
    const ws = runChecks(b.design);
    expect(ws.map((w) => [w.rule, w.parts]).sort()).toEqual(
      [
        ["unfinished", [x3]],
        ["unfinished", [cam]],
      ].sort(),
    );
    expect(ws.find((w) => w.parts[0] === cam)?.fix).toBe(
      "Power RDK X3 first, since Camera connector gets its power from it.",
    );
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
    const cases: [string, string, string, string, string][] = [
      ["rdk-x3", "rdk-x5-camera-rs800w", "cam", "cam", "Plug it into a 22-pin CSI camera connector instead, like RDK X5's CAM1."],
      ["rdk-x3", "rdk-stereo-camera", "j1", "cam", "Plug it into a 22-pin CSI camera connector instead, like RDK X5's CAM1."],
      ["rdk-x5", "rdk-x3-camera-rs400w", "cam", "cam1", "Plug it into a 24-pin CSI camera connector instead, like RDK X3's MIPI CSI."],
      ["rdk-x5", "rdk-x3-camera-rs800w", "cam", "cam1", "Plug it into a 24-pin CSI camera connector instead, like RDK X3's MIPI CSI."],
    ];
    for (const [board, camera, camPort, boardPort, fix] of cases) {
      const b = builder();
      const brd = b.add(board);
      const cam = b.add(camera);
      b.cable([cam, camPort], [brd, boardPort]);
      const [w] = plugFit(b.design);
      expect(w.fix, `${camera} on ${board}`).toBe(fix);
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

  // The board end is cable.a here, so the free socket comes from the other branch.
  it("with the board's end first, a Pi camera is still pointed to a 15-pin socket", () => {
    const b = builder();
    const mod = b.add("rdk-x3-module");
    const cam = b.add("pi-camera-module-3");
    b.cable([mod, "cam1"], [cam, "cam"]);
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
        fix: "Use it with RDK X3, or plug Raspberry Pi Camera Module 3 straight into RDK X3 Module's CAM0.",
        parts: [adapter, brd],
        wires: [toBoard],
      }),
    ]);
  });
});

// Cameras take their 3.3 V through their ribbon, so a camera that is plugged
// in but gets no power is a todo, and one on a powered board is fine.
describe("a camera's power", () => {
  beforeAll(removeTestPorts);
  afterAll(installTestPorts);

  const CAMERAS: [string, string, string][] = [
    ["pi-camera-module-3", "cam", "rdk-x3-module:cam0"],
    ["rdk-x5-camera-rs800w", "cam", "rdk-x5:cam1"],
    ["rdk-x3-camera-rs400w", "cam", "rdk-x3:cam"],
    ["rdk-x3-camera-rs800w", "cam", "rdk-x3:cam"],
    ["rdk-stereo-camera", "j1", "rdk-x5:cam1"],
  ];

  it("every camera's 3.3 V line is required", () => {
    for (const [type, port] of CAMERAS) {
      const def = getPart(type)!;
      const line = resolvePins(def, defaultSettings(def)).find(
        (p) => p.port?.id === port && p.port.line === "3v3",
      );
      expect(line?.required, type).toBe(true);
    }
  });

  it("a camera on a powered board gets no todo", () => {
    for (const [type, port, at] of CAMERAS) {
      const [board, boardPort] = at.split(":");
      const b = builder();
      const brd = b.add(board);
      const cam = b.add(type);
      b.cable([cam, port], [brd, boardPort]);
      if (type === "rdk-stereo-camera") b.cable([cam, "j2"], [brd, "cam2"]);
      expect(runChecks(b.design), type).toEqual([]);
    }
  });

  it("a camera on a board with no power points to the board", () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5", { usb: false });
    const cam = b.add("pi-camera-module-3");
    b.cable([cam, "cam"], [pi, "cam0"]);
    const ws = runChecks(b.design);
    expect(ws.map((w) => [w.rule, w.parts, w.what]).sort()).toEqual(
      [
        ["unfinished", [pi], "Raspberry Pi 5 has no power."],
        ["unfinished", [cam], "Raspberry Pi Camera Module 3 has no power."],
      ].sort(),
    );
    expect(ws.find((w) => w.parts[0] === cam)?.fix).toBe(
      "Power Raspberry Pi 5 first, since Camera connector gets its power from it.",
    );
  });

  it("two cameras cabled to each other each get one todo that points to a board", () => {
    const b = builder();
    const a = b.add("pi-camera-module-3");
    const c = b.add("pi-camera-module-3");
    b.cable([a, "cam"], [c, "cam"]);
    const ws = runChecks(b.design);
    expect(ws.map((w) => [w.rule, w.parts, w.what, w.fix]).sort()).toEqual(
      [
        [
          "unfinished",
          [a],
          "Raspberry Pi Camera Module 3 has no power.",
          "Plug Camera connector into a board's 15-pin CSI camera connector.",
        ],
        [
          "unfinished",
          [c],
          "Raspberry Pi Camera Module 3 2 has no power.",
          "Plug Camera connector into a board's 15-pin CSI camera connector.",
        ],
      ].sort(),
    );
  });
});

describe("RDK X5 Power Adapter", () => {
  beforeAll(removeTestPorts);
  afterAll(installTestPorts);

  const rows = (d: ReturnType<typeof builder>["design"]) =>
    partsList(d).rows.map((r) => [r.kind, r.type, r.unit]);

  // Spec success test 1.
  it("an RDK X5 with its camera on CAM1 and the adapter in its USB-C port gives no warnings, powered through the cable", () => {
    for (const usb of [true, false]) {
      const b = builder();
      const x5 = b.add("rdk-x5", { usb });
      const cam = b.add("rdk-x5-camera-rs800w");
      const adapter = b.add("rdk-x5-power-adapter");
      b.cable([cam, "cam"], [x5, "cam1"]);
      const power = b.cable([adapter, "usb"], [x5, "usb"]);
      expect(runChecks(b.design), `usb=${usb}`).toEqual([]);

      const nets = buildNets(b.design);
      const state = analyzePower(b.design, nets);
      expect(state.poweredParts.has(x5), `usb=${usb}`).toBe(true);
      expect(state.poweredParts.has(cam), `usb=${usb}`).toBe(true);
      // The adapter's VBUS is on the X5's 5V net (VBUS and header pins 2
      // and 4), through the cable, and is a live source there.
      const five = nets.find((n) =>
        n.pins.some((p) => p.ref.part === x5 && p.def.id === "usb-vbus"),
      )!;
      expect(
        five.pins.map((p) => [p.ref.part, p.def.id]).sort(),
        `usb=${usb}`,
      ).toEqual(
        [
          [x5, "pin2"],
          [x5, "pin4"],
          [x5, "usb-vbus"],
          [adapter, "usb-vbus"],
        ].sort(),
      );
      expect(five.wireIds, `usb=${usb}`).toEqual([power]);
      const volts = state.netVolts.get(five.id)!;
      expect(
        volts.sources.map((p) => [p.ref.part, p.def.id]),
        `usb=${usb}`,
      ).toContainEqual([adapter, "usb-vbus"]);
      expect(volts.maxVolts, `usb=${usb}`).toBe(5.1);

      // Both cables ship with their parts, so only the three parts are listed.
      expect(rows(b.design), `usb=${usb}`).toEqual([
        ["part", "rdk-x5", 139],
        ["part", "rdk-x5-camera-rs800w", 23],
        ["part", "rdk-x5-power-adapter", 7],
      ]);
    }
  });

  it("with the USB setting off and no adapter, the X5 has no power", () => {
    const b = builder();
    const x5 = b.add("rdk-x5", { usb: false });
    const ws = runChecks(b.design);
    expect(ws).toEqual([
      expect.objectContaining({ rule: "unfinished", parts: [x5] }),
    ]);
  });

  // Ruling R19: a USB-C cable fits any two USB-C ports, but two boards' power
  // sockets joined by one power nothing.
  it("a cable between two boards' USB-C power ports warns that both are power inputs", () => {
    const cases: [string, string, string][] = [
      [
        "raspberry-pi-5",
        "rdk-x5",
        "Raspberry Pi 5 USB-C power and RDK X5 USB-C power are both power inputs.",
      ],
      [
        "rdk-x5",
        "rdk-x3",
        "RDK X5 USB-C power and RDK X3 USB-C power are both power inputs.",
      ],
    ];
    for (const [one, two, what] of cases) {
      for (const usb of [true, false]) {
        const tag = `${one} ↔ ${two} usb=${usb}`;
        const b = builder();
        const a = b.add(one, { usb });
        const c = b.add(two, { usb });
        const id = b.cable([a, "usb"], [c, "usb"]);
        const want = {
          id: `plug-fit:${id}`,
          rule: "plug-fit",
          severity: "problem",
          what,
          why: "Neither one supplies power, so connecting them powers nothing and may let one board back-feed the other.",
          fix: "Plug a power supply, such as the RDK X5 Power Adapter, into one of them instead.",
          parts: [a, c],
          wires: [id],
          estimate: false,
        };
        expect(plugFit(b.design), tag).toEqual([want]);
        // The cable carries no power, so it's one mistake, one warning, and
        // a board that isn't powered by USB gets nothing from the other.
        if (usb) expect(runChecks(b.design), tag).toEqual([want]);
        const nets = buildNets(b.design);
        const vbusNet = (part: string) =>
          nets.find((n) =>
            n.pins.some((p) => p.ref.part === part && p.def.id === "usb-vbus"),
          );
        expect(vbusNet(a), tag).toBeUndefined();
        expect(vbusNet(c), tag).toBeUndefined();
        const gnd = nets.find((n) =>
          n.pins.some((p) => p.ref.part === a && p.def.id === "usb-gnd"),
        )!;
        expect(
          gnd.pins.some((p) => p.ref.part === c && p.def.id === "usb-gnd"),
          tag,
        ).toBe(true);
        const state = analyzePower(b.design, nets);
        expect(state.poweredParts.has(a), tag).toBe(usb);
        expect(state.poweredParts.has(c), tag).toBe(usb);
      }
    }
  });

  it("a cable from the adapter to a board's power port is not two power inputs", () => {
    for (const board of ["raspberry-pi-5", "rdk-x3", "rdk-x5"]) {
      const b = builder();
      const brd = b.add(board);
      const adapter = b.add("rdk-x5-power-adapter");
      b.cable([brd, "usb"], [adapter, "usb"]);
      expect(plugFit(b.design), board).toEqual([]);
    }
  });

  // Spec success test 2, the real version of last round's Review Focus 5:
  // the S100's DC jack takes a 6.0 × 2.5 mm barrel plug, not USB-C.
  it("the X5 Power Adapter into the S100's DC jack doesn't fit", () => {
    for (const supply of [true, false]) {
      const tag = `supply=${supply}`;
      const b = builder();
      const adapter = b.add("rdk-x5-power-adapter");
      const s100 = b.add("rdk-s100", { supply });
      const id = b.cable([adapter, "usb"], [s100, "jack"]);
      const want = {
        id: `plug-fit:${id}`,
        rule: "plug-fit",
        severity: "problem",
        what: "RDK X5 Power Adapter USB-C and RDK S100 DC jack don't take the same plug.",
        why: "A USB-C port can't connect to a 6.0 × 2.5 mm DC barrel jack.",
        fix: "Plug it into a USB-C port instead, like Raspberry Pi 5's USB-C power.",
        parts: [adapter, s100],
        wires: [id],
        estimate: false,
      };
      expect(plugFit(b.design), tag).toEqual([want]);
      // The plug doesn't fit, so nothing flows: the adapter's 5 V never
      // reaches the S100's 12–20 V input.
      const nets = buildNets(b.design);
      expect(
        nets.some((n) =>
          n.pins.some((p) => p.ref.part === s100 && p.def.id === "dc-in"),
        ),
        tag,
      ).toBe(false);
      expect(analyzePower(b.design, nets).poweredParts.has(s100), tag).toBe(
        supply,
      );
    }
    // And no wire: the adapter's VBUS is a line inside its USB-C plug.
    let d = newDesign();
    const a = addPart(d, "rdk-x5-power-adapter", { x: 0, y: 0 });
    d = a.design;
    const s = addPart(d, "rdk-s100", { x: 400, y: 0 });
    d = s.design;
    expect(
      addWire(
        d,
        { part: a.partId!, pin: "usb-vbus" },
        { part: s.partId!, pin: "dc-in" },
      ).wireId,
    ).toBeNull();
  });

  // The nearest real case: the adapter in every catalog USB-C power port. Its
  // 5 V (up to 5.1 V) and 5 A suit them all, so there is no warning.
  it("the adapter suits every catalog USB-C power port", () => {
    const usbParts = CATALOG.filter(
      (p) =>
        p.id !== "rdk-x5-power-adapter" &&
        p.ports?.some((q) => q.type === "usb-c"),
    ).map((p) => p.id);
    expect(usbParts.sort()).toEqual(["micro-oled-hdmi-kit", "raspberry-pi-4", "raspberry-pi-5", "rdk-x3", "rdk-x5"]);
    for (const id of usbParts) {
      for (const usb of [true, false]) {
        const b = builder();
        const board = b.add(id, id === "micro-oled-hdmi-kit" ? {} : { usb });
        const adapter = b.add("rdk-x5-power-adapter");
        b.cable([adapter, "usb"], [board, "usb"]);
        // The HUD kit (R201) also needs its picture: a Raspberry Pi 5's HDMI0.
        if (id === "micro-oled-hdmi-kit") b.cable([b.add("raspberry-pi-5"), "hdmi0"], [board, "hdmi"]);
        expect(runChecks(b.design), `${id} usb=${usb}`).toEqual([]);
        const state = analyzePower(b.design, buildNets(b.design));
        expect(state.poweredParts.has(board), `${id} usb=${usb}`).toBe(true);
      }
    }
  });

  // Review Focus 5's warning itself, on a stand-in board whose USB-C input
  // takes 12–20 V like the S100's DC jack: one warning, naming the adapter
  // and its port.
  it("on a 12–20 V USB-C input the adapter gives exactly one warning naming it and its port", () => {
    const SRC = "https://example.com/test-fixture";
    const HIGH_IN: PartDef = {
      id: "test-12v-board",
      name: "Test 12 V board",
      category: "Boards",
      description: "Test fixture: a 12–20 V USB-C input.",
      keywords: [],
      priceUsd: 0,
      sources: [SRC],
      pins: [
        {
          id: "usb-vbus",
          label: "USB-C VBUS",
          kind: "power-in",
          group: "port",
          side: "bottom",
          port: { id: "usb", line: "vbus" },
          minInVolts: { value: 12, source: SRC },
          maxInVolts: { value: 20, source: SRC },
          drawMa: { value: 1000, source: SRC },
          powersPart: true,
        },
        {
          id: "usb-gnd",
          label: "USB-C GND",
          kind: "ground",
          group: "port",
          side: "bottom",
          port: { id: "usb", line: "gnd" },
        },
      ],
      ports: [{ id: "usb", label: "DC in", type: "usb-c" }],
    };
    setTestParts([HIGH_IN]);
    try {
      const b = builder();
      const board = b.add("test-12v-board");
      const adapter = b.add("rdk-x5-power-adapter");
      const id = b.cable([adapter, "usb"], [board, "usb"]);
      const ws = runChecks(b.design);
      expect(ws).toHaveLength(1);
      expect(ws[0]).toMatchObject({
        rule: "power-wrong-place",
        severity: "problem",
        what: "RDK X5 Power Adapter's USB-C VBUS gives 5 V, which may be too low for Test 12 V board's USB-C VBUS: it needs at least 12 V.",
        why: "With too little voltage, Test 12 V board may not start, or may reset at random.",
        fix: "Use a supply of 12–20 V instead.",
        parts: [adapter, board],
        wires: [id],
      });
    } finally {
      setTestParts(null);
    }
  });
});

describe("the 12 V Power Supply", () => {
  beforeAll(removeTestPorts);
  afterAll(installTestPorts);

  const rows = (d: ReturnType<typeof builder>["design"]) =>
    partsList(d).rows.map((r) => [r.kind, r.type, r.unit]);

  // Spec success test 1.
  it("the S100 on the 12 V supply by cable has no warnings, with supply off", () => {
    const b = builder();
    const s100 = b.add("rdk-s100", { supply: false });
    const psu = b.add("dc-power-supply-12v");
    const power = b.cable([psu, "dc"], [s100, "jack"]);
    expect(runChecks(b.design)).toEqual([]);

    const nets = buildNets(b.design);
    const state = analyzePower(b.design, nets);
    expect(state.poweredParts.has(s100)).toBe(true);
    // The supply's + reaches DC+ through the cable and the jack's tie, and
    // is the live source there.
    const plus = nets.find((n) =>
      n.pins.some((p) => p.ref.part === s100 && p.def.id === "dc-in"),
    )!;
    expect(plus.pins.map((p) => [p.ref.part, p.def.id]).sort()).toEqual(
      [
        [s100, "dc-in"],
        [s100, "jack-vplus"],
        [psu, "dc-vplus"],
      ].sort(),
    );
    expect(plus.wireIds).toEqual([power]);
    const volts = state.netVolts.get(plus.id)!;
    expect(volts.sources.map((p) => [p.ref.part, p.def.id])).toEqual([
      [psu, "dc-vplus"],
    ]);
    expect(volts.volts).toBe(12);
    // The board's ground and the supply's are one net.
    const gnd = nets.find((n) =>
      n.pins.some((p) => p.ref.part === s100 && p.def.id === "dc-gnd"),
    )!;
    expect(
      gnd.pins.some((p) => p.ref.part === psu && p.def.id === "dc-gnd"),
    ).toBe(true);

    // The lead comes with the supply, and the supply with the S100 kit.
    expect(rows(b.design)).toEqual([
      ["part", "rdk-s100", 600],
      ["part", "dc-power-supply-12v", 0],
    ]);
  });

  it("with supply off and nothing in its jack, the S100 has no power", () => {
    const b = builder();
    const s100 = b.add("rdk-s100", { supply: false });
    const state = analyzePower(b.design, buildNets(b.design));
    expect(state.poweredParts.has(s100)).toBe(false);
  });

  it("a cable between two S100 DC jacks warns that both are power inputs and names the supply", () => {
    const b = builder();
    const one = b.add("rdk-s100");
    const two = b.add("rdk-s100", { supply: false });
    const id = b.cable([one, "jack"], [two, "jack"]);
    expect(plugFit(b.design)).toEqual([
      expect.objectContaining({
        id: `plug-fit:${id}`,
        what: "RDK S100 DC jack and RDK S100 2 DC jack are both power inputs.",
        fix: "Plug a power supply, such as the 12 V Power Supply, into one of them instead.",
      }),
    ]);
    // Only the grounds are joined: the second board gets no power.
    const state = analyzePower(b.design, buildNets(b.design));
    expect(state.poweredParts.has(two)).toBe(false);
  });

  it("the supply fits nothing but a DC jack of its size", () => {
    for (const [board, port] of [
      ["rdk-x5", "usb"],
      ["raspberry-pi-5", "usb"],
      ["rdk-x3", "usb"],
    ]) {
      const b = builder();
      const brd = b.add(board);
      const psu = b.add("dc-power-supply-12v");
      b.cable([psu, "dc"], [brd, port]);
      expect(plugFit(b.design), board).toEqual([
        expect.objectContaining({
          why: "A 6.0 × 2.5 mm DC barrel jack can't connect to a USB-C port.",
        }),
      ]);
    }
  });
});

describe("RDK X5 PoE Module", () => {
  beforeAll(removeTestPorts);
  afterAll(installTestPorts);

  it("on the X5's PoE header, wired to its 5V and GND pins, it powers the X5 with no warnings", () => {
    for (const usb of [true, false]) {
      const b = builder();
      const x5 = b.add("rdk-x5", { usb });
      const poe = b.add("rdk-x5-poe-module");
      b.cable([poe, "poe"], [x5, "poe"]);
      b.wire([poe, "5v"], [x5, "pin2"]);
      b.wire([poe, "gnd"], [x5, "pin6"]);
      expect(runChecks(b.design), `usb=${usb}`).toEqual([]);
      const state = analyzePower(b.design, buildNets(b.design));
      expect(state.poweredParts.has(x5), `usb=${usb}`).toBe(true);
      // The mount comes with the module.
      expect(
        partsList(b.design).rows.map((r) => [r.kind, r.type, r.unit]),
        `usb=${usb}`,
      ).toEqual([
        ["part", "rdk-x5", 139],
        ["part", "rdk-x5-poe-module", 20],
      ]);
    }
  });

  it("off the PoE header it is unfinished", () => {
    const b = builder();
    const x5 = b.add("rdk-x5");
    const poe = b.add("rdk-x5-poe-module");
    b.wire([poe, "5v"], [x5, "pin2"]);
    b.wire([poe, "gnd"], [x5, "pin6"]);
    expect(runChecks(b.design)).toEqual([
      expect.objectContaining({
        rule: "unfinished",
        severity: "todo",
        what: "RDK X5 PoE Module PoE isn't connected yet.",
        parts: [poe],
      }),
    ]);
  });

  // A fix that says "power it from its own …" names a battery to wire up. The
  // adapter's 5 V is inside its USB-C plug, and the PoE module only works on
  // an X5's PoE header, so neither is one.
  it("neither the adapter nor the PoE module is offered as a battery", () => {
    const SRC = "https://example.com/test-fixture";
    const names = batteryNames(
      { value: 4.8, source: SRC },
      { value: 6, source: SRC },
      2500,
    );
    expect(names).not.toContain("RDK X5 Power Adapter");
    expect(names).not.toContain("RDK X5 PoE Module");
    expect(batteryNames(undefined, undefined, 0)).toEqual([
      "4×AA battery pack",
      "6×AA battery pack",
      "9 V battery",
      "1S LiPo battery 3.7 V",
      "2S LiPo battery",
      "3S LiPo battery",
    ]);
  });

  it("its header fits no other socket", () => {
    const b = builder();
    const x5 = b.add("rdk-x5");
    const poe = b.add("rdk-x5-poe-module");
    b.cable([poe, "poe"], [x5, "usb"]);
    const ws = plugFit(b.design);
    expect(ws).toHaveLength(1);
    expect(ws[0].why).toBe("A PoE header can't connect to a USB-C port.");
  });
});

describe("STS3215 bus servos on the Bus Servo Adapter (A)", () => {
  // The real cable types, plus a supply strong enough for three servos.
  beforeAll(() => {
    removeTestPorts();
    setTestParts([TEST_BENCH_SUPPLY]);
  });
  afterAll(installTestPorts);

  const SERVO = "sts3215";
  const ADAPTER = "bus-servo-adapter";

  /**
   * An ESP32 drives the adapter over its UART pins; `supply` (+ and −) feeds
   * the adapter's screw terminal; `count` servos hang off Servo 1, each next
   * one on the previous servo's Bus 2. The last servo is plugged in by its
   * Bus 2, so both sockets are exercised.
   */
  function chain(count: number, supply: string, settings = {}) {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const adapter = b.add(ADAPTER, settings);
    const bat = b.add(supply);
    b.wire([esp, "gpio1"], [adapter, "tx"]);
    b.wire([esp, "gpio3"], [adapter, "rx"]);
    b.wire([esp, "gnd1"], [adapter, "gnd"]);
    b.wire([bat, "plus"], [adapter, "dc-plus"]);
    b.wire([bat, "minus"], [adapter, "dc-minus"]);
    const servos: string[] = [];
    const cables: string[] = [];
    let from: [string, string] = [adapter, "servo1"];
    for (let i = 0; i < count; i++) {
      const s = b.add(SERVO);
      const last = i === count - 1 && count > 1;
      cables.push(b.cable(from, [s, last ? "bus2" : "bus1"]));
      servos.push(s);
      from = [s, "bus2"];
    }
    return { b, esp, adapter, bat, servos, cables };
  }

  // The arm's makers' own supply for the set (rulings R157).
  describe("a kit's own supply: six STS3215s on one 12 V 5 A supply", () => {
    const KIT = "power-supply-12v-5a";
    const current = (b: { design: Parameters<typeof runChecks>[0] }) => runChecks(b.design).filter((x) => x.rule === "too-much-current");

    it("the servo carries the makers' figure, from their page", () => {
      const kit = getPart(SERVO)!.kitSupply!;
      expect(kit).toEqual({
        count: 6,
        volts: { value: 12, source: "https://github.com/TheRobotStudio/SO-ARM100" },
        minMa: { value: 5000, source: "https://github.com/TheRobotStudio/SO-ARM100" },
      });
      expect(getPart(SERVO)!.sources).toContain(kit.volts.source);
      // Their stall currents alone would be over three times the supply.
      expect(6 * 2700).toBeGreaterThan(3 * 5000);
    });

    it("one to six servos on it raise nothing, and every part is clean", () => {
      for (const n of [1, 2, 6]) {
        const { b } = chain(n, KIT);
        expect(runChecks(b.design), `${n} servos`).toEqual([]);
      }
    });

    it("a seventh servo is over: the sum counts again", () => {
      const { b } = chain(7, KIT);
      const [w] = current(b);
      expect(w).toMatchObject({ severity: "problem" });
      expect(`${w.what} ${w.why} ${w.fix}`).toMatch(/18[.,]9 A|18,?900 mA/);
    });

    it("six servos on a supply that isn't the makers' are over, as before", () => {
      // A 2S LiPo gives 5 A too, but at 7.4 V: not the supply the makers name.
      expect(current(chain(6, "lipo-2s").b)).toHaveLength(1);
    });

    it("a bigger 12 V supply is the makers' \"5A+\" too", () => {
      // The bench supply: 12 V, 10 A, still under the six stall currents (16.2 A).
      expect(current(chain(6, TEST_BENCH_SUPPLY.id).b)).toEqual([]);
      expect(current(chain(7, TEST_BENCH_SUPPLY.id).b)).toHaveLength(1);
    });

    it("anything else sharing the supply and the sum counts again", () => {
      const { b, bat } = chain(6, KIT);
      const driver = b.add("l298n");
      b.wire([bat, "plus"], [driver, "vs"]);
      b.wire([bat, "minus"], [driver, "gnd"]);
      expect(current(b)).toHaveLength(1);
    });

    it("the plug-in supply is never offered where a fix names a battery", () => {
      expect(batteryNames(undefined, undefined, 0)).not.toContain("12 V 5 A Power Supply");
      expect(getPart(KIT)).toMatchObject({ alwaysPowered: true, mains: true });
    });
  });

  // On an Uno: the ESP32 can route serial to any GPIO, so it has no such pin
  // (signal.test.ts covers that).
  it("the adapter's RX on a pin that isn't a serial RX warns", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const adapter = b.add(ADAPTER);
    b.wire([uno, "d1"], [adapter, "tx"]);
    const w = b.wire([uno, "d2"], [adapter, "rx"]);
    b.wire([uno, "gnd1"], [adapter, "gnd"]);
    const found = runChecks(b.design).filter(
      (x) => x.rule === "pin-capability",
    );
    expect(found).toEqual([
      expect.objectContaining({
        what: "Bus Servo Adapter (A)'s RX is on Arduino Uno R3's D2, which isn't a serial RX pin.",
        why: "Bus Servo Adapter (A) sends serial data on RX, and D2 can't receive it.",
        fix: "Move the wire to a serial RX pin: D0.",
        parts: [adapter, uno],
        wires: [w],
      }),
    ]);
  });

  it("three servos on a 2S LiPo: one too-much-current warning, counting each servo's stall once", () => {
    const { b, bat, adapter, servos, cables } = chain(3, "lipo-2s");
    const ws = runChecks(b.design);
    expect(ws).toEqual([
      expect.objectContaining({
        rule: "too-much-current",
        severity: "problem",
        what: "3 parts on 2S LiPo battery's + can draw up to 8,100 mA together, more than it can supply.",
        why: "2S LiPo battery's + can supply about 5,000 mA, and drawing more may make parts reset or damage 2S LiPo battery.",
        fix: "Wire Bus Servo Adapter (A)'s DC+ and DC− to a supply that can give at least 8,100 mA; these 3 parts get their power through DC+.",
        parts: [bat, ...servos, adapter],
        estimate: true,
      }),
    ]);
    for (const c of cables) expect(ws[0].wires).toContain(c);

    // Every servo is powered through the chain.
    const state = analyzePower(b.design, buildNets(b.design));
    for (const s of servos) expect(state.poweredParts.has(s), s).toBe(true);
  });

  it("three servos on a supply that can give their stall current: no warnings", () => {
    const { b } = chain(3, TEST_BENCH_SUPPLY.id);
    expect(runChecks(b.design)).toEqual([]);
  });

  it("one servo on a 2S LiPo: no warnings, and its cable comes in its box", () => {
    const { b } = chain(1, "lipo-2s");
    expect(runChecks(b.design)).toEqual([]);
    expect(
      partsList(b.design).rows.map((r) => [r.kind, r.type, r.unit]),
    ).toEqual([
      ["part", "esp32-devkitc", 10],
      ["part", SERVO, 22],
      ["part", ADAPTER, 5],
      ["part", "lipo-2s", 12],
    ]);
  });

  it("a servo with nothing plugged in has one todo: it needs power", () => {
    const b = builder();
    const s = b.add(SERVO);
    expect(runChecks(b.design)).toEqual([
      expect.objectContaining({
        rule: "unfinished",
        severity: "todo",
        what: "STS3215 bus servo has no power.",
        fix: "Plug Bus 1 or Bus 2 into a Bus Servo Adapter (A), or into the free socket of an STS3215 bus servo that has power.",
        parts: [s],
      }),
    ]);
  });

  it("two servos joined to each other carry no power and aren't two power inputs", () => {
    const b = builder();
    const a = b.add(SERVO);
    const c = b.add(SERVO);
    b.cable([a, "bus2"], [c, "bus1"]);
    const ws = runChecks(b.design);
    // Each is pointed at its free socket.
    expect(ws.map((w) => [w.rule, w.parts, w.what, w.fix]).sort()).toEqual(
      [
        [
          "unfinished",
          [a],
          "STS3215 bus servo has no power.",
          "Plug Bus 1 into a Bus Servo Adapter (A), or into the free socket of an STS3215 bus servo that has power.",
        ],
        [
          "unfinished",
          [c],
          "STS3215 bus servo 2 has no power.",
          "Plug Bus 2 into a Bus Servo Adapter (A), or into the free socket of an STS3215 bus servo that has power.",
        ],
      ].sort(),
    );
  });

  it("an adapter with no supply on its terminal asks for one", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const adapter = b.add(ADAPTER);
    b.wire([esp, "gpio1"], [adapter, "tx"]);
    b.wire([esp, "gpio3"], [adapter, "rx"]);
    b.wire([esp, "gnd1"], [adapter, "gnd"]);
    expect(runChecks(b.design)).toEqual([
      expect.objectContaining({
        rule: "unfinished",
        what: "Bus Servo Adapter (A) still needs: DC+.",
        parts: [adapter],
      }),
    ]);
  });

  // On an Uno, for the same reason as the RX test above.
  it("the adapter's TX on a board pin with no serial TX is a pin-capability warning", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const adapter = b.add(ADAPTER);
    b.wire([uno, "d4"], [adapter, "tx"]);
    expect(
      runChecks(b.design)
        .filter((w) => w.rule === "pin-capability")
        .map((w) => w.what),
    ).toEqual([
      "Bus Servo Adapter (A)'s TX is on Arduino Uno R3's D4, which has no serial TX.",
    ]);
  });

  it("an Arduino Uno's 5 V TX is fine on the adapter's TX", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const adapter = b.add(ADAPTER);
    b.wire([uno, "d1"], [adapter, "tx"]);
    expect(
      runChecks(b.design).filter((w) => w.rule === "voltage-mismatch"),
    ).toEqual([]);
  });

  it("with the jumper on B, TX and RX aren't connected", () => {
    const b = builder();
    b.add(ADAPTER, { jumper: "b" });
    // Nothing asks for TX and RX.
    expect(runChecks(b.design).map((w) => w.what)).toEqual([
      "Bus Servo Adapter (A) still needs: DC+, DC−.",
    ]);
    const { b: wired } = chain(1, "lipo-2s", { jumper: "b" });
    expect(
      runChecks(wired.design)
        .filter((w) => w.rule === "pin-capability")
        .map((w) => w.what)
        .sort(),
    ).toEqual([
      "RX on Bus Servo Adapter (A) isn't connected while “Jumper” is set to “B: USB ~ SERVO”.",
      "TX on Bus Servo Adapter (A) isn't connected while “Jumper” is set to “B: USB ~ SERVO”.",
    ]);
    // Jumper caps, not a switch.
    expect(
      new Set(
        runChecks(wired.design)
          .filter((w) => w.rule === "pin-capability")
          .map((w) => w.fix),
      ),
    ).toEqual(
      new Set([
        "Set “Jumper” to “A: UART ~ SERVO” in the part's settings and move the jumper caps to match, or remove this wire.",
      ]),
    );
  });

  it("one servo on a 6×AA pack: the fix moves the adapter's DC+ to a pack that can power it", () => {
    const { b } = chain(1, "aa-pack-6");
    const ws = runChecks(b.design).filter((w) => w.rule === "too-much-current");
    expect(ws.map((w) => w.fix)).toEqual([
      "Wire Bus Servo Adapter (A)'s DC+ and DC− to a 2S LiPo battery instead; STS3215 bus servo gets its power through DC+.",
    ]);
  });

  it("two servos on a 2S LiPo: the fix names both and the current they need", () => {
    const { b } = chain(2, "lipo-2s");
    expect(
      runChecks(b.design)
        .filter((w) => w.rule === "too-much-current")
        .map((w) => w.fix),
    ).toEqual([
      "Wire Bus Servo Adapter (A)'s DC+ and DC− to a supply that can give at least 5,400 mA; STS3215 bus servo and STS3215 bus servo 2 get their power through DC+.",
    ]);
  });

  it("servos on an adapter with no supply are told to power the adapter first", () => {
    const b = builder();
    const adapter = b.add(ADAPTER);
    const s1 = b.add(SERVO);
    const s2 = b.add(SERVO);
    b.cable([adapter, "servo1"], [s1, "bus1"]);
    b.cable([s1, "bus2"], [s2, "bus1"]);
    const ws = runChecks(b.design);
    expect(ws.map((w) => [w.parts, w.what, w.fix]).sort()).toEqual(
      [
        [
          [adapter],
          "Bus Servo Adapter (A) still needs: DC+, DC−, TX, RX.",
          "Wire TX and RX to board pins. A supply in its 5.5 × 2.1 mm DC jack is joined to DC+ and DC−. In Vizio, draw the supply and wire it to DC+ and DC−.",
        ],
        [
          [s1],
          "STS3215 bus servo has no power.",
          "Power Bus Servo Adapter (A) first, since Bus 1 gets its power from it.",
        ],
        [
          [s2],
          "STS3215 bus servo 2 has no power.",
          "Power Bus Servo Adapter (A) first, since Bus 1 gets its power from it.",
        ],
      ].sort(),
    );
  });

  it("with only one of DC+ and DC− wired, the fix names only the other (T4)", () => {
    for (const [wired, missing] of [
      ["dc-plus", "DC−"],
      ["dc-minus", "DC+"],
    ]) {
      const b = builder();
      const adapter = b.add(ADAPTER);
      const pack = b.add("lipo-2s");
      b.wire([pack, wired === "dc-plus" ? "plus" : "minus"], [adapter, wired]);
      const todo = runChecks(b.design).find(
        (w) => w.rule === "unfinished" && w.parts[0] === adapter,
      );
      expect(todo?.fix, wired).toBe(
        `Wire TX and RX to board pins. A supply in its 5.5 × 2.1 mm DC jack is joined to DC+ and DC−. In Vizio, draw the supply and wire it to ${missing}.`,
      );
    }
  });

  it("an adapter with a servo cabled still asks for DC+ and DC−", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const adapter = b.add(ADAPTER);
    const s = b.add(SERVO);
    b.wire([esp, "gpio1"], [adapter, "tx"]);
    b.wire([esp, "gpio3"], [adapter, "rx"]);
    b.cable([adapter, "servo1"], [s, "bus1"]);
    // One mistake, one warning: while DC− is asked for, no missing-ground
    // between the ESP32 and the adapter.
    expect(
      runChecks(b.design)
        .map((w) => [w.rule, w.parts, w.what, w.fix])
        .sort(),
    ).toEqual(
      [
        [
          "unfinished",
          [adapter],
          "Bus Servo Adapter (A) still needs: DC+, DC−.",
          "A supply in its 5.5 × 2.1 mm DC jack is joined to DC+ and DC−. In Vizio, draw the supply and wire it to DC+ and DC−.",
        ],
        [
          "unfinished",
          [s],
          "STS3215 bus servo has no power.",
          "Power Bus Servo Adapter (A) first, since Bus 1 gets its power from it.",
        ],
      ].sort(),
    );
  });

  it("a supply too low for the servos names each servo once", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const adapter = b.add(ADAPTER);
    b.wire([esp, "gpio1"], [adapter, "tx"]);
    b.wire([esp, "gpio3"], [adapter, "rx"]);
    b.wire([esp, "gnd1"], [adapter, "gnd"]);
    b.wire([esp, "3v3"], [adapter, "dc-plus"]);
    const s1 = b.add(SERVO);
    const s2 = b.add(SERVO);
    const s3 = b.add(SERVO);
    b.cable([adapter, "servo1"], [s1, "bus1"]);
    b.cable([s1, "bus2"], [s2, "bus1"]);
    b.cable([s2, "bus2"], [s3, "bus1"]);
    const low = runChecks(b.design).filter(
      (w) => w.rule === "power-wrong-place",
    );
    expect(low.map((w) => w.what)).toEqual([
      "ESP32 DevKitC's 3V3 gives 3.3 V, which may be too low for STS3215 bus servo's Bus 1 Vcc, STS3215 bus servo 2's Bus 1 Vcc and STS3215 bus servo 3's Bus 1 Vcc: they need at least 4 V.",
    ]);
  });

  it("a servo cable into a USB-C port doesn't fit", () => {
    const b = builder();
    const s = b.add(SERVO);
    const x5 = b.add("rdk-x5");
    b.cable([s, "bus1"], [x5, "usb"]);
    expect(plugFit(b.design).map((w) => w.why)).toEqual([
      "A 3-pin bus servo connector can't connect to a USB-C port.",
    ]);
  });
});

describe("the RDK S100 Camera Expansion Board", () => {
  // Real parts and cables only: the IMX219 and the D457 stand for the two
  // kinds of camera. (The S100's 12 V budget needs more than 700 mA, which
  // three D457s give.)
  beforeAll(removeTestPorts);
  afterAll(installTestPorts);

  const BOARD = "rdk-s100-camera-board";
  const IMX219 = "yahboom-imx219-camera";
  const D457 = "realsense-d457";

  function mounted() {
    const b = builder();
    const s100 = b.add("rdk-s100");
    const board = b.add(BOARD);
    const mount = b.cable([board, "j25"], [s100, "j25"]);
    return { b, s100, board, mount };
  }

  it("camera board on the S100 alone: no warnings", () => {
    const { b, board } = mounted();
    expect(runChecks(b.design)).toEqual([]);
    const state = analyzePower(b.design, buildNets(b.design));
    expect(state.poweredParts.has(board)).toBe(true);
    // The mount comes with the board.
    expect(
      partsList(b.design).rows.map((r) => [r.kind, r.type, r.unit]),
    ).toEqual([
      ["part", "rdk-s100", 600],
      ["part", BOARD, 50],
    ]);
  });

  // Review Focus 3.
  it("camera board not on an S100: one todo", () => {
    const b = builder();
    const board = b.add(BOARD);
    expect(runChecks(b.design)).toEqual([
      {
        id: `unfinished:${[board, "j25"].sort().join(",")}`,
        rule: "unfinished",
        severity: "todo",
        what: "RDK S100 Camera Expansion Board S100 connector (J2000) isn't connected yet.",
        why: "RDK S100 Camera Expansion Board won't work until a cable is plugged into S100 connector (J2000).",
        fix: "Plug S100 connector (J2000) into an RDK S100's 100-pin camera expansion connector.",
        parts: [board],
        wires: [],
        estimate: false,
      },
    ]);
  });

  // Review Focus 3: the board's own todo, plus the camera's one todo that
  // points to it, as for a camera on the RDK X3 Camera Adapter with its
  // 24PIN unplugged. Never "no problems".
  it("a camera on an unmounted camera board: one todo per part, the camera's pointing to J2000", () => {
    for (const [type, port] of [
      [IMX219, "cam0"],
      [D457, "gmsl1"],
    ]) {
      const b = builder();
      const board = b.add(BOARD);
      const cam = b.add(type);
      const camPort = getPart(type)!.ports![0];
      b.cable([cam, camPort.id], [board, port]);
      const ws = runChecks(b.design);
      expect(
        ws.every((w) => w.severity === "todo"),
        type,
      ).toBe(true);
      expect(ws.map((w) => [w.parts, w.what]).sort(), type).toEqual(
        [
          [
            [board],
            "RDK S100 Camera Expansion Board S100 connector (J2000) isn't connected yet.",
          ],
          [[cam], `${getPart(type)!.name} has no power.`],
        ].sort(),
      );
      expect(ws.find((w) => w.parts[0] === cam)?.fix, type).toBe(
        `Connect RDK S100 Camera Expansion Board's S100 connector (J2000) first, since ${camPort.label} gets its power through it.`,
      );
    }
  });

  it("a MIPI and a GMSL camera on the mounted board: no warnings", () => {
    const { b, board } = mounted();
    const mipi = b.add(IMX219);
    const gmsl = b.add(D457);
    b.cable([mipi, "cam"], [board, "cam1"]);
    b.cable([gmsl, "gmsl"], [board, "gmsl3"]);
    expect(runChecks(b.design)).toEqual([]);
    const state = analyzePower(b.design, buildNets(b.design));
    for (const p of [mipi, gmsl]) expect(state.poweredParts.has(p)).toBe(true);
  });

  // Spec success test 4: three D457s (300 mA each) are 900 mA, over the
  // board's 700 mA from J25.
  function overBudget() {
    const m = mounted();
    const cams = [1, 2, 3].map((n) => {
      const cam = m.b.add(D457);
      m.b.cable([cam, "gmsl"], [m.board, `gmsl${n}`]);
      return cam;
    });
    return { ...m, cams };
  }

  it("GMSL draw over 700 mA with no jack supply: one too-much-current warning with the exact fix text", () => {
    const { b, board, cams } = overBudget();
    expect(runChecks(b.design)).toEqual([
      expect.objectContaining({
        rule: "too-much-current",
        severity: "problem",
        what: "3 parts on RDK S100 Camera Expansion Board's GMSL 12 V feed can draw up to 900 mA together, more than it can supply.",
        why: "RDK S100 Camera Expansion Board's GMSL 12 V feed can supply only 700 mA, and drawing more can make parts reset or damage RDK S100 Camera Expansion Board.",
        fix: "Plug a 12 V supply into RDK S100 Camera Expansion Board's DC jack.",
        parts: [board, ...cams],
        estimate: false,
      }),
    ]);
  });

  it("the same with a supply in the jack: no warnings", () => {
    const { b, board } = overBudget();
    const psu = b.add("dc-power-supply-12v");
    b.cable([psu, "dc"], [board, "jack"]);
    expect(runChecks(b.design)).toEqual([]);
  });

  // A lead from the S100's own DC jack into the board's jack gives the board
  // nothing: both jacks take power. The GMSL cameras stay on J25's 12 V, so
  // they never get "Power RDK S100 first".
  it("a lead between the S100's DC jack and the board's DC jack: one plug-fit warning, and the GMSL stays fed from J25", () => {
    const { b, s100, board } = mounted();
    const cam = b.add(D457);
    b.cable([cam, "gmsl"], [board, "gmsl1"]);
    const lead = b.cable([s100, "jack"], [board, "jack"]);
    expect(runChecks(b.design)).toEqual([
      {
        id: `plug-fit:${lead}`,
        rule: "plug-fit",
        severity: "problem",
        what: "RDK S100 DC jack and RDK S100 Camera Expansion Board DC jack are both power inputs.",
        why: "Neither one supplies power, so connecting them powers nothing and may let one board back-feed the other.",
        fix: "Plug a power supply, such as the 12 V Power Supply, into one of them instead.",
        parts: [s100, board],
        wires: [lead],
        estimate: false,
      },
    ]);
    const nets = buildNets(b.design);
    const state = analyzePower(b.design, nets);
    expect(state.poweredParts.has(cam)).toBe(true);
    const gmsl = nets.find((n) =>
      n.pins.some((p) => p.ref.part === cam && p.def.id === "gmsl-12v"),
    )!;
    expect(
      state.netVolts.get(gmsl.id)!.sources.map((p) => [p.ref.part, p.def.id]),
    ).toEqual([[board, "gmsl1-12v"]]);
    // Only the grounds are joined: the S100's DC+ isn't on the GMSL 12 V.
    expect(
      gmsl.pins.some((p) => p.ref.part === s100 && p.def.id === "dc-in"),
    ).toBe(false);
  });

  // The board's free DC jack fits the S100 jack's plug size, but both take
  // power, so a jack-to-jack lead is no fix: J2000 belongs on J25.
  it("the S100's DC jack into the board's J2000 names J25, not the board's DC jack", () => {
    const b = builder();
    const s100 = b.add("rdk-s100");
    const board = b.add(BOARD);
    const lead = b.cable([s100, "jack"], [board, "j25"]);
    const [w] = plugFit(b.design);
    expect(w).toMatchObject({
      what: "RDK S100 DC jack and RDK S100 Camera Expansion Board S100 connector (J2000) don't take the same plug.",
      fix: "Plug it into a 100-pin camera expansion connector instead, like RDK S100's Camera connector (J25).",
      wires: [lead],
    });
  });

  it("a supply in the board's jack still takes the GMSL feed over from J25", () => {
    const { b, board } = mounted();
    const cam = b.add(D457);
    b.cable([cam, "gmsl"], [board, "gmsl1"]);
    const psu = b.add("dc-power-supply-12v");
    b.cable([psu, "dc"], [board, "jack"]);
    expect(runChecks(b.design)).toEqual([]);
    const nets = buildNets(b.design);
    const state = analyzePower(b.design, nets);
    const gmsl = nets.find((n) =>
      n.pins.some((p) => p.ref.part === cam && p.def.id === "gmsl-12v"),
    )!;
    expect(
      state.netVolts.get(gmsl.id)!.sources.map((p) => [p.ref.part, p.def.id]),
    ).toEqual([[psu, "dc-vplus"]]);
  });

  // The shared feed is named for what it is, not for whichever GMSL line
  // comes first: with GMSL 1 empty, the warning is the same.
  it("the over-700 mA warning names the shared GMSL 12 V feed, whichever sockets are used", () => {
    const { b, board } = mounted();
    for (const n of [2, 3, 4]) {
      const cam = b.add(D457);
      b.cable([cam, "gmsl"], [board, `gmsl${n}`]);
    }
    const found = runChecks(b.design);
    expect(found).toHaveLength(1);
    expect(found[0].what).toContain(
      "RDK S100 Camera Expansion Board's GMSL 12 V feed",
    );
  });

  // The hardware page's "a maximum current of 550mA@12V per GMSL camera
  // channel" (`lineMaxMa`), and the supply in the jack's own budget.
  describe("per-socket and supply limits", () => {
    beforeAll(() => setTestParts([TEST_GMSL_CAMERA_600, TEST_12V_SUPPLY_1A]));
    afterAll(() => setTestParts(null));

    for (const jack of [true, false])
      it(`a 600 mA camera on GMSL 2 (${jack ? "supply in the jack" : "fed from J25"}): one too-much-current warning`, () => {
        const { b, board } = mounted();
        const cam = b.add(TEST_GMSL_CAMERA_600.id);
        const lead = b.cable([cam, "gmsl"], [board, "gmsl2"]);
        if (jack) {
          const psu = b.add("dc-power-supply-12v");
          b.cable([psu, "dc"], [board, "jack"]);
        }
        expect(runChecks(b.design)).toEqual([
          {
            id: `too-much-current:${[`${board}:gmsl2-12v`, `${cam}:gmsl-12v`].sort().join(",")}`,
            rule: "too-much-current",
            severity: "problem",
            what: "Test GMSL camera can draw up to 600 mA through RDK S100 Camera Expansion Board's GMSL 2, more than one socket can carry.",
            why: "Each GMSL socket carries at most 550 mA.",
            fix: "Use a GMSL camera that draws 550 mA or less.",
            parts: [cam, board],
            wires: [lead],
            estimate: false,
          },
        ]);
      });

    it("four D457s on a 1,000 mA supply in the jack: one warning naming that supply", () => {
      const { b, board } = mounted();
      const cams = [1, 2, 3, 4].map((n) => {
        const cam = b.add(D457);
        b.cable([cam, "gmsl"], [board, `gmsl${n}`]);
        return cam;
      });
      const psu = b.add(TEST_12V_SUPPLY_1A.id);
      b.cable([psu, "dc"], [board, "jack"]);
      expect(runChecks(b.design)).toEqual([
        expect.objectContaining({
          rule: "too-much-current",
          severity: "problem",
          what: "4 parts on Test 12 V supply's DC+ can draw up to 1,200 mA together, more than it can supply.",
          why: "Test 12 V supply's DC+ can supply only 1,000 mA, and drawing more can make parts reset or damage Test 12 V supply.",
          fix: "Plug a 12 V supply that can give at least 1,200 mA into RDK S100 Camera Expansion Board's DC jack instead.",
          parts: [psu, ...cams, board],
        }),
      ]);
    });
  });

  it("the board fits only the S100's camera connector", () => {
    const b = builder();
    const x5 = b.add("rdk-x5");
    const board = b.add(BOARD);
    b.cable([board, "j25"], [x5, "cam1"]);
    expect(plugFit(b.design).map((w) => w.why)).toEqual([
      "A 100-pin camera expansion connector can't connect to a 22-pin CSI camera connector.",
    ]);
  });

  // Ruling R11 (overturning R5): the board's MIPI sockets are the Pi 5's
  // 22-pin socket numbered from the other end, so a Pi-style camera fits on
  // the Standard–Mini cable.
  it("a Pi-style camera fits the board's 22-pin sockets", () => {
    const { b, board } = mounted();
    const cam = b.add("pi-camera-module-3");
    b.cable([cam, "cam"], [board, "cam0"]);
    expect(runChecks(b.design)).toEqual([]);
    const state = analyzePower(b.design, buildNets(b.design));
    expect(state.poweredParts.has(cam)).toBe(true);
  });
});

describe("the IMX219 and the RealSense D457 on the S100 camera board", () => {
  beforeAll(removeTestPorts);
  afterAll(installTestPorts);

  const BOARD = "rdk-s100-camera-board";
  const IMX219 = "yahboom-imx219-camera";
  const D457 = "realsense-d457";

  const rows = (d: ReturnType<typeof builder>["design"]) =>
    partsList(d).rows.map((r) => [r.kind, r.type, r.unit]);

  /** The S100 on the 12 V supply, with the camera board on its J25. */
  function mounted() {
    const b = builder();
    const s100 = b.add("rdk-s100", { supply: false });
    const psu = b.add("dc-power-supply-12v");
    b.cable([psu, "dc"], [s100, "jack"]);
    const board = b.add(BOARD);
    b.cable([board, "j25"], [s100, "j25"]);
    return { b, s100, board };
  }

  // Spec success test 3, the IMX219 half (ruling R9).
  it("an S100 on the 12 V supply, the camera board and the IMX219 on MIPI 1: no warnings", () => {
    const { b, board } = mounted();
    const cam = b.add(IMX219);
    b.cable([cam, "cam"], [board, "cam0"]);
    expect(runChecks(b.design)).toEqual([]);

    const nets = buildNets(b.design);
    const state = analyzePower(b.design, nets);
    expect(state.poweredParts.has(cam)).toBe(true);
    const supply = nets.find((n) =>
      n.pins.some((p) => p.ref.part === cam && p.def.id === "cam-3v3"),
    )!;
    expect(state.netVolts.get(supply.id)?.volts).toBe(3.3);
    // Its ribbon comes with it; the mount with the board; the lead with the
    // supply. Rows follow the catalog's order.
    expect(rows(b.design)).toEqual([
      ["part", "rdk-s100", 600],
      ["part", IMX219, 18],
      ["part", "dc-power-supply-12v", 0],
      ["part", BOARD, 50],
    ]);
  });

  it("two IMX219s, one on each MIPI socket: no warnings", () => {
    const { b, board } = mounted();
    for (const port of ["cam0", "cam1"]) {
      const cam = b.add(IMX219);
      b.cable([cam, "cam"], [board, port]);
    }
    expect(runChecks(b.design)).toEqual([]);
  });

  // Yahboom made it for the RDK X5 and shows it there with the same ribbon.
  it("the IMX219 on the RDK X5: no warnings", () => {
    const b = builder();
    const x5 = b.add("rdk-x5");
    const cam = b.add(IMX219);
    b.cable([cam, "cam"], [x5, "cam1"]);
    expect(runChecks(b.design)).toEqual([]);
    expect(rows(b.design)).toEqual([
      ["part", "rdk-x5", 139],
      ["part", IMX219, 18],
    ]);
  });

  it("the IMX219 on a Raspberry Pi 5 isn't made for it", () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5");
    const cam = b.add(IMX219);
    const id = b.cable([cam, "cam"], [pi, "cam0"]);
    expect(runChecks(b.design)).toEqual([
      {
        id: `plug-fit:${id}`,
        rule: "plug-fit",
        severity: "problem",
        what: "Yahboom IMX219 Camera isn't made for Raspberry Pi 5.",
        why: "Its maker's documents list it for RDK X5 and RDK S100 only.",
        fix: "Use it with RDK X5, or pick a camera made for Raspberry Pi 5.",
        parts: [cam, pi],
        wires: [id],
        estimate: false,
      },
    ]);
  });

  it("the IMX219 doesn't fit the RDK X3's 24-pin socket", () => {
    const b = builder();
    const x3 = b.add("rdk-x3");
    const cam = b.add(IMX219);
    b.cable([cam, "cam"], [x3, "cam"]);
    expect(plugFit(b.design).map((w) => [w.what, w.why, w.fix])).toEqual([
      [
        "Yahboom IMX219 Camera Camera connector and RDK X3 MIPI CSI don't take the same plug.",
        "A 15-pin CSI camera connector can't connect to a 24-pin CSI camera connector.",
        "Plug it into a 22-pin CSI camera connector instead, like RDK X5's CAM1.",
      ],
    ]);
  });

  // worksWith lists the S100, so a camera cabled straight to it is pointed
  // to the camera board.
  it("the IMX219 cabled straight to the S100's J25 is told to use the camera board", () => {
    const b = builder();
    const s100 = b.add("rdk-s100");
    const cam = b.add(IMX219);
    const id = b.cable([cam, "cam"], [s100, "j25"]);
    expect(plugFit(b.design)).toEqual([
      {
        id: `plug-fit:${id}`,
        rule: "plug-fit",
        severity: "problem",
        what: "Yahboom IMX219 Camera Camera connector and RDK S100 Camera connector (J25) don't take the same plug.",
        why: "A 15-pin CSI camera connector can't connect to a 100-pin camera expansion connector.",
        fix: "Put the RDK S100 Camera Expansion Board between them.",
        parts: [cam, s100],
        wires: [id],
        estimate: false,
      },
    ]);
  });

  // Spec success test 3, the D457 half. Seeed's Mini-Fakra 4-in-1 cable
  // joins the board's mini-FAKRA to the D457's FAKRA C; one cable has four
  // legs, so the parts list counts one per camera board.
  const SEEED = "seeed-mini-fakra-4in1-cable";

  /** `n` D457s on the board's GMSL 1…n. */
  function withD457s(n: number) {
    const m = mounted();
    const cams = Array.from({ length: n }, (_, i) => {
      const cam = m.b.add(D457);
      m.b.cable([cam, "gmsl"], [m.board, `gmsl${i + 1}`]);
      return cam;
    });
    return { ...m, cams };
  }

  it("an S100 on the 12 V supply, the camera board and the D457 on GMSL 1: no warnings", () => {
    const { b, cams } = withD457s(1);
    expect(runChecks(b.design)).toEqual([]);

    const nets = buildNets(b.design);
    const state = analyzePower(b.design, nets);
    expect(state.poweredParts.has(cams[0])).toBe(true);
    const feed = nets.find((n) =>
      n.pins.some((p) => p.ref.part === cams[0] && p.def.id === "gmsl-12v"),
    )!;
    expect(state.netVolts.get(feed.id)?.volts).toBe(12);
    expect(rows(b.design)).toEqual([
      ["part", "rdk-s100", 600],
      ["part", D457, 599],
      ["part", "dc-power-supply-12v", 0],
      ["part", BOARD, 50],
      ["cable", SEEED, 39],
    ]);
  });

  it("two D457s (600 mA) stay within the board's 700 mA: no warnings, one Seeed cable", () => {
    const { b } = withD457s(2);
    expect(runChecks(b.design)).toEqual([]);
    const cable = partsList(b.design).rows.find((r) => r.type === SEEED)!;
    expect([cable.qty, cable.line]).toEqual([1, 39]);
  });

  it("four D457s with a 12 V supply in the board's jack: no warnings, one Seeed cable", () => {
    const { b, board } = withD457s(4);
    const psu = b.add("dc-power-supply-12v");
    b.cable([psu, "dc"], [board, "jack"]);
    expect(runChecks(b.design)).toEqual([]);
    const cable = partsList(b.design).rows.find((r) => r.type === SEEED)!;
    expect([cable.qty, cable.unit, cable.line]).toEqual([1, 39, 39]);
  });

  it("two camera boards, each with a D457: two Seeed cables", () => {
    const one = withD457s(1);
    const b = one.b;
    const s100 = b.add("rdk-s100");
    const board = b.add(BOARD);
    b.cable([board, "j25"], [s100, "j25"]);
    const cam = b.add(D457);
    b.cable([cam, "gmsl"], [board, "gmsl3"]);
    const cable = partsList(b.design).rows.find((r) => r.type === SEEED)!;
    expect([cable.qty, cable.line]).toEqual([2, 78]);
  });

  it("cables given board end first still count one Seeed cable per board", () => {
    const { b, board } = mounted();
    for (const n of [1, 2]) {
      const cam = b.add(D457);
      b.cable([board, `gmsl${n}`], [cam, "gmsl"]);
    }
    const cam = b.add(D457);
    b.cable([cam, "gmsl"], [board, "gmsl3"]);
    const cable = partsList(b.design).rows.find((r) => r.type === SEEED)!;
    expect([cable.qty, cable.line]).toEqual([1, 39]);
  });

  // The camera board only sits on an S100, so it is named as the part to put
  // between a D457 and the S100's J25, and nowhere else.
  it("the D457 on the S100's J25 is told to use the camera board", () => {
    const b = builder();
    const s100 = b.add("rdk-s100");
    const cam = b.add(D457);
    b.cable([cam, "gmsl"], [s100, "j25"]);
    expect(plugFit(b.design).map((w) => w.fix)).toEqual([
      "Put the RDK S100 Camera Expansion Board between them.",
    ]);
  });

  // Where else the D457's plug goes: the camera board's GMSL socket.
  const GMSL_FIX =
    "Plug it into a GMSL mini-Fakra connector instead, like RDK S100 Camera Expansion Board's GMSL 1.";

  it("the D457 on a Raspberry Pi 5 camera socket isn't told to use the camera board", () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5");
    const cam = b.add(D457);
    b.cable([cam, "gmsl"], [pi, "cam0"]);
    const [w] = plugFit(b.design);
    expect(w.fix).toBe(GMSL_FIX);
  });

  it("the D457 on the S100's DC jack isn't told to use the camera board", () => {
    const b = builder();
    const s100 = b.add("rdk-s100");
    const cam = b.add(D457);
    b.cable([cam, "gmsl"], [s100, "jack"]);
    const [w] = plugFit(b.design);
    expect(w.fix).toBe(GMSL_FIX);
  });

  it("a price override for the Seeed cable applies once per board", () => {
    const { b } = withD457s(3);
    const d = { ...b.design, prices: { [SEEED]: 45 } };
    const cable = partsList(d).rows.find((r) => r.type === SEEED)!;
    expect([cable.qty, cable.unit, cable.line, cable.overridden]).toEqual(
      [1, 45, 45, true],
    );
  });

  it("the D457 alone asks for its GMSL cable", () => {
    const b = builder();
    b.add(D457);
    expect(runChecks(b.design).map((w) => [w.rule, w.what])).toEqual([
      [
        "unfinished",
        "Intel RealSense Depth Camera D457 GMSL (FAKRA) isn't connected yet.",
      ],
    ]);
    expect(rows(b.design)).toEqual([["part", D457, 599]]);
  });
});
