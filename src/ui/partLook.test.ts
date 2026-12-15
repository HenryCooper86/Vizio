import { describe, expect, it } from "vitest";
import { contrast } from "../test/contrast";
import { CATALOG } from "../parts/catalog";
import { CATEGORY_ORDER } from "./Library";
import { ICON_NODES, PART_ICON_NAMES } from "./partIcons";
import { DARK, LIGHT } from "./palette";
import { KIND_LOOK, partLook, portColor } from "./partLook";

describe("part look", () => {
  it("gives every catalog part its own icon", () => {
    for (const p of CATALOG) {
      expect(PART_ICON_NAMES[p.id], p.id).toBeDefined();
      expect(ICON_NODES[PART_ICON_NAMES[p.id]], p.id).toBeDefined();
    }
    const used = CATALOG.map((p) => PART_ICON_NAMES[p.id]);
    expect(new Set(used).size).toBe(used.length);
  });

  it("has an icon for every planned part", () => {
    const planned: Record<string, string> = {
      "rdk-x5": "board-rdk-x5", "rdk-x3": "board-rdk-x3", "rdk-x3-module": "board-rdk-x3-module", "rdk-s100": "board-rdk-s100",
      "pi-pico-2": "board-pico", "esp32-s3-devkitc-1": "board-esp32-s3", "arduino-nano": "board-nano",
      "pi-camera-module-3": "cam-pi", "rdk-x5-camera-rs800w": "cam-rdk-x5", "rdk-x3-camera-rs400w": "cam-rdk-x3-400",
      "rdk-x3-camera-rs800w": "cam-rdk-x3-800", "rdk-stereo-camera": "cam-stereo", "rdk-s100-mipi-camera": "cam-s100-mipi",
      "rdk-s100-gmsl-camera": "cam-gmsl", "ld19-lidar": "part-lidar", "sts3215": "refresh-cw",
      "bus-servo-adapter": "adapter-bus-servo", "rdk-x5-power-adapter": "power-usb-adapter", "rdk-x5-poe-module": "power-poe",
      "dc-power-supply-12v": "power-brick",
      "rdk-x3-camera-adapter": "split",
    };
    for (const [id, icon] of Object.entries(planned)) {
      expect(PART_ICON_NAMES[id], id).toBe(icon);
      expect(ICON_NODES[icon], id).toBeDefined();
    }
    const existing = CATALOG.filter((p) => !(p.id in planned)).map((p) => PART_ICON_NAMES[p.id]);
    const all = [...Object.values(planned), ...existing];
    expect(new Set(all).size).toBe(all.length);
  });

  it("gives every kind a colour that reads as small text on white and on its tint", () => {
    for (const c of CATEGORY_ORDER) {
      const { color, tint } = KIND_LOOK[c];
      expect(contrast(color, "#FFFFFF"), c).toBeGreaterThanOrEqual(4.5);
      expect(contrast(color, tint), c).toBeGreaterThanOrEqual(3);
    }
  });

  it("gives each kind a different colour, never the selection indigo or the warning orange", () => {
    const colors = CATEGORY_ORDER.filter((c) => c !== "Displays").map((c) => KIND_LOOK[c].color.toUpperCase());
    expect(new Set(colors).size).toBe(colors.length);
    expect(colors).not.toContain("#4A3FBF");
    expect(colors).not.toContain("#D9731A");
  });

  it("looks a part up by type, with a plain box for an unknown type", () => {
    expect(partLook("l298n")).toMatchObject(KIND_LOOK.Drivers);
    expect(partLook("l298n").icon).toBe(ICON_NODES["part-hbridge"]);
    expect(partLook("no-such-part").icon).toBe(ICON_NODES.box);
  });

  it("takes its colours from the palette it is given, light by default", () => {
    expect(KIND_LOOK).toBe(LIGHT.kind);
    expect(partLook("l298n", DARK)).toMatchObject(DARK.kind.Drivers);
    expect(partLook("no-such-part", DARK)).toMatchObject(DARK.kind.Helpers);
    expect(portColor("usb-c")).toBe(LIGHT.kind.Power.color);
    expect(portColor("feetech-bus", DARK)).toBe(DARK.kind.Motors.color);
    expect(portColor("csi-22", DARK)).toBe(DARK.kind.Sensors.color);
  });
});
