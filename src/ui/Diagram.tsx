// The wiring diagram: part boxes, wires and cables on a pan/zoom canvas. Parts
// can be dragged to move them (one undo step per drag). Dragging from a pin to
// another pin adds a wire; so does Enter/Space on one pin, then on another.
// Ports work the same way and add a cable. Pins carry
// data-pin="<partId>:<pinId>", ports data-port="<partId>:<portId>".
//
// Touch is its own path: one finger pans (or moves a part that was already
// selected), two fingers pinch-zoom, and a tap acts only when the finger lifts.
// Wiring by touch is tap one pin, then the other; a strip at the top names the
// first pin. A tap on a pin or the canvas takes the nearest pin only when it
// clearly is the nearest, and zooms in otherwise. Mouse and pen work as
// described above.

import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Ref } from "react";
import type { FocusEvent, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import type { Warning } from "../checks";
import {
  addCable,
  addWire,
  CABLES_LIMIT_MESSAGE,
  deleteCable,
  deletePart,
  deleteWire,
  movePart,
  WIRES_LIMIT_MESSAGE,
} from "../design/commands";
import { useLang } from "../i18n/LangProvider";
import { localizeNote } from "./knownNotices";
import { findPort } from "../design/ports";
import type { Design, PinRef, PortRef } from "../design/types";
import { wireType } from "../tables/pinTable";
import { CableLabel, CableView, cableShape, portName } from "./CableView";
import { designBounds, pinPoint, portPoint, usedPortsByPart } from "./layout";
import { focusPartButton, heirOf, PartBox } from "./PartBox";
import { routeWires } from "./routing";
import { findPin, pinName, SelectionCard } from "./SelectionCard";
import { CLEAR_MARGIN, contenders, pickNearest, TOUCH_RADIUS } from "./touchPick";
import { isTypingTarget, type Selection } from "./useDesign";
import { clampZoom, fitTo, panBy, screenToCanvas, zoomAt, zoomTo, type Viewport } from "./viewport";
import { WireHint } from "./WireHint";
import { WireView } from "./WireView";

export type DiagramProps = {
  design: Design;
  warnings: Warning[];
  selection: Selection;
  highlight: { parts: string[]; wires: string[] } | null;
  readOnly: boolean;
  onSelect(s: Selection): void;
  onPreview(d: Design): void;
  onCommit(): void;
  onApply(d: Design): void; // one undo step: wires, deletes, the selection card
  /** Tells the maker why an edit was refused (the part or wire cap). */
  onNotice?(text: string): void;
  /** Reports the canvas point at the middle of the view, for placing new parts. */
  onCenterChange?(p: { x: number; y: number }): void;
  /** Zoom commands for controls outside the canvas (the top bar). */
  controls?: Ref<DiagramControls>;
  /** Reports the zoom level whenever it changes (1 = 100%), and what changed it. */
  onZoomChange?(zoom: number, source: ZoomSource): void;
  /** Pins the tutorial points at; each gets a ring that follows pan and zoom. */
  tourPins?: PinRef[];
};

/**
 * What changed the zoom: the fit a design opens with ("load"), the mouse
 * wheel or a pinch ("wheel": both change it step by step), or a control (the
 * top bar's buttons, Fit).
 */
export type ZoomSource = "load" | "wheel" | "control";

/** What the top bar can ask of the diagram. Each zooms about the middle of the view. */
export type DiagramControls = {
  zoomIn(): void;
  zoomOut(): void;
  resetZoom(): void;
  fit(): void;
  /** Drop a wire or cable waiting for its second tap, and its hint. One started from the keyboard stays. */
  cancelPending(): void;
};

type Point = { x: number; y: number };
/** One end of a connection being made: a pin (for a wire) or a port (for a cable). */
type End = { kind: "pin"; ref: PinRef } | { kind: "port"; ref: PortRef };
/** What a touch tap acts on when the finger lifts. */
type TapTarget =
  | { kind: "end"; end: End; label?: boolean } // label: the pin's text, not its circle
  | { kind: "part" | "wire" | "cable"; id: string }
  | { kind: "canvas" };
/** A finger that may be a tap: what it went down on, and where (client coordinates). */
type Tap = { target: TapTarget; client: Point };
type Gesture =
  // `tap` is set for a finger: what a tap does if it lifts without moving.
  | { kind: "pan"; pointerId: number; start: Point; view: Viewport; moved: boolean; tap?: Tap }
  | {
      kind: "move";
      pointerId: number;
      partId: string;
      start: Point; // screen
      startCanvas: Point;
      origin: Point; // the part's position at the start
      startDesign: Design;
      expected: Design; // the design we last asked for; anything else means it changed under us
      moved: boolean;
      tap?: Tap;
    }
  | { kind: "connect"; pointerId: number; from: End; start: Point; moved: boolean } // a wire or cable
  // Two fingers: where each went down (screen), and the view then.
  | { kind: "pinch"; ids: [number, number]; start: [Point, Point]; view: Viewport };

const DRAG_THRESHOLD = 3; // screen pixels before a press becomes a drag
// The same for a finger: a fingertip wobbles a few pixels during a tap.
const TOUCH_SLOP = 10;
const SNAP = 10;
const BUTTON_ZOOM = 1.25;
const snap = (n: number) => Math.round(n / SNAP) * SNAP;
const far = (a: Point, b: Point, threshold: number) => Math.hypot(a.x - b.x, a.y - b.y) >= threshold;
const LABEL_ZOOM = 0.75; // cable names show from this zoom up
const MIXED_MESSAGE = "Ports connect to ports, pins to pins.";
const SAME_PART_MESSAGE = "A cable can't join two ports of the same part.";
const BUSY_MESSAGE = "That port already has a cable.";
const sameRef = (a: PinRef, b: PinRef) => a.part === b.part && a.pin === b.pin;
const sameEnd = (a: End, b: End) =>
  a.kind === "pin"
    ? b.kind === "pin" && sameRef(a.ref, b.ref)
    : b.kind === "port" && a.ref.part === b.ref.part && a.ref.port === b.ref.port;
const endId = (e: End) => (e.kind === "pin" ? e.ref.pin : e.ref.port);
const ENDS = "[data-pin], [data-port]";
const AMBIGUOUS_MESSAGE = "Zoomed in — tap the pin you want.";
const COVERED_MESSAGE = "That pin is covered — move the view to reach it.";
const CANT_TELL_MESSAGE = "Can't tell which pin — move the view or tap closer.";
const cancelledMessage = (e: End) => (e.kind === "port" ? "Cable cancelled." : "Wire cancelled.");

/** The hint for a wire waiting by touch: the part's own name and the catalog's label. */
function hintFor(d: Design, e: End): string | null {
  if (e.kind === "pin") {
    const found = findPin(d, e.ref);
    return found && `${found.part.name} · ${found.pin.label} — tap the other pin`;
  }
  const found = findPort(d, e.ref);
  return found && `${found.part.name} · ${found.port.label} — tap the other port`;
}

type Box = { left: number; top: number; right: number; bottom: number };
const inside = (b: Box, p: Point) => p.x >= b.left && p.x <= b.right && p.y >= b.top && p.y <= b.bottom;

/** What sits over the diagram and hides the pins under it. */
const COVERS = ".wire-hint, .selection-card, .warn-badge, .warn-list, .tutorial-card";
/** Ends farther than this (screen px) from a tap can't change what it picks. */
const PICK_REACH = TOUCH_RADIUS + CLEAR_MARGIN;

/**
 * Where each pin and port is drawn, in client coordinates. A pin is measured
 * by its circles (all centred on the pin), not its group, whose label would
 * pull the centre to one side. `hidden`: the centre is outside the canvas or
 * the window, or under the hint strip, the selection card, the warnings or the
 * tutorial card. Where the browser can say what is on top at a point, an end
 * near the tap is also hidden unless it is itself on top at its centre, so
 * anything else drawn over it counts too. A hidden end still counts as near,
 * but is never picked.
 */
function endCentres(
  svg: SVGSVGElement | null,
  tap: Point,
): { item: { end: End; hidden: boolean }; x: number; y: number }[] {
  if (!svg) return [];
  const topmost = typeof document.elementFromPoint === "function";
  const c = svg.getBoundingClientRect();
  const view: Box = {
    left: Math.max(c.left, 0),
    top: Math.max(c.top, 0),
    right: Math.min(c.right, window.innerWidth),
    bottom: Math.min(c.bottom, window.innerHeight),
  };
  const covers = [...document.querySelectorAll(COVERS)].map((el) => el.getBoundingClientRect());
  return [...svg.querySelectorAll(ENDS)].flatMap((el) => {
    const end = endOf(el);
    if (!end) return [];
    const r = (el.querySelector("circle, .port-pill") ?? el).getBoundingClientRect();
    const at = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    let hidden = !inside(view, at) || covers.some((b) => inside(b, at));
    if (!hidden && topmost && distance(at, tap) <= PICK_REACH) {
      const top = document.elementFromPoint(at.x, at.y);
      hidden = !top || !el.contains(top);
    }
    return [{ item: { end, hidden }, ...at }];
  });
}

/** The pin or port an element is, if any. */
function endOf(el: Element | null | undefined): End | null {
  const pin = el?.getAttribute("data-pin");
  const v = pin ?? el?.getAttribute("data-port");
  const i = v ? v.indexOf(":") : -1;
  if (!v || i <= 0) return null;
  const part = v.slice(0, i);
  const id = v.slice(i + 1);
  return pin ? { kind: "pin", ref: { part, pin: id } } : { kind: "port", ref: { part, port: id } };
}

/**
 * The pin or port under the pointer. With pointer capture the event's target
 * is the canvas, so ask the document what's at that point; fall back to the
 * target (jsdom has no layout, and without capture the target is what's under it).
 */
function endAt(e: { clientX: number; clientY: number; target: EventTarget }): End | null {
  const hit = typeof document.elementFromPoint === "function" ? document.elementFromPoint(e.clientX, e.clientY) : null;
  const target = e.target instanceof Element ? e.target : null;
  return endOf(hit?.closest(ENDS) ?? target?.closest(ENDS));
}

/** Would joining these two ends add a wire or a cable? */
function canConnect(d: Design, a: End, b: End): boolean {
  if (a.kind === "pin" && b.kind === "pin") return addWire(d, a.ref, b.ref).wireId !== null;
  if (a.kind === "port" && b.kind === "port") return addCable(d, a.ref, b.ref).cableId !== null;
  return false;
}

const endPoint = (d: Design, e: End): Point | null => (e.kind === "pin" ? pinPoint(d, e.ref) : portPoint(d, e.ref));

/** What a finger went down on, in the order a mouse press checks them. */
function tapTargetOf(el: Element): TapTarget {
  const end = endOf(el.closest(ENDS));
  if (end) return { kind: "end", end, label: !!el.closest("text") };
  for (const kind of ["wire", "cable", "part"] as const) {
    const hit = el.closest(`[data-${kind}]`);
    if (hit) return { kind, id: hit.getAttribute(`data-${kind}`)! };
  }
  return { kind: "canvas" };
}

const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * The view for a pinch: zoomed by how far the fingers have spread, about where
 * their midpoint started, then panned by how far the midpoint has moved. The
 * canvas point that was under the starting midpoint stays under the midpoint.
 */
function pinchView(view: Viewport, start: [Point, Point], now: [Point, Point]): Viewport {
  const d0 = distance(...start);
  const ratio = d0 > 0 ? distance(...now) / d0 : 1;
  const m0 = midpoint(...start);
  const m1 = midpoint(...now);
  return panBy(zoomTo(view, m0, clampZoom(view.zoom * ratio)), m1.x - m0.x, m1.y - m0.y);
}

export function Diagram(props: DiagramProps) {
  const { lang } = useLang();
  const { design, warnings, selection, highlight, readOnly, tourPins } = props;
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setViewState] = useState<Viewport>({ x: 0, y: 0, zoom: 1 });
  const viewRef = useRef(view);
  const gesture = useRef<Gesture | null>(null);
  // Fingers on the canvas: where each one is now (screen), by pointer id.
  const touches = useRef(new Map<number, Point>());
  const [panning, setPanning] = useState(false);
  // A part is being dragged: wires take the cheap route until it's dropped.
  const [dragging, setDragging] = useState(false);
  // A wire or cable being dragged: the live line (canvas points) and the end it would land on.
  const [draft, setDraft] = useState<{ from: Point; to: Point } | null>(null);
  const [dropTarget, setDropTarget] = useState<End | null>(null);
  // Keyboard and touch wiring: the first pin or port, waiting for the second.
  const [pending, setPendingState] = useState<End | null>(null);
  const pendingRef = useRef<End | null>(null);
  // The waiting end came from a tap: the hint strip shows it.
  const [pendingTouch, setPendingTouch] = useState(false);
  const pendingTouchRef = useRef(false);
  // A message about the last tap, shown in the hint strip until the next one.
  const [note, setNote] = useState<string | null>(null);
  // A finger went down last: the focus a tap brings with it selects nothing.
  const touchFocus = useRef(false);
  const [tabStops, setTabStops] = useState<Record<string, string>>({});
  const [announcement, setAnnouncement] = useState("");
  const [cardFocus, setCardFocus] = useState(0); // bumped to focus the selection card
  const propsRef = useRef(props);
  propsRef.current = props;

  const setPending = useCallback((r: End | null, touch = false) => {
    pendingRef.current = r;
    setPendingState(r);
    pendingTouchRef.current = !!r && touch;
    setPendingTouch(!!r && touch);
  }, []);

  const cancelPending = useCallback(() => {
    setNote(null);
    if (pendingTouchRef.current) setPending(null);
  }, [setPending]);

  const setView = useCallback((v: Viewport, source: ZoomSource = "control") => {
    const zoomed = v.zoom !== viewRef.current.zoom;
    viewRef.current = v;
    setViewState(v);
    if (zoomed) propsRef.current.onZoomChange?.(v.zoom, source);
  }, []);

  const local = useCallback((e: { clientX: number; clientY: number }): Point => {
    const r = svgRef.current?.getBoundingClientRect();
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) };
  }, []);

  const size = useCallback(() => {
    const r = svgRef.current?.getBoundingClientRect();
    return { w: r?.width ?? 0, h: r?.height ?? 0 };
  }, []);

  const fit = useCallback(
    (source: ZoomSource = "control") => {
      const b = designBounds(propsRef.current.design) ?? { x: 0, y: 0, w: 0, h: 0 };
      setView(fitTo(b, size()), source);
    },
    [setView, size],
  );

  // Fit on first render, whenever a different design is loaded, and when the
  // same design opens as a shared (read-only) view or comes back from one.
  useLayoutEffect(() => fit("load"), [design.id, readOnly, fit]);

  // The middle of the view moves when the view does, and when the canvas is resized.
  const reportCenter = useCallback(() => {
    const s = size();
    propsRef.current.onCenterChange?.(screenToCanvas(viewRef.current, { x: s.w / 2, y: s.h / 2 }));
  }, [size]);
  useEffect(reportCenter, [view, reportCenter]);
  useEffect(() => {
    const el = svgRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(reportCenter);
    ro.observe(el);
    return () => ro.disconnect();
  }, [reportCenter]);

  // A change we didn't ask for during a drag carries on from the new design
  // when it is the same design and leaves the dragged part as it was: a
  // card's draft committed as this press unmounted the card, and also an undo
  // or redo of something else while the part hasn't moved yet. A change to
  // the part itself (an undo once it has moved) or another design ends the
  // drag. Layout effect: it runs before the browser can deliver the next
  // pointer event.
  useLayoutEffect(() => {
    const g = gesture.current;
    if (g?.kind !== "move" || design === g.expected) return;
    const dragged = (d: Design) => d.parts.find((p) => p.id === g.partId);
    const part = dragged(design);
    if (design.id === g.expected.id && part && part === dragged(g.expected)) {
      g.startDesign = g.moved ? movePart(design, g.partId, g.origin) : design;
      g.expected = design;
      return;
    }
    gesture.current = null;
    setDragging(false);
  }, [design]);

  // A wire or cable waiting for its second end loses it when that pin or port goes away (undo, another tab).
  useEffect(() => {
    const first = pendingRef.current;
    if (first && !endPoint(design, first)) setPending(null);
  }, [design, setPending]);

  // React's onWheel is passive, so it can't stop the page from scrolling.
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      // Mid-gesture the view stays put: a drag measures from the view it started in.
      if (gesture.current) return;
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      setView(zoomAt(viewRef.current, local(e), Math.exp(-e.deltaY * unit * 0.0015)), "wheel");
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [local, setView]);

  const endGesture = useCallback(() => {
    gesture.current = null;
    setPanning(false);
    setDragging(false);
    setDraft(null);
    setDropTarget(null);
  }, []);

  /** Put things back as they were when the gesture started. */
  const cancelGesture = useCallback(() => {
    const g = gesture.current;
    if (!g) return;
    if (g.kind === "move" && g.moved) {
      propsRef.current.onPreview(g.startDesign);
      propsRef.current.onCommit(); // nothing changed, so no history entry
    }
    if (g.kind === "pan" && g.moved) setView(g.view);
    if (g.kind === "pinch") setView(g.view, "wheel");
    endGesture();
  }, [endGesture, setView]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      touchFocus.current = false;
      // Undo and redo drop a wire waiting from a tap, as the top bar's buttons do.
      const undoKey = (e.metaKey || e.ctrlKey) && !e.altKey && ["z", "y"].includes(e.key.toLowerCase());
      if (undoKey && !isTypingTarget(e.target)) cancelPending();
      if (e.key === "Escape") {
        if (e.defaultPrevented) return; // a menu, drawer or field already took it
        if (gesture.current) {
          e.preventDefault();
          cancelGesture();
        } else if (pendingRef.current && !isTypingTarget(e.target)) {
          e.preventDefault();
          setAnnouncement(cancelledMessage(pendingRef.current));
          setPending(null);
        }
        return;
      }
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target) || gesture.current) return;
      const { design: d, selection: sel, readOnly: ro, onApply, onSelect } = propsRef.current;
      if (ro || !sel || sel.kind === "pin" || sel.kind === "port") return;
      e.preventDefault();
      // Cables and wires hand focus to their first end's part button (the
      // other end's, when a broken cable's first part is gone).
      const line =
        sel.kind === "cable"
          ? d.cables.find((c) => c.id === sel.id)
          : sel.kind === "wire"
            ? d.wires.find((w) => w.id === sel.id)
            : undefined;
      const heir = line && heirOf(d, [line.a, line.b]);
      onApply(
        sel.kind === "part"
          ? deletePart(d, sel.id)
          : sel.kind === "cable"
            ? deleteCable(d, sel.id)
            : deleteWire(d, sel.id),
      );
      onSelect(null);
      if (heir) focusPartButton(heir);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cancelGesture, cancelPending, setPending]);

  const capture = (e: ReactPointerEvent<SVGSVGElement>) => {
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Not every environment supports capture; moves still reach the canvas.
    }
  };

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === "touch") return onTouchDown(e);
    touchFocus.current = false;
    if (e.button !== 0 || gesture.current) return;
    const target = e.target as Element;
    const p = local(e);
    const from = endOf(target.closest(ENDS));
    if (from) {
      if (readOnly) {
        props.onSelect(from);
        return;
      }
      gesture.current = { kind: "connect", pointerId: e.pointerId, from, start: p, moved: false };
      capture(e);
      return;
    }
    const wire = target.closest("[data-wire]");
    if (wire) {
      props.onSelect({ kind: "wire", id: wire.getAttribute("data-wire")! });
      return;
    }
    const cable = target.closest("[data-cable]");
    if (cable) {
      props.onSelect({ kind: "cable", id: cable.getAttribute("data-cable")! });
      return;
    }
    const partEl = target.closest("[data-part]");
    if (partEl) {
      const partId = partEl.getAttribute("data-part")!;
      props.onSelect({ kind: "part", id: partId });
      const part = design.parts.find((x) => x.id === partId);
      if (readOnly || !part) return;
      gesture.current = {
        kind: "move",
        pointerId: e.pointerId,
        partId,
        start: p,
        startCanvas: screenToCanvas(viewRef.current, p),
        origin: { x: part.x, y: part.y },
        startDesign: design,
        expected: design,
        moved: false,
      };
    } else {
      gesture.current = { kind: "pan", pointerId: e.pointerId, start: p, view: viewRef.current, moved: false };
    }
    capture(e);
  };

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === "touch") return onTouchMove(e);
    const g = gesture.current;
    if (!g || g.kind === "pinch" || e.pointerId !== g.pointerId) return;
    drag(g, e);
  };

  /** A pan, part move or wire drag following its pointer. */
  const drag = (g: Exclude<Gesture, { kind: "pinch" }>, e: ReactPointerEvent<SVGSVGElement>) => {
    const p = local(e);
    if (!g.moved && !far(p, g.start, e.pointerType === "touch" ? TOUCH_SLOP : DRAG_THRESHOLD)) return;
    if (!g.moved && g.kind === "pan") setPanning(true);
    if (!g.moved && g.kind === "move") setDragging(true);
    g.moved = true;
    if (g.kind === "pan") {
      setView(panBy(g.view, p.x - g.start.x, p.y - g.start.y));
      return;
    }
    const c = screenToCanvas(viewRef.current, p);
    if (g.kind === "connect") {
      const start = endPoint(design, g.from);
      if (!start) return cancelGesture(); // the pin or port went away (undo)
      setDraft({ from: start, to: c });
      const over = endAt(e);
      setDropTarget(over && canConnect(design, g.from, over) ? over : null);
      return;
    }
    const to = { x: snap(g.origin.x + c.x - g.startCanvas.x), y: snap(g.origin.y + c.y - g.startCanvas.y) };
    const next = movePart(g.startDesign, g.partId, to);
    if (next === g.expected) return;
    g.expected = next;
    props.onPreview(next);
  };

  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === "touch") return onTouchUp(e);
    const g = gesture.current;
    if (!g || g.kind === "pinch" || e.pointerId !== g.pointerId) return;
    if (g.kind === "pan" && !g.moved) props.onSelect(null);
    if (g.kind === "move" && g.moved) props.onCommit();
    if (g.kind === "connect") {
      const to = g.moved ? endAt(e) : null;
      const from = g.from;
      if (!g.moved) props.onSelect(from);
      else if (to && from.kind !== to.kind) setAnnouncement(MIXED_MESSAGE);
      else if (to?.kind === "pin" && from.kind === "pin") {
        const r = addWire(design, from.ref, to.ref); // a no-op for self and duplicate wires
        if (r.wireId) {
          props.onApply(r.design);
          props.onSelect({ kind: "wire", id: r.wireId });
        } else if (r.atLimit) {
          props.onNotice?.(WIRES_LIMIT_MESSAGE);
        }
      } else if (to?.kind === "port" && from.kind === "port") {
        const r = addCable(design, from.ref, to.ref); // a no-op for the same port or part
        if (r.cableId) {
          props.onApply(r.design);
          props.onSelect({ kind: "cable", id: r.cableId });
        } else if (r.atLimit) {
          props.onNotice?.(CABLES_LIMIT_MESSAGE);
        } else if (r.busy) {
          setAnnouncement(BUSY_MESSAGE);
        } else if (from.ref.part === to.ref.part) {
          setAnnouncement(SAME_PART_MESSAGE);
        }
      }
    }
    endGesture();
  };

  // A cancelled pointer, or capture lost without a pointerup (the element went
  // away, the window lost focus): put things back, so the canvas never sticks
  // in a gesture. After a normal pointerup the gesture is already over.
  const onPointerLost = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === "touch") {
      // A finger starts out captured by the element it touched. Capturing it
      // on the canvas makes that element report a lost capture, but the
      // canvas still has the finger.
      if (e.type === "lostpointercapture" && e.target !== e.currentTarget) return;
      // After a lift the finger is already gone, so this does nothing.
      const g = gesture.current;
      if (touches.current.delete(e.pointerId) && g && ownedBy(g, e.pointerId)) cancelGesture();
      return;
    }
    const g = gesture.current;
    if (g && g.kind !== "pinch" && e.pointerId === g.pointerId) cancelGesture();
  };

  /** Does this pointer drive the gesture (one of a pinch's two fingers)? */
  const ownedBy = (g: Gesture, pointerId: number) =>
    g.kind === "pinch" ? g.ids.includes(pointerId) : g.pointerId === pointerId;

  // Touch. A finger never selects on the way down: what it went down on is
  // acted on only if it lifts without moving (a tap), so scrolling around the
  // diagram never pops a card up. A drag pans, unless the finger went down on
  // a part that was already selected, which it moves. A second finger turns
  // the gesture into a pinch, putting back a part move already under way.

  const onTouchDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    const g = gesture.current;
    const fingers = touches.current;
    // A mouse or pen gesture owns the canvas until it ends.
    if (e.button !== 0 || (g && !fingers.has(g.kind === "pinch" ? g.ids[0] : g.pointerId))) return;
    const p = local(e);
    fingers.set(e.pointerId, p);
    capture(e);
    touchFocus.current = true;
    // On a pin or port, stop the mouse events a phone makes up after a tap:
    // their focus would open the card, and the first tap opens none.
    if ((e.target as Element).closest(ENDS)) e.preventDefault();
    if (g?.kind === "pinch") return; // a third finger joins nothing
    if (g) {
      const first = fingers.get(g.pointerId)!;
      if (g.kind === "pan") endGesture(); // the view stays where the pan took it
      else cancelGesture();
      gesture.current = { kind: "pinch", ids: [g.pointerId, e.pointerId], start: [first, p], view: viewRef.current };
      setPanning(true);
      return;
    }
    const tap: Tap = { target: tapTargetOf(e.target as Element), client: { x: e.clientX, y: e.clientY } };
    const t = tap.target;
    // Read before anything changes the selection: only a part already selected moves.
    const part =
      t.kind === "part" && !readOnly && selection?.kind === "part" && selection.id === t.id
        ? design.parts.find((x) => x.id === t.id)
        : undefined;
    gesture.current = part
      ? {
          kind: "move",
          pointerId: e.pointerId,
          partId: part.id,
          start: p,
          startCanvas: screenToCanvas(viewRef.current, p),
          origin: { x: part.x, y: part.y },
          startDesign: design,
          expected: design,
          moved: false,
          tap,
        }
      : { kind: "pan", pointerId: e.pointerId, start: p, view: viewRef.current, moved: false, tap };
  };

  const onTouchMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const fingers = touches.current;
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, local(e));
    const g = gesture.current;
    if (!g || !ownedBy(g, e.pointerId)) return;
    if (g.kind !== "pinch") return drag(g, e);
    const [a, b] = g.ids.map((id) => fingers.get(id));
    if (a && b) setView(pinchView(g.view, g.start, [a, b]), "wheel");
  };

  const onTouchUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    const fingers = touches.current;
    if (!fingers.delete(e.pointerId)) return;
    const g = gesture.current;
    if (!g || !ownedBy(g, e.pointerId)) return;
    if (g.kind === "pinch") {
      // The finger left behind pans on from where it is now, so nothing jumps.
      const rest = g.ids[0] === e.pointerId ? g.ids[1] : g.ids[0];
      const at = fingers.get(rest);
      if (!at) return endGesture();
      gesture.current = { kind: "pan", pointerId: rest, start: at, view: viewRef.current, moved: true };
      return;
    }
    if (g.kind === "move" && g.moved) props.onCommit();
    const tap = !g.moved && g.kind !== "connect" ? g.tap : undefined;
    endGesture();
    if (tap) touchTap(tap);
  };

  /**
   * A finger lifted without moving: do what a tap on that target does. Pins
   * sit closer than a fingertip, so a tap on a pin (its circle or its label)
   * or on the empty canvas takes the nearest pin or port only when it clearly
   * is the nearest, even when the finger landed on a pin. When two are about
   * as near, zoom in so the maker can tap the one they mean. When one of the
   * pins that decide it can't be seen, or the view is as close as it goes,
   * zooming wouldn't help, so say so instead. A port's pill is wide, so a tap
   * on it is that port. A tap on a part, wire or cable does what it says.
   */
  const touchTap = ({ target, client }: Tap) => {
    setNote(null);
    let t: TapTarget = target;
    if (t.kind === "canvas" || (t.kind === "end" && t.end.kind === "pin")) {
      const ends = endCentres(svgRef.current, client);
      const pick = pickNearest(ends, client);
      const say = (text: string) => {
        setNote(text);
        setAnnouncement(text);
      };
      // A winner the maker can't see, or a hidden pin about as near as it, is never picked.
      if (pick.kind !== "none" && contenders(ends, client).some((c) => c.hidden)) return say(COVERED_MESSAGE);
      if (pick.kind === "ambiguous") {
        const zoomed = zoomTo(viewRef.current, local({ clientX: client.x, clientY: client.y }), viewRef.current.zoom * 2);
        if (zoomed === viewRef.current) return say(CANT_TELL_MESSAGE);
        setView(zoomed);
        return say(AMBIGUOUS_MESSAGE);
      }
      if (pick.kind === "pick") t = { kind: "end", end: pick.item.end };
      // Nothing near: a label stands for its part; a pin's own circle (only
      // big enough to miss every centre when zoomed well in) is that pin.
      else if (t.kind === "end" && t.label) t = { kind: "part", id: t.end.ref.part };
    }
    if (t.kind === "end") return activateEnd(t.end, true);
    const first = pendingRef.current;
    if (first) {
      setPending(null);
      setAnnouncement(cancelledMessage(first));
    }
    if (t.kind === "canvas") props.onSelect(null);
    else props.onSelect({ kind: t.kind, id: t.id });
  };

  /** The hint strip's Cancel: drop the message, and a wire or cable waiting from a tap. */
  const cancelFromHint = () => {
    const first = pendingRef.current;
    setNote(null);
    if (!first || !pendingTouchRef.current) return;
    setPending(null);
    setAnnouncement(cancelledMessage(first));
  };

  /**
   * Enter/Space on a pin or port, or a tap on one: start a wire or cable, or
   * finish the one waiting. A tap's start shows in the hint strip, and so does
   * why its finish failed.
   */
  const activateEnd = (end: End, touch = false) => {
    if (readOnly) {
      props.onSelect(end);
      return;
    }
    const refuse = (english: string) => {
      const text = localizeNote(lang, english);
      setAnnouncement(text);
      if (touch) setNote(text);
    };
    // A tap starts afresh over a wire started from the keyboard; it never finishes one.
    const first = touch && !pendingTouchRef.current ? null : pendingRef.current;
    if (!first) {
      setPending(end, touch);
      setAnnouncement((touch && hintFor(design, end)) || `Choose the other ${end.kind}. Press Escape to cancel.`);
      return;
    }
    setPending(null);
    if (sameEnd(first, end)) {
      setAnnouncement(cancelledMessage(end));
      return;
    }
    if (first.kind === "pin" && end.kind === "pin") wirePins(first.ref, end.ref, refuse);
    else if (first.kind === "port" && end.kind === "port") cablePorts(first.ref, end.ref, refuse);
    else refuse(MIXED_MESSAGE);
  };

  const wirePins = (first: PinRef, ref: PinRef, refuse: (text: string) => void) => {
    const r = addWire(design, first, ref);
    if (r.atLimit) {
      // The app's notice is announced itself; say it here only without one.
      if (props.onNotice) {
        props.onNotice(WIRES_LIMIT_MESSAGE);
        setAnnouncement("");
      } else refuse(WIRES_LIMIT_MESSAGE);
      return;
    }
    if (!r.wireId) {
      const dup = design.wires.some(
        (w) => (sameRef(w.a, first) && sameRef(w.b, ref)) || (sameRef(w.a, ref) && sameRef(w.b, first)),
      );
      refuse(dup ? "Those pins are already connected." : "Couldn't add that wire.");
      return;
    }
    props.onApply(r.design);
    props.onSelect({ kind: "wire", id: r.wireId });
    setAnnouncement(`Wire added from ${pinName(design, first)} to ${pinName(design, ref)}.`);
  };

  const cablePorts = (first: PortRef, ref: PortRef, refuse: (text: string) => void) => {
    const r = addCable(design, first, ref);
    if (r.atLimit) {
      if (props.onNotice) {
        props.onNotice(CABLES_LIMIT_MESSAGE);
        setAnnouncement("");
      } else refuse(CABLES_LIMIT_MESSAGE);
      return;
    }
    if (r.busy) {
      refuse(BUSY_MESSAGE);
      return;
    }
    if (!r.cableId) {
      refuse(first.part === ref.part ? SAME_PART_MESSAGE : "Couldn't add that cable.");
      return;
    }
    props.onApply(r.design);
    props.onSelect({ kind: "cable", id: r.cableId });
    setAnnouncement(`Cable added from ${portName(design, first)} to ${portName(design, ref)}.`);
  };

  const onKeyDown = (e: ReactKeyboardEvent<SVGSVGElement>) => {
    // A part's header button: select the part and move into its card.
    const partBtn = (e.target as Element).closest("[data-part-select]");
    if (partBtn) {
      const id = partBtn.closest("[data-part]")?.getAttribute("data-part");
      if (id && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        props.onSelect({ kind: "part", id });
        setCardFocus((n) => n + 1);
      }
      return;
    }
    const cable = (e.target as Element).closest("[data-cable]");
    if (cable && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      props.onSelect({ kind: "cable", id: cable.getAttribute("data-cable")! });
      return;
    }
    const el = (e.target as Element).closest(ENDS);
    const end = endOf(el);
    if (!el || !end) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      activateEnd(end);
      return;
    }
    if (end.kind === "port") return; // each port is its own tab stop
    // Roving tabindex: arrows move between this part's pins.
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (step === undefined && e.key !== "Home" && e.key !== "End") return;
    const list = [...(el.closest("[data-part]")?.querySelectorAll<SVGGElement>("[data-pin]") ?? [])];
    const i = list.indexOf(el as SVGGElement);
    const next = e.key === "Home" ? 0 : e.key === "End" ? list.length - 1 : i + (step ?? 0);
    e.preventDefault();
    list[Math.max(0, Math.min(list.length - 1, next))]?.focus();
  };

  const onFocus = (e: FocusEvent<SVGSVGElement>) => {
    const end = endOf((e.target as Element).closest(ENDS));
    if (!end) return;
    if (end.kind === "pin") {
      const { ref } = end;
      setTabStops((s) => (s[ref.part] === ref.pin ? s : { ...s, [ref.part]: ref.pin }));
    }
    if (touchFocus.current) return;
    props.onSelect(end);
  };

  const zoomBy = useCallback(
    (factor: number) => {
      const s = size();
      setView(zoomAt(viewRef.current, { x: s.w / 2, y: s.h / 2 }, factor));
    },
    [setView, size],
  );
  useImperativeHandle(
    props.controls,
    () => ({
      zoomIn: () => zoomBy(BUTTON_ZOOM),
      zoomOut: () => zoomBy(1 / BUTTON_ZOOM),
      resetZoom: () => {
        const sz = size();
        setView(zoomTo(viewRef.current, { x: sz.w / 2, y: sz.h / 2 }, 1));
      },
      fit: () => fit(),
      cancelPending,
    }),
    [zoomBy, fit, setView, size, cancelPending],
  );

  const warnParts = useMemo(() => new Set(warnings.flatMap((w) => w.parts)), [warnings]);
  const warnWires = useMemo(() => new Set(warnings.flatMap((w) => w.wires)), [warnings]);
  const routes = useMemo(() => routeWires(design, { simple: dragging }), [design, dragging]);
  const usedPorts = useMemo(() => usedPortsByPart(design), [design.cables]);
  const hiParts = new Set(highlight?.parts ?? []);
  const hiWires = new Set(highlight?.wires ?? []);
  // The waiting pin stays named while a message about the last tap shows under it.
  const waiting = pending && pendingTouch ? hintFor(design, pending) : null;

  return (
    <div className="diagram-view">
      <svg
        ref={svgRef}
        data-canvas=""
        className={`diagram-canvas${panning ? " is-panning" : ""}${readOnly ? " is-readonly" : ""}`}
        role="group"
        aria-label="Parts and wires"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerLost}
        onLostPointerCapture={onPointerLost}
        onKeyDown={onKeyDown}
        onFocus={onFocus}
      >
        <g data-viewport="" transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
          <g data-layer="wires">
            {design.wires.map((w) => {
              const points = routes.get(w.id);
              if (!points) return null;
              return (
                <WireView
                  key={w.id}
                  id={w.id}
                  points={points}
                  type={wireType(design, w)}
                  selected={selection?.kind === "wire" && selection.id === w.id}
                  highlighted={hiWires.has(w.id)}
                  warning={warnWires.has(w.id)}
                />
              );
            })}
          </g>
          <g data-layer="cables">
            {design.cables.map((c) => {
              const shape = cableShape(design, c);
              if (!shape) return null;
              return (
                <CableView
                  key={c.id}
                  id={c.id}
                  {...shape}
                  selected={selection?.kind === "cable" && selection.id === c.id}
                  highlighted={hiWires.has(c.id)}
                  warning={warnWires.has(c.id)}
                />
              );
            })}
          </g>
          <g data-layer="parts">
            {design.parts.map((p) => (
              <PartBox
                key={p.id}
                part={p}
                selected={selection?.kind === "part" && selection.id === p.id}
                highlighted={hiParts.has(p.id)}
                warning={warnParts.has(p.id)}
                usedPorts={usedPorts.get(p.id)}
                interaction={{
                  tabStop: tabStops[p.id] ?? null,
                  pending: pending?.kind === "pin" && pending.ref.part === p.id ? endId(pending) : null,
                  target: dropTarget?.kind === "pin" && dropTarget.ref.part === p.id ? endId(dropTarget) : null,
                  pendingPort: pending?.kind === "port" && pending.ref.part === p.id ? endId(pending) : null,
                  targetPort: dropTarget?.kind === "port" && dropTarget.ref.part === p.id ? endId(dropTarget) : null,
                }}
              />
            ))}
          </g>
          {view.zoom >= LABEL_ZOOM && (
            <g data-layer="cable-labels" pointerEvents="none" aria-hidden="true">
              {design.cables.map((c) => {
                const shape = cableShape(design, c);
                if (!shape) return null;
                return (
                  <CableLabel
                    key={c.id}
                    id={c.id}
                    from={shape.from}
                    to={shape.to}
                    name={shape.name}
                    selected={selection?.kind === "cable" && selection.id === c.id}
                    highlighted={hiWires.has(c.id)}
                    warning={warnWires.has(c.id)}
                  />
                );
              })}
            </g>
          )}
          {tourPins && tourPins.length > 0 && (
            <g data-layer="tour" pointerEvents="none" aria-hidden="true">
              {tourPins.map((r) => {
                const at = pinPoint(design, r);
                if (!at) return null;
                return (
                  <circle
                    key={`${r.part}:${r.pin}`}
                    className="tour-pin-ring"
                    data-tour-pin={`${r.part}:${r.pin}`}
                    cx={at.x}
                    cy={at.y}
                    r={11}
                    pointerEvents="none"
                  />
                );
              })}
            </g>
          )}
          {draft && (
            <line
              data-draft=""
              x1={draft.from.x}
              y1={draft.from.y}
              x2={draft.to.x}
              y2={draft.to.y}
              stroke="#4A3FBF"
              strokeWidth={2}
              strokeDasharray="6 4"
              pointerEvents="none"
            />
          )}
        </g>
      </svg>
      <p className="sr-only" aria-live="polite" aria-atomic="true" data-announce="">
        {announcement}
      </p>
      <SelectionCard
        design={design}
        selection={selection}
        readOnly={readOnly}
        onApply={props.onApply}
        onSelect={props.onSelect}
        onNotice={props.onNotice}
        focusRequest={cardFocus}
      />
      {/* After the card, so the strip can keep clear of it (styles.css). */}
      {(waiting || note) && (
        <WireHint
          text={waiting ?? note ?? ""}
          note={waiting ? (note ?? undefined) : undefined}
          onDetails={waiting && pending ? () => props.onSelect(pending) : undefined}
          waiting={waiting && pending ? (pending.kind === "port" ? "cable" : "wire") : undefined}
          onCancel={cancelFromHint}
        />
      )}
      {design.parts.length === 0 && !readOnly && (
        <p className="diagram-empty">Add parts from the library on the left, then drag between pins to wire them.</p>
      )}
    </div>
  );
}
