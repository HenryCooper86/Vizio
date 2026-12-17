// The wiring diagram: part boxes, wires and cables on a pan/zoom canvas. Parts
// can be dragged to move them (one undo step per drag). Dragging from a pin to
// another pin adds a wire; so does Enter/Space on one pin, then on another.
// Ports work the same way and add a cable. What is drawn, and where, is the
// surface's (surface.ts): this diagram, or the Picture view (R186). Pins carry
// data-pin="<partId>:<pinId>", ports data-port="<partId>:<portId>".
//
// Touch is its own path: one finger pans (or moves a part that was already
// selected), two fingers pinch-zoom, and a tap acts only when the finger lifts.
// Wiring by touch is tap one pin, then the other; a strip at the top names the
// first pin. A tap on a pin or the canvas takes the nearest pin only when it
// clearly is the nearest, and zooms in otherwise. Mouse and pen work as
// described above.

import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, Ref } from "react";
import type { FocusEvent, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import type { Warning } from "../checks";
import {
  addCable,
  addWire,
  CABLES_LIMIT_MESSAGE,
  deleteCable,
  deletePart,
  deleteWire,
  WIRES_LIMIT_MESSAGE,
} from "../design/commands";
import { useLang, useUi } from "../i18n/LangProvider";
import { localizeNote } from "./knownNotices";
import type { Design, PinRef, PortRef } from "../design/types";
import { portName } from "./CableView";
import { DIAGRAM_SURFACE } from "./diagramSurface";
import type { ControlEvent, Surface } from "./surface";
import { focusPartButton, heirOf } from "./PartBox";
import { readyParts } from "../checks/ready";
import { useWarningsHidden } from "../challenges/hiding";
import type { SimVisual } from "../sim/types";
import { wireFlow } from "../checks/flow";
import { liveWires } from "../sim/liveWires";
import { LiveLegend } from "./LiveLegend";
import { BUSY_WIRES, FAR_ZOOM, movingWires } from "./motion";
import { pinName, SelectionCard } from "./SelectionCard";
import { contenders, pickNearest } from "./touchPick";
import {
  ENDS,
  endCentres,
  endOf,
  hintFor,
  pinchView,
  tapTargetOf,
  type End,
  type Point,
  type TapTarget,
} from "./touchTargets";
import { isTypingTarget, modalOpen, type Selection } from "./useDesign";
import { clampZoom, fitMargin, fitTo, panBy, screenToCanvas, zoomAt, zoomTo, type Viewport } from "./viewport";
import { WireHint } from "./WireHint";
import { paletteFor } from "./palette";
import { useTheme } from "./ThemeProvider";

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
  /** The maker panned or zoomed the view by hand (a drag, the wheel, a pinch, a tap that zoomed in). */
  onUserMove?(): void;
  /** Pins the tutorial points at; each gets a ring that follows pan and zoom. */
  tourPins?: PinRef[];
  buildConnection?: string | null;
  /** Show which way power and one-way signals run (on screen only). */
  showFlow?: boolean;
  /** The console's device visuals by part id; the layer is drawn only while the console is open. */
  sim?: ReadonlyMap<string, SimVisual>;
  /** What is drawn and where (surface.ts): the wiring diagram, or the Picture view. */
  surface?: Surface;
  /**
   * A hand on a control of a part (`data-control`, R214): a press, a drag, a
   * wheel turn or a key. It comes before selecting, moving or wiring, and a
   * control press never does any of those. For a turn, true means it was
   * taken (the wheel then doesn't zoom).
   */
  onControl?(e: ControlEvent): boolean | void;
  className?: string;
};

/**
 * What changed the zoom: the fit a design opens with ("load"), the mouse
 * wheel or a pinch ("wheel": both change it step by step), or a control (the
 * top bar's buttons, Fit).
 */
export type ZoomSource = "load" | "wheel" | "control";

/** The selected part's card opens on the right of a wide view: the room left of it. */
const besideCard = (room: { w: number; h: number }) => ({ w: Math.max(1, room.w - (room.w >= 760 ? 332 : 0)), h: room.h });

/** What the top bar can ask of the diagram. Each zooms about the middle of the view. */
export type DiagramControls = {
  zoomIn(): void;
  zoomOut(): void;
  resetZoom(): void;
  fit(): void;
  /** Moves the view by this many screen pixels; zoom stays. */
  panBy(dx: number, dy: number): void;
  /**
   * Zooms by `factor` about `about` (a point in the window, such as the middle
   * of the room left above the tutorial card), then pans by (dx, dy) screen pixels.
   */
  frame(dx: number, dy: number, factor: number, about: Point): void;
  /** Drop a wire or cable waiting for its second tap, and its hint. One started from the keyboard stays. */
  cancelPending(): void;
  /**
   * Glides the view to one part, drawn large with room beside it for its card
   * (the presentation's steps, R174); `null` glides back to the whole design.
   */
  focusPart(id: string | null): void;
};

/** How long the glide to a part takes. */
const GLIDE_MS = 420;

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
  // A hand on a part's control (R214): its middle and radius on the screen (client pixels).
  | { kind: "control"; pointerId: number; control: Control; start: Point; centre: Point; r: number; moved: boolean }
  // Two fingers: where each went down (screen), and the view then.
  | { kind: "pinch"; ids: [number, number]; start: [Point, Point]; view: Viewport };

/** A control on a part (surface.ts): which part, which of its controls, and what kind. */
type Control = { part: string; control: string; kind: string };
const CONTROLS = "[data-control]";
/** The control an element is on, if any. */
function controlOf(el: Element | null): (Control & { el: Element }) | null {
  const c = el?.closest(CONTROLS);
  const part = c?.closest("[data-part]")?.getAttribute("data-part");
  if (!c || !part) return null;
  return { el: c, part, control: c.getAttribute("data-control-id") ?? "", kind: c.getAttribute("data-control") ?? "" };
}

const DRAG_THRESHOLD = 3; // screen pixels before a press becomes a drag
// The same for a finger: a fingertip wobbles a few pixels during a tap.
const TOUCH_SLOP = 10;
const BUTTON_ZOOM = 1.25;
const snap = (n: number, grid: number) => Math.round(n / grid) * grid;
const far = (a: Point, b: Point, threshold: number) => Math.hypot(a.x - b.x, a.y - b.y) >= threshold;
const sameRef = (a: PinRef, b: PinRef) => a.part === b.part && a.pin === b.pin;
const sameEnd = (a: End, b: End) =>
  a.kind === "pin"
    ? b.kind === "pin" && sameRef(a.ref, b.ref)
    : b.kind === "port" && a.ref.part === b.ref.part && a.ref.port === b.ref.port;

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

export function Diagram(props: DiagramProps) {
  const { lang } = useLang();
  const langRef = useRef(lang); // for fit, which must not run again when the language changes
  langRef.current = lang;
  const palette = paletteFor(useTheme().theme);
  const ui = useUi();
  // For the window key handler, which is set up once.
  const uiRef = useRef(ui);
  uiRef.current = ui;
  const { design, warnings, selection, highlight, readOnly, tourPins, showFlow, sim, surface = DIAGRAM_SURFACE } = props;
  // For the callbacks that outlive a render.
  const surfaceRef = useRef(surface);
  surfaceRef.current = surface;
  const endPoint = (d: Design, e: End) => surfaceRef.current.endPoint(d, e, langRef.current);
  const pinAt = (ref: PinRef) => endPoint(design, { kind: "pin", ref });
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
  const [partsIn, setPartsIn] = useState(0); // bumped when "Connect it for me" brings parts in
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
      const b = surfaceRef.current.extent(propsRef.current.design, langRef.current) ?? { x: 0, y: 0, w: 0, h: 0 };
      const room = size();
      setView(fitTo(b, room, fitMargin(room), surfaceRef.current.limits), source);
    },
    [setView, size],
  );

  // Fit on first render, whenever a different design is loaded, and when the
  // same design opens as a shared (read-only) view or comes back from one.
  useLayoutEffect(() => fit("load"), [design.id, readOnly, fit]);

  // A glide: the view eases to a target over GLIDE_MS, the middle of the view
  // moving in a straight line across the canvas while the zoom changes evenly
  // (by ratio). The maker's own pan or zoom ends it where it is; with reduced
  // motion, or where there are no animation frames, the view just goes there.
  const glide = useRef<number | null>(null);
  const stopGlide = useCallback(() => {
    if (glide.current !== null) cancelAnimationFrame(glide.current);
    glide.current = null;
  }, []);
  useEffect(() => stopGlide, [stopGlide]);
  const glideTo = useCallback(
    (target: Viewport) => {
      stopGlide();
      const still =
        typeof requestAnimationFrame !== "function" ||
        (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
      const s = size();
      if (still || !(s.w > 0 && s.h > 0)) return setView(target);
      const mid = { x: s.w / 2, y: s.h / 2 };
      const from = viewRef.current;
      const a = screenToCanvas(from, mid);
      const b = screenToCanvas(target, mid);
      const t0 = performance.now();
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / GLIDE_MS);
        const e = 1 - (1 - k) ** 3;
        const zoom = from.zoom * (target.zoom / from.zoom) ** e;
        const c = { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e };
        setView(k === 1 ? target : { x: mid.x - c.x * zoom, y: mid.y - c.y * zoom, zoom });
        glide.current = k === 1 ? null : requestAnimationFrame(step);
      };
      glide.current = requestAnimationFrame(step);
    },
    [setView, size, stopGlide],
  );
  const focusPart = useCallback(
    (id: string | null) => {
      const d = propsRef.current.design;
      const room = size();
      const { extent, partBox, limits, focusZoom } = surfaceRef.current;
      const box = id === null ? null : partBox(d, id, langRef.current);
      if (!box) {
        const b = extent(d, langRef.current) ?? { x: 0, y: 0, w: 0, h: 0 };
        return glideTo(fitTo(b, room, fitMargin(room), limits));
      }
      const free = besideCard(room);
      const zoom = clampZoom(Math.min(focusZoom, (free.w * 0.62) / box.w, (free.h * 0.62) / box.h), limits);
      glideTo({ x: free.w / 2 - (box.x + box.w / 2) * zoom, y: free.h / 2 - (box.y + box.h / 2) * zoom, zoom });
    },
    [glideTo, size],
  );
  // Parts the card added may be out of view, or behind the card: glide to the whole design, once it has them.
  useEffect(() => {
    if (!partsIn) return;
    const room = size();
    const all = surfaceRef.current.extent(propsRef.current.design, langRef.current);
    if (all) glideTo(fitTo(all, besideCard(room), fitMargin(room), surfaceRef.current.limits));
  }, [partsIn, glideTo, size]);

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
      g.startDesign = g.moved ? surfaceRef.current.move(design, g.partId, g.origin, langRef.current) : design;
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
      // Over a knob the wheel turns it, a step a notch; a pinch (the wheel with Ctrl) still zooms.
      const c = controlOf(e.target instanceof Element ? e.target : null);
      const onControl = propsRef.current.onControl;
      if (c && onControl && e.deltaY !== 0 && !e.ctrlKey) {
        const { el: _el, ...control } = c;
        if (onControl({ ...control, phase: "turn", steps: e.deltaY < 0 ? 1 : -1 })) return;
      }
      stopGlide();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      setView(zoomAt(viewRef.current, local(e), Math.exp(-e.deltaY * unit * 0.0015), surfaceRef.current.limits), "wheel");
      propsRef.current.onUserMove?.();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [local, setView, stopGlide]);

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
    if (g.kind === "control") propsRef.current.onControl?.({ ...g.control, phase: "cancel" });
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
          setAnnouncement(uiRef.current.diagram.cancelled(pendingRef.current.kind));
          setPending(null);
        }
        return;
      }
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target) || modalOpen() || gesture.current) return;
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

  /** A press on a part's control (R214), by mouse, pen or finger: the control's, never a select, move or wire. */
  const controlDown = (e: ReactPointerEvent<SVGSVGElement>): boolean => {
    const c = props.onControl && e.button === 0 && !gesture.current ? controlOf(e.target as Element) : null;
    if (!c) return false;
    const { el, ...control } = c;
    const r = el.getBoundingClientRect();
    const centre = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const radius = Math.max(r.width, r.height) / 2 || 1;
    // A finger's press is the control's too: no made-up mouse events after it.
    if (e.pointerType === "touch") e.preventDefault();
    gesture.current = { kind: "control", pointerId: e.pointerId, control, start: local(e), centre, r: radius, moved: false };
    capture(e);
    props.onControl?.({ ...control, phase: "down", x: (e.clientX - centre.x) / radius, y: (e.clientY - centre.y) / radius });
    return true;
  };

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    stopGlide();
    if (controlDown(e)) return;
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
      const origin = surface.origin(design, partId, lang);
      if (readOnly || !origin) return;
      gesture.current = {
        kind: "move",
        pointerId: e.pointerId,
        partId,
        start: p,
        startCanvas: screenToCanvas(viewRef.current, p),
        origin,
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
    const held = gesture.current;
    if (held?.kind === "control") {
      if (e.pointerId !== held.pointerId) return;
      if (!held.moved && far(local(e), held.start, e.pointerType === "touch" ? TOUCH_SLOP : DRAG_THRESHOLD)) held.moved = true;
      if (held.moved) props.onControl?.({ ...held.control, phase: "move", x: (e.clientX - held.centre.x) / held.r, y: (e.clientY - held.centre.y) / held.r });
      return;
    }
    if (e.pointerType === "touch") return onTouchMove(e);
    const g = gesture.current;
    if (!g || g.kind === "pinch" || g.kind === "control" || e.pointerId !== g.pointerId) return;
    drag(g, e);
  };

  /** A pan, part move or wire drag following its pointer. */
  const drag = (g: Exclude<Gesture, { kind: "pinch" | "control" }>, e: ReactPointerEvent<SVGSVGElement>) => {
    const p = local(e);
    if (!g.moved && !far(p, g.start, e.pointerType === "touch" ? TOUCH_SLOP : DRAG_THRESHOLD)) return;
    if (!g.moved && g.kind === "pan") {
      setPanning(true);
      propsRef.current.onUserMove?.();
    }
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
    const to = { x: snap(g.origin.x + c.x - g.startCanvas.x, surface.snap), y: snap(g.origin.y + c.y - g.startCanvas.y, surface.snap) };
    const next = surface.move(g.startDesign, g.partId, to, lang);
    if (next === g.expected) return;
    g.expected = next;
    props.onPreview(next);
  };

  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    const held = gesture.current;
    if (held?.kind === "control") {
      if (e.pointerId !== held.pointerId) return;
      endGesture();
      props.onControl?.({ ...held.control, phase: "up", moved: held.moved });
      return;
    }
    if (e.pointerType === "touch") return onTouchUp(e);
    const g = gesture.current;
    if (!g || g.kind === "pinch" || g.kind === "control" || e.pointerId !== g.pointerId) return;
    if (g.kind === "pan" && !g.moved) props.onSelect(null);
    if (g.kind === "move" && g.moved) props.onCommit();
    if (g.kind === "connect") {
      const to = g.moved ? endAt(e) : null;
      const from = g.from;
      if (!g.moved) props.onSelect(from);
      else if (to && from.kind !== to.kind) setAnnouncement(ui.diagram.mixed);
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
          setAnnouncement(ui.diagram.busy);
        } else if (from.ref.part === to.ref.part) {
          setAnnouncement(ui.diagram.samePart);
        }
      }
    }
    endGesture();
  };

  // A cancelled pointer, or capture lost without a pointerup (the element went
  // away, the window lost focus): put things back, so the canvas never sticks
  // in a gesture. After a normal pointerup the gesture is already over.
  const onPointerLost = (e: ReactPointerEvent<SVGSVGElement>) => {
    const held = gesture.current;
    if (held?.kind === "control") {
      // The canvas taking the capture from the element under the pointer is not a loss.
      if (e.pointerId !== held.pointerId || (e.type === "lostpointercapture" && e.target !== e.currentTarget)) return;
      cancelGesture();
      return;
    }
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
    const held = t.kind === "part" && !readOnly && selection?.kind === "part" && selection.id === t.id ? t.id : null;
    const origin = held && surface.origin(design, held, lang);
    gesture.current = held && origin
      ? {
          kind: "move",
          pointerId: e.pointerId,
          partId: held,
          start: p,
          startCanvas: screenToCanvas(viewRef.current, p),
          origin,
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
    if (!g || !ownedBy(g, e.pointerId) || g.kind === "control") return;
    if (g.kind !== "pinch") return drag(g, e);
    const [a, b] = g.ids.map((id) => fingers.get(id));
    if (a && b) {
      setView(pinchView(g.view, g.start, [a, b], surface.limits), "wheel");
      props.onUserMove?.();
    }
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
    const tap = !g.moved && (g.kind === "pan" || g.kind === "move") ? g.tap : undefined;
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
      if (pick.kind !== "none" && contenders(ends, client).some((c) => c.hidden)) return say(ui.diagram.covered);
      if (pick.kind === "ambiguous") {
        const zoomed = zoomTo(viewRef.current, local({ clientX: client.x, clientY: client.y }), viewRef.current.zoom * 2, surface.limits);
        if (zoomed === viewRef.current) return say(ui.diagram.cantTell);
        setView(zoomed);
        props.onUserMove?.();
        return say(ui.diagram.ambiguous);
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
      setAnnouncement(ui.diagram.cancelled(first.kind));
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
    setAnnouncement(ui.diagram.cancelled(first.kind));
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
    // A refusal in the current language; a limit notice comes as its English text.
    const refuse = (message: string) => {
      const text = localizeNote(lang, message);
      setAnnouncement(text);
      if (touch) setNote(text);
    };
    // A tap starts afresh over a wire started from the keyboard; it never finishes one.
    const first = touch && !pendingTouchRef.current ? null : pendingRef.current;
    if (!first) {
      setPending(end, touch);
      setAnnouncement((touch && hintFor(design, end, ui, lang)) || ui.diagram.chooseOther(end.kind));
      return;
    }
    setPending(null);
    if (sameEnd(first, end)) {
      setAnnouncement(ui.diagram.cancelled(end.kind));
      return;
    }
    if (first.kind === "pin" && end.kind === "pin") wirePins(first.ref, end.ref, refuse);
    else if (first.kind === "port" && end.kind === "port") cablePorts(first.ref, end.ref, refuse);
    else refuse(ui.diagram.mixed);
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
      refuse(dup ? ui.diagram.alreadyConnected : ui.diagram.wireFailed);
      return;
    }
    props.onApply(r.design);
    props.onSelect({ kind: "wire", id: r.wireId });
    setAnnouncement(ui.diagram.wireAdded(pinName(design, first, lang), pinName(design, ref, lang)));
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
      refuse(ui.diagram.busy);
      return;
    }
    if (!r.cableId) {
      refuse(first.part === ref.part ? ui.diagram.samePart : ui.diagram.cableFailed);
      return;
    }
    props.onApply(r.design);
    props.onSelect({ kind: "cable", id: r.cableId });
    setAnnouncement(ui.diagram.cableAdded(portName(design, first, lang), portName(design, ref, lang)));
  };

  // Keys on a control (R214): Space or Enter holds it down while held, Page Up and Page Down turn it.
  const keyHeld = useRef<Control | null>(null);
  const controlKey = useCallback((e: { key: string; repeat: boolean; preventDefault(): void }, c: Control, up: boolean): boolean => {
    const onControl = propsRef.current.onControl;
    if (!onControl) return false;
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      const held = keyHeld.current;
      if (up) {
        if (!held) return true;
        keyHeld.current = null;
        onControl({ ...held, phase: "up", moved: false, key: true });
      } else if (!e.repeat && !held) {
        keyHeld.current = c;
        onControl({ ...c, phase: "down", x: 0, y: 0, key: true });
      }
      return true;
    }
    if (!up && (e.key === "PageUp" || e.key === "PageDown")) {
      e.preventDefault();
      onControl({ ...c, phase: "turn", steps: e.key === "PageUp" ? 1 : -1, key: true });
      return true;
    }
    return false;
  }, []);
  // The selected part's control, from the page itself (nothing focused) or the canvas.
  useEffect(() => {
    // A control held by a key is let go by that key wherever focus has gone, and when the window loses the keyboard.
    const letGo = () => {
      const held = keyHeld.current;
      keyHeld.current = null;
      if (held) propsRef.current.onControl?.({ ...held, phase: "up", moved: false, key: true });
    };
    const on = (up: boolean) => (e: KeyboardEvent) => {
      if (up && keyHeld.current && (e.key === " " || e.key === "Enter")) return void controlKey(e, keyHeld.current, true);
      const { selection: sel, onControl } = propsRef.current;
      if (!onControl || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target) || modalOpen()) return;
      if (sel?.kind !== "part" || (e.target !== document.body && e.target !== svgRef.current)) return;
      const c = controlOf(svgRef.current?.querySelector(`[data-part="${CSS.escape(sel.id)}"] [data-control]`) ?? null);
      if (c) controlKey(e, c, up);
    };
    const down = on(false), up = on(true);
    const hidden = () => {
      if (document.visibilityState === "hidden") letGo();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", letGo);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", letGo);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [controlKey]);

  const onKeyUp = (e: ReactKeyboardEvent<SVGSVGElement>) => {
    const c = controlOf(e.target as Element);
    if (c && keyHeld.current) controlKey(e, c, true);
  };

  const onKeyDown = (e: ReactKeyboardEvent<SVGSVGElement>) => {
    const ctl = controlOf(e.target as Element);
    if (ctl) {
      const { el: _el, ...c } = ctl;
      if (controlKey(e, c, false)) return;
    }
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
      setView(zoomAt(viewRef.current, { x: s.w / 2, y: s.h / 2 }, factor, surfaceRef.current.limits));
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
        setView(zoomTo(viewRef.current, { x: sz.w / 2, y: sz.h / 2 }, 1, surfaceRef.current.limits));
      },
      fit: () => fit(),
      panBy: (dx, dy) => setView(panBy(viewRef.current, dx, dy)),
      frame: (dx, dy, factor, about) => {
        const zoomed = zoomAt(viewRef.current, local({ clientX: about.x, clientY: about.y }), factor, surfaceRef.current.limits);
        setView(panBy(zoomed, dx, dy));
      },
      cancelPending,
      focusPart,
    }),
    [zoomBy, fit, setView, size, local, cancelPending, focusPart],
  );

  // While a challenge hides the warnings, no part or wire is marked, and no part glows (a part that
  // does not glow would point at the fault); the glow and the "Ready" line return when it is solved.
  const hidden = useWarningsHidden();
  const warnParts = useMemo(() => new Set(hidden ? [] : warnings.flatMap((w) => w.parts)), [warnings, hidden]);
  const warnWires = useMemo(() => new Set(hidden ? [] : warnings.flatMap((w) => w.wires)), [warnings, hidden]);
  const ready = useMemo(() => (hidden ? new Set<string>() : readyParts(design, warnings)), [design, warnings, hidden]);
  // While the console runs, what each wire carries now (R166); not while a part is dragged.
  const live = useMemo(() => (sim && !dragging ? liveWires(design, sim) : null), [sim, dragging, design]);
  const isLive = !!live && live.size > 0;
  // One look at a time (R195): while the console runs, the live wires replace Show flow; a wave's or a
  // motor's dashes then march the way Show flow would have them. Skipped while a part is dragged too.
  const flows = useMemo(() => (showFlow && !dragging && !isLive ? wireFlow(design) : null), [showFlow, dragging, isLive, design]);
  const busy = movingWires(flows, live) > BUSY_WIRES;
  const hiParts = new Set(highlight?.parts ?? []);
  const hiWires = new Set(highlight?.wires ?? []);
  const buildEnds = [];
  if (props.buildConnection) {
    hiWires.add(props.buildConnection);
    const wire = design.wires.find((w) => w.id === props.buildConnection);
    const cable = design.cables.find((c) => c.id === props.buildConnection);
    if (wire) buildEnds.push(pinAt(wire.a), pinAt(wire.b));
    if (cable) buildEnds.push(endPoint(design, { kind: "port", ref: cable.a }), endPoint(design, { kind: "port", ref: cable.b }));
  }
  // The waiting pin stays named while a message about the last tap shows under it.
  const waiting = pending && pendingTouch ? hintFor(design, pending, ui, lang) : null;

  return (
    <div
      className={`diagram-view${view.zoom < FAR_ZOOM ? " is-far" : ""}${busy ? " is-busy" : ""}${isLive ? " is-live" : ""}${props.className ? ` ${props.className}` : ""}`}
      style={{ "--grid-x": `${view.x}px`, "--grid-y": `${view.y}px`, "--grid-zoom": view.zoom } as CSSProperties}
    >
      <svg
        ref={svgRef}
        data-canvas=""
        className={`diagram-canvas${panning ? " is-panning" : ""}${readOnly ? " is-readonly" : ""}`}
        role="group"
        aria-label={surface.label?.(design, lang) ?? ui.diagram.canvas}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerLost}
        onLostPointerCapture={onPointerLost}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onFocus={onFocus}
      >
        <g data-viewport="" transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
          {surface.layers({
            design, lang, palette, selection, hiParts, hiWires, warnParts, warnWires, ready, flows, live, sim, dragging, tabStops,
            pending, dropTarget, readOnly, connecting: !!draft || !!pending, zoom: view.zoom,
          })}
          {buildEnds.length > 0 && (
            <g data-layer="build-endpoints" pointerEvents="none" aria-hidden="true">
              {buildEnds.map((end, i) => end && <circle key={i} cx={end.x} cy={end.y} r={10}
                fill="none" stroke={palette.accent} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />)}
            </g>
          )}
          {tourPins && tourPins.length > 0 && (
            <g data-layer="tour" pointerEvents="none" aria-hidden="true">
              {tourPins.map((r) => {
                const at = pinAt(r);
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
              stroke={palette.accent}
              strokeWidth={2}
              strokeDasharray="6 4"
              pointerEvents="none"
            />
          )}
        </g>
      </svg>
      {isLive && <LiveLegend live={live} palette={palette} />}
      <p className="sr-only" aria-live="polite" aria-atomic="true" data-announce="">
        {announcement}
      </p>
      <SelectionCard
        design={design}
        selection={selection}
        readOnly={readOnly}
        ready={ready}
        onApply={props.onApply}
        onSelect={props.onSelect}
        onNotice={props.onNotice}
        focusRequest={cardFocus}
        onPartsAdded={() => setPartsIn((n) => n + 1)}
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
    </div>
  );
}
