// What the editing canvas (Diagram.tsx) draws on (R186). The canvas owns the
// gestures: pan, zoom, select, move a part, draw a wire or a cable, by mouse,
// pen, finger and keyboard. A surface says where the things of a design are
// and draws them. There are two: the wiring diagram (diagramSurface.tsx) and
// the Picture view (src/picture/surface.tsx). A drawing is editable by marking
// its parts, pins, ports, wires and cables with the same data attributes:
// data-part, data-part-select, data-pin, data-port, data-wire, data-cable.
// A control on a part (a push button, a knob: the Picture view's, R214) is
// marked data-control="<kind>" with data-control-id, inside its part's data-part; the canvas
// hands every press, drag, wheel turn and key on it to `onControl` before it
// would select, move or wire anything.

import type { ReactNode } from "react";
import type { Flow } from "../checks/flow";
import type { Design } from "../design/types";
import type { Lang } from "../i18n/lang";
import type { LiveWire } from "../sim/liveWires";
import type { SimVisual } from "../sim/types";
import type { Palette } from "./palette";
import type { End, Point } from "./touchTargets";
import type { Selection } from "./useDesign";
import type { ZoomLimits } from "./viewport";

export type Extent = { x: number; y: number; w: number; h: number };

/** What the canvas knows when it draws. */
export type Drawing = {
  design: Design;
  lang: Lang;
  palette: Palette;
  selection: Selection;
  /** Parts and wires (cables too) pointed at from a panel, and those a warning is about. */
  hiParts: ReadonlySet<string>;
  hiWires: ReadonlySet<string>;
  warnParts: ReadonlySet<string>;
  warnWires: ReadonlySet<string>;
  ready: ReadonlySet<string>;
  flows: ReadonlyMap<string, Flow> | null;
  live: ReadonlyMap<string, LiveWire> | null;
  sim?: ReadonlyMap<string, SimVisual>;
  /** A part is being dragged: draw wires the cheap way. */
  dragging: boolean;
  /** The pin each part's keyboard focus is on (one tab stop a part). */
  tabStops: Readonly<Record<string, string>>;
  /** The first end of a wire or cable waiting for its second, and the end a drag would land on. */
  pending: End | null;
  dropTarget: End | null;
  /** A wire or cable is being made, by drag or by two presses. */
  connecting: boolean;
  readOnly: boolean;
  zoom: number;
};

/** Places are canvas units: one is one screen pixel at 100%. */
export type Surface = {
  /** The parts' grid when dragged. */
  snap: number;
  limits: ZoomLimits;
  /** The closest the view goes when it is sent to one part. */
  focusZoom: number;
  /** What the canvas is called aloud; absent, the diagram's own name. */
  label?(d: Design, lang: Lang): string;
  endPoint(d: Design, e: End, lang: Lang): Point | null;
  /** Everything drawn, for Fit; null for an empty design. */
  extent(d: Design, lang: Lang): Extent | null;
  partBox(d: Design, id: string, lang: Lang): Extent | null;
  /** The point a drag moves, and the design with it moved. */
  origin(d: Design, id: string, lang: Lang): Point | null;
  move(d: Design, id: string, to: Point, lang: Lang): Design;
  layers(drawing: Drawing): ReactNode;
};

/**
 * What a hand does to a control on a part (R214). `x` and `y` are where the
 * pointer is from the control's middle, in the control's own radii on the
 * screen (y down), so the drawing that owns the control can read a drag as a
 * turn or a push without knowing the zoom.
 */
export type ControlEvent = { part: string; control: string; kind: string } & (
  | { phase: "down"; x: number; y: number; key?: boolean }
  | { phase: "move"; x: number; y: number }
  | { phase: "up"; moved: boolean; key?: boolean }
  | { phase: "cancel" }
  /** The wheel, or Page Up and Page Down: whole steps, up (away) positive. */
  | { phase: "turn"; steps: number; key?: boolean }
);
