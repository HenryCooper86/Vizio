// The wiring diagram: part boxes and wires on a pan/zoom canvas. Parts can be
// dragged to move them (one undo step per drag). Wiring gestures on pins come
// in Task 16; pins carry data-pin="<partId>:<pinId>" for that.

import { Maximize, ZoomIn, ZoomOut } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import type { Warning } from "../checks";
import { movePart } from "../design/commands";
import type { Design } from "../design/types";
import { wireType } from "../tables/pinTable";
import { designBounds } from "./layout";
import { PartBox } from "./PartBox";
import { routeWires } from "./routing";
import type { Selection } from "./useDesign";
import { fitTo, panBy, screenToCanvas, zoomAt, type Viewport } from "./viewport";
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
  onApply(d: Design): void; // used by wiring gestures (Task 16)
  /** Reports the canvas point at the middle of the view, for placing new parts. */
  onCenterChange?(p: { x: number; y: number }): void;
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
    };

const DRAG_THRESHOLD = 3; // screen pixels before a press becomes a drag
const SNAP = 10;
const BUTTON_ZOOM = 1.25;
const snap = (n: number) => Math.round(n / SNAP) * SNAP;
const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) >= DRAG_THRESHOLD;

export function Diagram(props: DiagramProps) {
  const { design, warnings, selection, highlight, readOnly } = props;
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setViewState] = useState<Viewport>({ x: 0, y: 0, zoom: 1 });
  const viewRef = useRef(view);
  const gesture = useRef<Gesture | null>(null);
  const [panning, setPanning] = useState(false);
  const propsRef = useRef(props);
  propsRef.current = props;

  const setView = useCallback((v: Viewport) => {
    viewRef.current = v;
    setViewState(v);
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

  // Fit on first render and whenever a different design is loaded.
  useLayoutEffect(fit, [design.id, fit]);

  useEffect(() => {
    const s = size();
    propsRef.current.onCenterChange?.(screenToCanvas(view, { x: s.w / 2, y: s.h / 2 }));
  }, [view, size]);

  // A change we didn't ask for (undo, redo, load) during a drag ends the drag.
  // Layout effect: it runs before the browser can deliver the next pointer event.
  useLayoutEffect(() => {
    const g = gesture.current;
    if (g?.kind === "move" && design !== g.expected) gesture.current = null;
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
      if (e.key === "Escape" && gesture.current) {
        e.preventDefault();
        cancelGesture();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cancelGesture]);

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
    if (target.closest("[data-pin]")) return; // wiring gestures: Task 16
    const p = local(e);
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
    g.moved = true;
    if (g.kind === "pan") {
      setView(panBy(g.view, p.x - g.start.x, p.y - g.start.y));
      return;
    }
    const c = screenToCanvas(viewRef.current, p);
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
    endGesture();
  };

  const onPointerCancel = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (gesture.current && e.pointerId === gesture.current.pointerId) cancelGesture();
  };

  const zoomBy = (factor: number) => {
    const s = size();
    setView(zoomAt(viewRef.current, { x: s.w / 2, y: s.h / 2 }, factor));
  };

  const warnParts = useMemo(() => new Set(warnings.flatMap((w) => w.parts)), [warnings]);
  const warnWires = useMemo(() => new Set(warnings.flatMap((w) => w.wires)), [warnings]);
  const routes = useMemo(() => routeWires(design), [design]);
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
        onPointerCancel={onPointerCancel}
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
              />
            ))}
          </g>
        </g>
      </svg>
      {design.parts.length === 0 && (
        <p className="diagram-empty">No parts yet. Add parts from the parts library to start.</p>
      )}
      <div className="diagram-tools">
        <button type="button" className="icon-btn" aria-label="Zoom out" title="Zoom out" onClick={() => zoomBy(1 / BUTTON_ZOOM)}>
          <ZoomOut aria-hidden size={18} />
        </button>
        <span className="zoom-level">
          {Math.round(view.zoom * 100)}%
        </span>
        <button type="button" className="icon-btn" aria-label="Zoom in" title="Zoom in" onClick={() => zoomBy(BUTTON_ZOOM)}>
          <ZoomIn aria-hidden size={18} />
        </button>
        <button type="button" className="icon-btn" aria-label="Fit to content" title="Fit to content" onClick={fit}>
          <Maximize aria-hidden size={18} />
        </button>
      </div>
    </div>
  );
}
