// The wiring diagram: part boxes and wires on a pan/zoom canvas. Parts can be
// dragged to move them (one undo step per drag). Dragging from a pin to
// another pin adds a wire; so does Enter/Space on one pin, then on another.
// Pins carry data-pin="<partId>:<pinId>".

import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Ref } from "react";
import type { FocusEvent, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import type { Warning } from "../checks";
import { addWire, deleteCable, deletePart, deleteWire, movePart, WIRES_LIMIT_MESSAGE } from "../design/commands";
import type { Design, PinRef } from "../design/types";
import { wireType } from "../tables/pinTable";
import { designBounds, pinPoint } from "./layout";
import { PartBox } from "./PartBox";
import { routeWires } from "./routing";
import { pinName, SelectionCard } from "./SelectionCard";
import { isTypingTarget, type Selection } from "./useDesign";
import { fitTo, panBy, screenToCanvas, zoomAt, zoomTo, type Viewport } from "./viewport";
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
  /** Reports the zoom level whenever it changes (1 = 100%). */
  onZoomChange?(zoom: number): void;
};

/** What the top bar can ask of the diagram. Each zooms about the middle of the view. */
export type DiagramControls = {
  zoomIn(): void;
  zoomOut(): void;
  resetZoom(): void;
  fit(): void;
};

type Point = { x: number; y: number };
type Gesture =
  | { kind: "pan"; pointerId: number; start: Point; view: Viewport; moved: boolean }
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
    }
  | { kind: "wire"; pointerId: number; from: PinRef; start: Point; moved: boolean };

const DRAG_THRESHOLD = 3; // screen pixels before a press becomes a drag
const SNAP = 10;
const BUTTON_ZOOM = 1.25;
const snap = (n: number) => Math.round(n / SNAP) * SNAP;
const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) >= DRAG_THRESHOLD;
const sameRef = (a: PinRef, b: PinRef) => a.part === b.part && a.pin === b.pin;
const refKey = (r: PinRef) => `${r.part}:${r.pin}`;

function refOf(el: Element | null | undefined): PinRef | null {
  const v = el?.getAttribute("data-pin");
  const i = v ? v.indexOf(":") : -1;
  return v && i > 0 ? { part: v.slice(0, i), pin: v.slice(i + 1) } : null;
}

/**
 * The pin under the pointer. With pointer capture the event's target is the
 * canvas, so ask the document what's at that point; fall back to the target
 * (jsdom has no layout, and without capture the target is what's under it).
 */
function pinAt(e: { clientX: number; clientY: number; target: EventTarget }): PinRef | null {
  const hit = typeof document.elementFromPoint === "function" ? document.elementFromPoint(e.clientX, e.clientY) : null;
  const target = e.target instanceof Element ? e.target : null;
  return refOf(hit?.closest("[data-pin]") ?? target?.closest("[data-pin]"));
}

const canWire = (d: Design, a: PinRef, b: PinRef) => addWire(d, a, b).wireId !== null;

export function Diagram(props: DiagramProps) {
  const { design, warnings, selection, highlight, readOnly } = props;
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setViewState] = useState<Viewport>({ x: 0, y: 0, zoom: 1 });
  const viewRef = useRef(view);
  const gesture = useRef<Gesture | null>(null);
  const [panning, setPanning] = useState(false);
  // A part is being dragged: wires take the cheap route until it's dropped.
  const [dragging, setDragging] = useState(false);
  // A wire being dragged: the live line (canvas points) and the pin it would land on.
  const [draft, setDraft] = useState<{ from: Point; to: Point } | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  // Keyboard wiring: the first pin, waiting for the second.
  const [pending, setPendingState] = useState<PinRef | null>(null);
  const pendingRef = useRef<PinRef | null>(null);
  const [tabStops, setTabStops] = useState<Record<string, string>>({});
  const [announcement, setAnnouncement] = useState("");
  const [cardFocus, setCardFocus] = useState(0); // bumped to focus the selection card
  const propsRef = useRef(props);
  propsRef.current = props;

  const setPending = useCallback((r: PinRef | null) => {
    pendingRef.current = r;
    setPendingState(r);
  }, []);

  const setView = useCallback((v: Viewport) => {
    const zoomed = v.zoom !== viewRef.current.zoom;
    viewRef.current = v;
    setViewState(v);
    if (zoomed) propsRef.current.onZoomChange?.(v.zoom);
  }, []);

  const local = useCallback((e: { clientX: number; clientY: number }): Point => {
    const r = svgRef.current?.getBoundingClientRect();
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) };
  }, []);

  const size = useCallback(() => {
    const r = svgRef.current?.getBoundingClientRect();
    return { w: r?.width ?? 0, h: r?.height ?? 0 };
  }, []);

  const fit = useCallback(() => {
    const b = designBounds(propsRef.current.design) ?? { x: 0, y: 0, w: 0, h: 0 };
    setView(fitTo(b, size()));
  }, [setView, size]);

  // Fit on first render, whenever a different design is loaded, and when the
  // same design opens as a shared (read-only) view or comes back from one.
  useLayoutEffect(fit, [design.id, readOnly, fit]);

  useEffect(() => {
    const s = size();
    propsRef.current.onCenterChange?.(screenToCanvas(view, { x: s.w / 2, y: s.h / 2 }));
  }, [view, size]);

  // A change we didn't ask for (undo, redo, load) during a drag ends the drag.
  // Layout effect: it runs before the browser can deliver the next pointer event.
  useLayoutEffect(() => {
    const g = gesture.current;
    if (g?.kind === "move" && design !== g.expected) {
      gesture.current = null;
      setDragging(false);
    }
  }, [design]);

  // React's onWheel is passive, so it can't stop the page from scrolling.
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      setView(zoomAt(viewRef.current, local(e), Math.exp(-e.deltaY * unit * 0.0015)));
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
    endGesture();
  }, [endGesture, setView]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (gesture.current) {
          e.preventDefault();
          cancelGesture();
        } else if (pendingRef.current) {
          e.preventDefault();
          setPending(null);
          setAnnouncement("Wire cancelled.");
        }
        return;
      }
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target) || gesture.current) return;
      const { design: d, selection: sel, readOnly: ro, onApply, onSelect } = propsRef.current;
      if (ro || !sel || sel.kind === "pin" || sel.kind === "port") return;
      e.preventDefault();
      onApply(
        sel.kind === "part"
          ? deletePart(d, sel.id)
          : sel.kind === "cable"
            ? deleteCable(d, sel.id)
            : deleteWire(d, sel.id),
      );
      onSelect(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cancelGesture, setPending]);

  const capture = (e: ReactPointerEvent<SVGSVGElement>) => {
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Not every environment supports capture; moves still reach the canvas.
    }
  };

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 || gesture.current) return;
    const target = e.target as Element;
    const p = local(e);
    const from = refOf(target.closest("[data-pin]"));
    if (from) {
      if (readOnly) {
        props.onSelect({ kind: "pin", ref: from });
        return;
      }
      gesture.current = { kind: "wire", pointerId: e.pointerId, from, start: p, moved: false };
      capture(e);
      return;
    }
    const wire = target.closest("[data-wire]");
    if (wire) {
      props.onSelect({ kind: "wire", id: wire.getAttribute("data-wire")! });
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
    const g = gesture.current;
    if (!g || e.pointerId !== g.pointerId) return;
    const p = local(e);
    if (!g.moved && !far(p, g.start)) return;
    if (!g.moved && g.kind === "pan") setPanning(true);
    if (!g.moved && g.kind === "move") setDragging(true);
    g.moved = true;
    if (g.kind === "pan") {
      setView(panBy(g.view, p.x - g.start.x, p.y - g.start.y));
      return;
    }
    const c = screenToCanvas(viewRef.current, p);
    if (g.kind === "wire") {
      const start = pinPoint(design, g.from);
      if (!start) return cancelGesture(); // the pin went away (undo)
      setDraft({ from: start, to: c });
      const over = pinAt(e);
      setDropTarget(over && canWire(design, g.from, over) ? refKey(over) : null);
      return;
    }
    const to = { x: snap(g.origin.x + c.x - g.startCanvas.x), y: snap(g.origin.y + c.y - g.startCanvas.y) };
    const next = movePart(g.startDesign, g.partId, to);
    if (next === g.expected) return;
    g.expected = next;
    props.onPreview(next);
  };

  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    const g = gesture.current;
    if (!g || e.pointerId !== g.pointerId) return;
    if (g.kind === "pan" && !g.moved) props.onSelect(null);
    if (g.kind === "move" && g.moved) props.onCommit();
    if (g.kind === "wire") {
      const to = g.moved ? pinAt(e) : null;
      if (!g.moved) props.onSelect({ kind: "pin", ref: g.from });
      else if (to) {
        const r = addWire(design, g.from, to); // a no-op for self and duplicate wires
        if (r.wireId) {
          props.onApply(r.design);
          props.onSelect({ kind: "wire", id: r.wireId });
        } else if (r.atLimit) {
          props.onNotice?.(WIRES_LIMIT_MESSAGE);
        }
      }
    }
    endGesture();
  };

  // A cancelled pointer, or capture lost without a pointerup (the element went
  // away, the window lost focus): put things back, so the canvas never sticks
  // in a gesture. After a normal pointerup the gesture is already over.
  const onPointerLost = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (gesture.current && e.pointerId === gesture.current.pointerId) cancelGesture();
  };

  /** Enter/Space on a pin: start a wire, or finish the one waiting. */
  const activatePin = (ref: PinRef) => {
    if (readOnly) {
      props.onSelect({ kind: "pin", ref });
      return;
    }
    const first = pendingRef.current;
    if (!first) {
      setPending(ref);
      setAnnouncement("Choose the other pin. Press Escape to cancel.");
      return;
    }
    setPending(null);
    if (sameRef(first, ref)) {
      setAnnouncement("Wire cancelled.");
      return;
    }
    const r = addWire(design, first, ref);
    if (r.atLimit) {
      // The app's notice is announced itself; say it here only without one.
      if (props.onNotice) props.onNotice(WIRES_LIMIT_MESSAGE);
      setAnnouncement(props.onNotice ? "" : WIRES_LIMIT_MESSAGE);
      return;
    }
    if (!r.wireId) {
      const dup = design.wires.some(
        (w) => (sameRef(w.a, first) && sameRef(w.b, ref)) || (sameRef(w.a, ref) && sameRef(w.b, first)),
      );
      setAnnouncement(dup ? "Those pins are already connected." : "Couldn't add that wire.");
      return;
    }
    props.onApply(r.design);
    props.onSelect({ kind: "wire", id: r.wireId });
    setAnnouncement(`Wire added from ${pinName(design, first)} to ${pinName(design, ref)}.`);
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
    const el = (e.target as Element).closest("[data-pin]");
    const ref = refOf(el);
    if (!el || !ref) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      activatePin(ref);
      return;
    }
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
    const ref = refOf((e.target as Element).closest("[data-pin]"));
    if (!ref) return;
    setTabStops((s) => (s[ref.part] === ref.pin ? s : { ...s, [ref.part]: ref.pin }));
    props.onSelect({ kind: "pin", ref });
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
      fit,
    }),
    [zoomBy, fit, setView, size],
  );

  const warnParts = useMemo(() => new Set(warnings.flatMap((w) => w.parts)), [warnings]);
  const warnWires = useMemo(() => new Set(warnings.flatMap((w) => w.wires)), [warnings]);
  const routes = useMemo(() => routeWires(design, { simple: dragging }), [design, dragging]);
  const usedPorts = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const c of design.cables)
      for (const end of [c.a, c.b]) {
        if (!m.has(end.part)) m.set(end.part, new Set());
        m.get(end.part)!.add(end.port);
      }
    return m;
  }, [design.cables]);
  const hiParts = new Set(highlight?.parts ?? []);
  const hiWires = new Set(highlight?.wires ?? []);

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
                  pending: pending?.part === p.id ? pending.pin : null,
                  target: dropTarget?.startsWith(`${p.id}:`) ? dropTarget.slice(p.id.length + 1) : null,
                }}
              />
            ))}
          </g>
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
      {design.parts.length === 0 && !readOnly && (
        <p className="diagram-empty">Add parts from the library on the left, then drag between pins to wire them.</p>
      )}
    </div>
  );
}
