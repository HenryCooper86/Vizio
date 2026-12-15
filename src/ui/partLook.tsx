// How a kind of part looks: one colour per kind (category) and one icon per
// part. Shared by the diagram's part boxes, their SVG/PNG export and the parts
// library, so a part looks the same everywhere.
//
// The colours come from the theme's palette (./palette); the defaults are
// LIGHT, the look the exports always use.

import { createElement } from "react";
import { getPart } from "../parts/catalog";
import type { PartAccent } from "../parts/accents";
import { isCustomPartId } from "../parts/custom";
import { customPartSpec } from "../parts/customRegistry";
import type { PortType } from "../parts/ports";
import type { Category } from "../parts/types";
import { LIGHT, type Palette } from "./palette";
import { ICON_NODES, PART_ICON_NAMES, type IconNode } from "./partIcons";

export type KindLook = { color: string; tint: string };

/** The light kind colours (the export's), for code that has no theme. */
export const KIND_LOOK: Readonly<Record<Category, KindLook>> = LIGHT.kind;

/** The kind whose colour outlines a port type; the label always shows too, so colour is never the only cue. */
const PORT_KIND: Readonly<Record<PortType, Category>> = {
  "usb-c": "Power",
  "csi-15": "Sensors",
  "csi-22": "Sensors",
  "csi-24": "Sensors",
  "poe-header": "Power",
  "feetech-bus": "Motors",
  "dc-6025": "Power",
  "s100-camera-b2b": "Helpers",
  "gmsl-mini-fakra": "Sensors",
  "fakra-c": "Sensors",
  "micro-hdmi": "Displays",
  hdmi: "Displays",
};

/** The colour of a port type's outline and of its cables. */
export const portColor = (type: PortType, palette: Palette = LIGHT): string => palette.kind[PORT_KIND[type]].color;

/**
 * A part type's colours and icon; an unknown type gets the Helpers colours and
 * a plain box. A maker's own part has the icon and colour its maker chose,
 * else the one "your part" glyph in its kind's colours. `color` is a placed
 * part's own colour, which wins over both.
 */
export function partLook(type: string, palette: Palette = LIGHT, color?: PartAccent): KindLook & { icon: IconNode } {
  const spec = isCustomPartId(type) ? customPartSpec(type) : undefined;
  const accent = color ?? spec?.accent;
  const kind = accent ? palette.partAccent[accent] : palette.kind[getPart(type)?.category ?? "Helpers"];
  const name = isCustomPartId(type) ? ownIcon(spec?.icon) : (PART_ICON_NAMES[type] ?? "box");
  return { ...kind, icon: ICON_NODES[name] ?? ICON_NODES.box };
}

/** The icons an own part may take: every catalog part's, once each, in catalog order, after the "your part" glyph. */
export const OWN_ICON_CHOICES: readonly string[] = ["part-own", ...new Set(Object.values(PART_ICON_NAMES))].filter((n) => ICON_NODES[n]);

const ownIcon = (name: string | undefined): string => (name && OWN_ICON_CHOICES.includes(name) ? name : "part-own");

/** An icon's shapes, to sit inside an element that sets the stroke (24×24 grid). */
export function IconShapes({ icon }: { icon: IconNode }) {
  return <>{icon.map(([tag, attrs], i) => createElement(tag, { key: i, ...attrs }))}</>;
}

/** The stroke settings every icon is drawn with. */
export const ICON_STROKE = { fill: "none", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
