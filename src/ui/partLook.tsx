// How a kind of part looks: one colour per kind (category) and one icon per
// part. Shared by the diagram's part boxes, their SVG/PNG export and the parts
// library, so a part looks the same everywhere.
//
// The colours avoid the selection indigo and the warning orange, and each one
// reads as small text on white (≥ 4.5:1).

import { createElement } from "react";
import { getPart } from "../parts/catalog";
import type { PortType } from "../parts/ports";
import type { Category } from "../parts/types";
import { ICON_NODES, PART_ICON_NAMES, type IconNode } from "./partIcons";

export type KindLook = { color: string; tint: string };

export const KIND_LOOK: Readonly<Record<Category, KindLook>> = {
  Boards: { color: "#2E3D4B", tint: "#E6EAEE" },
  Motors: { color: "#1F68B4", tint: "#E3EEFA" },
  Drivers: { color: "#B8334A", tint: "#FBE6E9" },
  Sensors: { color: "#0E7A84", tint: "#E0F3F4" },
  Power: { color: "#1E7F4A", tint: "#E3F4EA" },
  Helpers: { color: "#64538A", tint: "#EEEBF3" },
};

/** The colour of a port type's outline; the label always shows too, so colour is never the only cue. */
export const PORT_LOOK: Readonly<Record<PortType, { color: string }>> = {
  "usb-c": { color: KIND_LOOK.Power.color },
  "csi-15": { color: KIND_LOOK.Sensors.color },
  "csi-22": { color: KIND_LOOK.Sensors.color },
  "csi-24": { color: KIND_LOOK.Sensors.color },
  "poe-header": { color: KIND_LOOK.Power.color },
  "feetech-bus": { color: KIND_LOOK.Motors.color },
  "dc-6025": { color: KIND_LOOK.Power.color },
  "s100-camera-b2b": { color: KIND_LOOK.Helpers.color },
  "csi-22-s100": { color: KIND_LOOK.Sensors.color },
  "gmsl-mini-fakra": { color: KIND_LOOK.Sensors.color },
  "csi-15-mirrored": { color: KIND_LOOK.Sensors.color },
  "fakra-c": { color: KIND_LOOK.Sensors.color },
};

/** A part type's colours and icon; an unknown type gets the Helpers colours and a plain box. */
export function partLook(type: string): KindLook & { icon: IconNode } {
  const kind = KIND_LOOK[getPart(type)?.category ?? "Helpers"];
  return { ...kind, icon: ICON_NODES[PART_ICON_NAMES[type] ?? "box"] ?? ICON_NODES.box };
}

/** An icon's shapes, to sit inside an element that sets the stroke (24×24 grid). */
export function IconShapes({ icon }: { icon: IconNode }) {
  return <>{icon.map(([tag, attrs], i) => createElement(tag, { key: i, ...attrs }))}</>;
}

/** The stroke settings every icon is drawn with. */
export const ICON_STROKE = { fill: "none", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
