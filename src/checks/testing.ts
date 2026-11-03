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

export function installTestPorts(): void {
  setTestParts([TEST_SUPPLY, TEST_LOAD, TEST_HUB]);
}
export function removeTestPorts(): void {
  setTestParts(null);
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
