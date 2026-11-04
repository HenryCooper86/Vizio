// Test helper: a small builder over the design commands so each test reads as
// a wiring list. Used only by the checks tests.

import {
  addCable,
  addPart,
  addWire,
  renamePart,
  setSetting,
} from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { setTestParts } from "../parts/catalog";
import { setTestCableTypes, type CableType } from "../parts/ports";
import type { PartDef, PinDef } from "../parts/types";

// Fixture parts with ports, for tests of cables. No catalog part has ports
// until the later tasks add them. Call installTestPorts() in a beforeAll and
// removeTestPorts() in an afterAll.
const SRC = "https://example.com/test-fixture";
const fig = (value: number) => ({ value, source: SRC });
const usbLine = (
  port: string,
  id: string,
  kind: PinDef["kind"],
  extra: Partial<PinDef> = {},
): PinDef => ({
  id: `${port}-${id}`,
  label: id.toUpperCase(),
  kind,
  group: "port",
  side: "bottom",
  port: { id: port, line: id },
  ...extra,
});

export const TEST_SUPPLY: PartDef = {
  id: "test-supply",
  name: "Test supply",
  category: "Power",
  description: "Test fixture: one USB-C port.",
  keywords: [],
  priceUsd: 0,
  sources: [SRC],
  alwaysPowered: true,
  pins: [
    {
      id: "out",
      label: "OUT",
      kind: "power-out",
      group: "header",
      side: "left",
    },
    usbLine("usb", "vbus", "power-out", {
      volts: fig(5),
      maxVolts: fig(5),
      maxCurrentMa: fig(3000),
    }),
    usbLine("usb", "gnd", "ground"),
  ],
  ports: [{ id: "usb", label: "USB-C out", type: "usb-c" }],
};

export const TEST_LOAD: PartDef = {
  id: "test-load",
  name: "Test load",
  category: "Helpers",
  description: "Test fixture: one USB-C port.",
  keywords: [],
  priceUsd: 0,
  sources: [SRC],
  pins: [
    { id: "gnd", label: "GND", kind: "ground", group: "header", side: "left" },
    usbLine("usb", "vbus", "power-in", { powersPart: true }),
    usbLine("usb", "gnd", "ground"),
  ],
  ports: [{ id: "usb", label: "USB-C in", type: "usb-c" }],
};

// Four USB-C ports on one part, for tests that need many cables.
export const TEST_HUB: PartDef = {
  id: "test-hub",
  name: "Test hub",
  category: "Helpers",
  description: "Test fixture: four USB-C ports.",
  keywords: [],
  priceUsd: 0,
  sources: [SRC],
  pins: [
    { id: "gnd", label: "GND", kind: "ground", group: "header", side: "left" },
  ],
  ports: ["a", "b", "c", "d"].map((id) => ({
    id,
    label: `USB-C ${id}`,
    type: "usb-c" as const,
  })),
};

const bare = (id: string, name: string, category: PartDef["category"]) => ({
  id,
  name,
  category,
  description: `Test fixture: ${name}.`,
  keywords: [],
  priceUsd: 0,
  sources: [SRC],
});

// A board with a 22-pin and a 15-pin camera socket.
export const TEST_BOARD: PartDef = {
  ...bare("test-board", "Test board", "Boards"),
  pins: [
    { id: "gnd", label: "GND", kind: "ground", group: "header", side: "left" },
  ],
  ports: [
    { id: "cam0", label: "CAM 0", type: "csi-22" },
    { id: "cam1", label: "CAM 1", type: "csi-15" },
  ],
};

// A camera with a 15-pin ribbon that must be plugged in, made for TEST_BOARD.
export const TEST_CAMERA: PartDef = {
  ...bare("test-camera", "Test camera", "Sensors"),
  pins: [
    { id: "gnd", label: "GND", kind: "ground", group: "header", side: "left" },
  ],
  ports: [
    {
      id: "cam",
      label: "Camera ribbon",
      type: "csi-15",
      required: true,
      worksWith: ["test-board"],
    },
  ],
};

// A board that is not TEST_BOARD, for an accessory it isn't made for.
export const TEST_OTHER_BOARD: PartDef = {
  ...bare("test-other-board", "Other board", "Boards"),
  pins: [
    { id: "gnd", label: "GND", kind: "ground", group: "header", side: "left" },
  ],
  ports: [{ id: "cam", label: "CAM", type: "csi-15" }],
};

// An adapter with a 15-pin and a 22-pin camera socket.
export const TEST_BRIDGE: PartDef = {
  ...bare("test-bridge", "Test bridge", "Helpers"),
  pins: [
    { id: "gnd", label: "GND", kind: "ground", group: "header", side: "left" },
  ],
  ports: [
    { id: "small", label: "15-pin side", type: "csi-15" },
    { id: "big", label: "22-pin side", type: "csi-22" },
  ],
};

// A part with a single 22-pin camera socket, so nothing else on it fits.
export const TEST_HUB_CSI: PartDef = {
  ...bare("test-csi-only", "Test CSI only", "Boards"),
  pins: [
    { id: "gnd", label: "GND", kind: "ground", group: "header", side: "left" },
  ],
  ports: [{ id: "big", label: "CAM", type: "csi-22" }],
};

// A part whose one USB-C port is required and whose VBUS line is required.
export const TEST_STRICT: PartDef = {
  ...bare("test-strict", "Test strict", "Helpers"),
  pins: [
    { id: "gnd", label: "GND", kind: "ground", group: "header", side: "left" },
    usbLine("usb", "vbus", "power-in", { required: true, powersPart: true }),
    usbLine("usb", "gnd", "ground", { required: true }),
  ],
  ports: [{ id: "usb", label: "USB-C in", type: "usb-c", required: true }],
};

// A 12 V bench supply that can give 10 A, more than any catalog battery: for
// tests that need a supply strong enough for several servos. Not in
// installTestPorts; a test sets it with setTestParts.
export const TEST_BENCH_SUPPLY: PartDef = {
  ...bare("test-bench-supply", "Test bench supply", "Power"),
  alwaysPowered: true,
  pins: [
    {
      id: "plus",
      label: "+",
      kind: "power-out",
      group: "leads",
      side: "right",
      volts: fig(12),
      maxCurrentMa: fig(10000),
    },
    { id: "minus", label: "−", kind: "ground", group: "leads", side: "right" },
  ],
};

// A GMSL camera that draws 400 mA at 12 V through its coax (the real D457
// draws 300 mA): for nets.test's line that gives power until a port is
// plugged. Not in installTestPorts; a test sets it with setTestParts.
export const TEST_GMSL_CAMERA: PartDef = {
  ...bare("test-gmsl-camera", "Test GMSL camera", "Sensors"),
  pins: [
    usbLine("gmsl", "12v", "power-in", {
      label: "GMSL 12V",
      required: true,
      powersPart: true,
      drawMa: fig(400),
    }),
    usbLine("gmsl", "gnd", "ground", { label: "GMSL GND" }),
  ],
  ports: [
    { id: "gmsl", label: "GMSL", type: "gmsl-mini-fakra", required: true },
  ],
};

// A GMSL camera drawing 600 mA, more than the camera board's 550 mA per GMSL
// socket: for the per-socket limit. Its FAKRA C plug, as the D457's, takes
// Seeed's cable to the board's mini-FAKRA. Not in installTestPorts.
export const TEST_GMSL_CAMERA_600: PartDef = {
  ...TEST_GMSL_CAMERA,
  id: "test-gmsl-camera-600",
  ports: [{ id: "gmsl", label: "GMSL", type: "fakra-c", required: true }],
  pins: [
    usbLine("gmsl", "12v", "power-in", {
      label: "GMSL 12V",
      required: true,
      powersPart: true,
      drawMa: fig(600),
    }),
    usbLine("gmsl", "gnd", "ground", { label: "GMSL GND" }),
  ],
};

// A 12 V supply with a 6.0 × 2.5 mm plug that can give only 1,000 mA: for a
// supply in the camera board's jack that is too small for its cameras. Not
// in installTestPorts.
export const TEST_12V_SUPPLY_1A: PartDef = {
  ...bare("test-12v-supply-1a", "Test 12 V supply", "Power"),
  alwaysPowered: true,
  pins: [
    usbLine("dc", "vplus", "power-out", {
      label: "DC+",
      volts: fig(12),
      maxCurrentMa: fig(1000),
    }),
    usbLine("dc", "gnd", "ground", { label: "DC−" }),
  ],
  ports: [{ id: "dc", label: "DC plug", type: "dc-6025" }],
};

// A 5 V part that draws 110 mA: with a 3.3 V load on the Uno's 3.3V, it
// takes a VIN-fed Uno over its 120 mA 5V budget. Not in installTestPorts.
export const TEST_5V_LOAD: PartDef = {
  ...bare("test-5v-load", "Test 5 V load", "Sensors"),
  pins: [
    {
      id: "vcc",
      label: "VCC",
      kind: "power-in",
      group: "power",
      side: "left",
      minInVolts: fig(4.5),
      maxInVolts: fig(5.5),
      drawMa: fig(110),
    },
    { id: "gnd", label: "GND", kind: "ground", group: "power", side: "left" },
  ],
};

// Right-side pins and five ports: the pills wrap rather than widen the box.
export const TEST_WIDE: PartDef = {
  ...bare("test-wide", "Test wide", "Helpers"),
  pins: [
    { id: "gnd", label: "GND", kind: "ground", group: "header", side: "left" },
    { id: "r1", label: "R1", kind: "ground", group: "header", side: "right" },
    { id: "r2", label: "R2", kind: "ground", group: "header", side: "right" },
  ],
  ports: ["a", "b", "c", "d", "e"].map((id) => ({
    id,
    label: `USB-C port ${id}`,
    type: "usb-c" as const,
  })),
};

// The 15-pin cable is sold separately; the 22-pin one ships with the bridge.
const TEST_CABLES: CableType[] = (["csi-15", "csi-22"] as const).map((t) => ({
  id: `test-${t}`,
  name: `Test ${t} cable`,
  ends: [t, t],
  priceUsd: t === "csi-15" ? 2.5 : 4,
  inBoxWith: t === "csi-22" ? ["test-bridge"] : [],
  sources: [SRC],
}));

export function installTestPorts(): void {
  setTestParts([
    TEST_SUPPLY,
    TEST_LOAD,
    TEST_HUB,
    TEST_BOARD,
    TEST_CAMERA,
    TEST_OTHER_BOARD,
    TEST_BRIDGE,
    TEST_STRICT,
    TEST_WIDE,
  ]);
  setTestCableTypes(TEST_CABLES);
}
export function removeTestPorts(): void {
  setTestParts(null);
  setTestCableTypes(null);
}

export function builder() {
  let d: Design = newDesign();
  const at = { x: 0, y: 0 };
  return {
    add(
      type: string,
      settings: Record<string, boolean | number | string> = {},
    ) {
      const r = addPart(d, type, at);
      if (!r.partId) throw new Error(`part ${type} rejected`);
      const partId = r.partId;
      d = r.design;
      for (const [k, v] of Object.entries(settings)) {
        const next = setSetting(d, partId, k, v);
        if (
          next === d &&
          d.parts.find((p) => p.id === partId)!.settings[k] !== v
        ) {
          throw new Error(`setting ${k}=${String(v)} rejected`);
        }
        d = next;
      }
      return partId;
    },
    wire(a: [string, string], b: [string, string]) {
      const r = addWire(
        d,
        { part: a[0], pin: a[1] },
        { part: b[0], pin: b[1] },
      );
      if (!r.wireId)
        throw new Error(`wire ${a.join(":")} → ${b.join(":")} rejected`);
      d = r.design;
      return r.wireId;
    },
    cable(a: [string, string], b: [string, string]) {
      const r = addCable(
        d,
        { part: a[0], port: a[1] },
        { part: b[0], port: b[1] },
      );
      if (!r.cableId)
        throw new Error(`cable ${a.join(":")} → ${b.join(":")} rejected`);
      d = r.design;
      return r.cableId;
    },
    rename(partId: string, name: string) {
      d = renamePart(d, partId, name);
    },
    get design() {
      return d;
    },
  };
}
