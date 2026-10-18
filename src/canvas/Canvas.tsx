import { robotAssembly } from "../robotics/registry";
import { RobotPartControls } from "./RobotPartControls";
import { VisualStyleControl } from "../components/VisualStyleControl";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { flushSync } from "react-dom";
import { Minus, Plus, Maximize, CarFront, ChevronDown } from "lucide-react";
import type { Editor } from "../editor/useEditor";
import { isTypingTarget } from "../editor/useEditor";
import type { ComponentItem, Item, Point, Viewport } from "../model/types";
import { allItems } from "../editor/commands";
import {
  center,
  clamp,
  contentBounds,
  fitViewport,
  itemBounds,
  itemLocalBounds,
  renderedHeight,
  rotate,
  screenToWorld,
  zoomAt,
  type Bounds,
} from "../editor/geometry";
import { boundsOverlap, selectionBounds } from "../editor/selection";
import { makeComponent, makeNote } from "../model/projects";
import { ASSETS, VEHICLES } from "../assets/catalog";
import { customModelsOf, modelMeta } from "../assets/modelStore";
import { CustomArt } from "../assets/CustomArt";
import {
  findCompatibleMounts,
  hostNear,
  mountPlacement2d,
  resolveHost,
} from "../assets/interactions";
import { ComponentArt } from "../assets/ComponentArt";
import { Scene, itemTransform } from "./Scene";
import { CanvasToolbar } from "../components/CanvasToolbar";
import { MountChooser } from "../components/MountChooser";
import { connectionRoute } from "../editor/connectionGeometry";
import { ConnectionControls } from "./ConnectionControls";
import { useConnectionGesture } from "./useConnectionGesture";
type Gesture = {
  pointer: number;
  start: Point;
  viewport: Viewport;
  mode: "move" | "resize" | "pan" | "marquee";
  item?: Item;
  corner?: [number, number];
  ids?: string[];
  /** Marquee only: the 4px drag threshold has been crossed. */
  dragged?: boolean;
  /** Marquee only: latest pointer endpoint in screen space, kept synchronous. */
  end?: Point;
};
export function Canvas({
  editor,
  onOpenLibrary,
  chrome = { tools: true, views: true },
}: {
  editor: Editor;
  onOpenLibrary?: () => void;
  chrome?: { tools: boolean; views: boolean };
}) {
  const svg = useRef<SVGSVGElement>(null),
    section = useRef<HTMLElement>(null),
    gesture = useRef<Gesture | null>(null),
    space = useRef(false),
    latest = useRef(editor);
  latest.current = editor;
  const [grid, setGrid] = useState(true),
    [snap, setSnap] = useState(false),
    [source, setSource] = useState<string | null>(null),
    [hoveredItem, setHoveredItem] = useState<string | null>(null),
    [hoveredMount, setHoveredMount] = useState<string | null>(null),
    [marquee, setMarquee] = useState<Bounds | null>(null);
  const connections = useConnectionGesture(editor, svg);
  const onHoverMount = useCallback(
    (id: string | null) => setHoveredMount(id),
    [],
  );
  const local = (x: number, y: number) => {
    const r = svg.current!.getBoundingClientRect();
    return { x: x - r.left, y: y - r.top };
  };
  const dimensions = () => {
    const r = svg.current?.getBoundingClientRect();
    return { width: r?.width || 1000, height: r?.height || 700 };
  };
  const fit = useCallback(() => {
    const { width, height } = dimensions();
    latest.current.setViewport(
      fitViewport(contentBounds(latest.current.project), width, height),
    );
  }, []);
  useEffect(() => {
    fit();
    setSource(null);
    gesture.current = null;
    setMarquee(null);
  }, [editor.project.id, fit]);
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    let previous = el.getBoundingClientRect();
    const update = () => {
      const next = el.getBoundingClientRect();
      if (next.width <= 0 || next.height <= 0) return;
      const dx = (next.width - previous.width) / 2;
      const dy = (next.height - previous.height) / 2;
      previous = next;
      if (!dx && !dy) return;
      gesture.current = null;
      setMarquee(null);
      latest.current.cancelGesture();
      latest.current.setViewport((v) => ({
        ...v,
        x: v.x + dx,
        y: v.y + dy,
      }));
    };
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(el);
    window.addEventListener("resize", update);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, []);
  useEffect(() => {
    if (editor.tool !== "connect") setSource(null);
  }, [editor.tool]);
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (gesture.current) return;
      const r = el.getBoundingClientRect(),
        p = { x: e.clientX - r.left, y: e.clientY - r.top };
      latest.current.setViewport((v) =>
        zoomAt(v, p, v.zoom * Math.exp(-e.deltaY * 0.0015)),
      );
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);
  useEffect(() => {
    const cancel = () => {
      gesture.current = null;
      setMarquee(null);
      space.current = false;
      latest.current.cancelGesture();
    };
    const down = (e: KeyboardEvent) => {
      const chrome =
        e.defaultPrevented ||
        isTypingTarget(e.target) ||
        (e.target instanceof Element &&
          e.target.closest('button,a[href],[role="button"],[role="dialog"]'));
      // Escape abandons an in-flight marquee even while a toolbar button
      // still holds focus; every other key stays inert over focused chrome.
      if (
        e.key === "Escape" &&
        (!chrome || gesture.current?.mode === "marquee")
      ) {
        cancel();
        setSource(null);
        latest.current.setMountPrompt(null);
        latest.current.setTool("select");
        return;
      }
      if (chrome) return;
      if (e.code === "Space") {
        e.preventDefault();
        space.current = true;
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") space.current = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", cancel);
    };
  }, []);
  // Unmounting (for example switching to the 3D view) must not strand the
  // editor with marquee ownership; the selection stays exactly as it was.
  useEffect(
    () => () => {
      if (gesture.current?.mode === "marquee")
        latest.current.cancelGesture();
    },
    [],
  );
  function start(e: ReactPointerEvent<SVGSVGElement>) {
    if (gesture.current || (e.button !== 0 && e.button !== 1)) return;
    // Commit focused inspector drafts before selection changes or a gesture starts.
    if (
      document.activeElement instanceof HTMLElement &&
      isTypingTarget(document.activeElement)
    ) {
      flushSync(() => (document.activeElement as HTMLElement).blur());
    }
    const editor = latest.current;
    const hit = (e.target as Element).closest("[data-hit-id]"),
      id = hit?.getAttribute("data-hit-id"),
      item = allItems(editor.project).find((i) => i.id === id),
      p = local(e.clientX, e.clientY);
    if (e.button === 1 || space.current || editor.tool === "pan") {
      e.preventDefault();
      gesture.current = {
        pointer: e.pointerId,
        start: p,
        viewport: editor.viewport,
        mode: "pan",
      };
      svg.current?.setPointerCapture(e.pointerId);
      return;
    }
    if (connections.start(e)) {
      setSource(null);
      return;
    }
    if (editor.tool === "note") {
      const note = makeNote(screenToWorld(p, editor.viewport));
      editor.dispatch({ type: "add", item: note });
      editor.setSelection(note.id);
      editor.setTool("select");
      return;
    }
    if (editor.tool === "connect") {
      if (item?.kind === "component") {
        if (!source) setSource(item.id);
        else if (source !== item.id) {
          editor.dispatch({ type: "connect", source, target: item.id });
          setSource(null);
        }
      }
      return;
    }
    // Blank canvas in Select drags a marquee over whole assets. Checked
    // before the Shift branch so a Shift drag on empty space unions the
    // existing selection instead of toggling it away on pointerdown. The
    // marquee only starts when it wins editor ownership: another surface's
    // preview (a joint drag, a second pointer) must not be cancelled by it.
    if (!id && editor.tool === "select") {
      if (!editor.beginGesture()) return;
      e.preventDefault();
      gesture.current = {
        pointer: e.pointerId,
        start: p,
        viewport: editor.viewport,
        mode: "marquee",
      };
      svg.current?.setPointerCapture(e.pointerId);
      return;
    }
    if (e.shiftKey) {
      editor.setSelection(id ?? null, true);
      return;
    }
    const partId = (e.target as Element)
      .closest("[data-robot-part-id]")
      ?.getAttribute("data-robot-part-id");
    if (item?.kind === "component" && partId) {
      editor.selectRobotPart(item.id, partId);
      return;
    }
    if (editor.partSelection) editor.setSelection(id ?? null);
    const groupIds = item?.groupId
      ? editor.project.items
          .filter((i) => i.groupId === item.groupId)
          .map((i) => i.id)
      : id
        ? [id]
        : [];
    const ids =
      id && editor.selectedIds.includes(id) ? editor.selectedIds : groupIds;
    if (!id || !editor.selectedIds.includes(id))
      editor.setSelection(id ?? null);
    if (!item || item.locked) return;
    e.preventDefault();
    const handle = (e.target as Element)
      .closest("[data-corner]")
      ?.getAttribute("data-corner");
    // A simultaneous input may already own the preview; abort the drag
    // instead of cancelling that owner's gesture.
    if (!editor.beginGesture()) return;
    gesture.current = {
      pointer: e.pointerId,
      start: screenToWorld(p, editor.viewport),
      viewport: editor.viewport,
      mode: handle ? "resize" : "move",
      item,
      ids,
      corner: handle
        ? (handle.split(",").map(Number) as [number, number])
        : undefined,
    };
    svg.current?.setPointerCapture(e.pointerId);
  }
  function move(e: ReactPointerEvent<SVGSVGElement>) {
    const hit = (e.target as Element).closest("[data-hit-id],[data-port-item]");
    setHoveredItem(
      hit?.getAttribute("data-hit-id") ??
        hit?.getAttribute("data-port-item") ??
        null,
    );
    const g = gesture.current;
    const p = local(e.clientX, e.clientY);
    // Pending tap/keyboard connections can remain open while reaching other assets.
    if (g?.mode === "pan" && g.pointer === e.pointerId) {
      editor.setViewport({
        ...g.viewport,
        x: g.viewport.x + p.x - g.start.x,
        y: g.viewport.y + p.y - g.start.y,
      });
      return;
    }
    if (g?.mode === "marquee" && g.pointer === e.pointerId) {
      // Below the threshold it may still become a plain click; the marquee
      // only appears (and latches) once the drag is real. The endpoint lives
      // on the gesture itself, so a release arriving before React re-renders
      // still commits the rectangle the pointer actually reached.
      if (!g.dragged && Math.hypot(p.x - g.start.x, p.y - g.start.y) < 4)
        return;
      g.dragged = true;
      g.end = p;
      setMarquee(selectionBounds(g.start, p));
      return;
    }
    if (connections.move(e)) return;
    if (!g || g.pointer !== e.pointerId) return;
    const world = screenToWorld(p, g.viewport),
      item = g.item!,
      dx = world.x - g.start.x,
      dy = world.y - g.start.y;
    const snapped = (v: number) => (snap ? Math.round(v / 10) * 10 : v);
    if (g.mode === "move")
      editor.previewGesture({
        type: "moveMany",
        ids: g.ids ?? [item.id],
        dx: snapped(item.x + dx) - item.x,
        dy: snapped(item.y + dy) - item.y,
      });
    else {
      const [sx, sy] = g.corner!,
        delta = rotate({ x: dx, y: dy }, -item.rotation),
        width = clamp(snapped(item.width + sx * delta.x), 8, 10000),
        height = clamp(snapped(renderedHeight(item) + sy * delta.y), 8, 10000);
      const c = center(item),
        anchor = rotate(
          { x: (-sx * item.width) / 2, y: (-sy * renderedHeight(item)) / 2 },
          item.rotation,
        ),
        offset = rotate(
          { x: (sx * width) / 2, y: (sy * height) / 2 },
          item.rotation,
        );
      editor.previewGesture({
        type: "patch",
        id: item.id,
        patch: {
          width,
          height,
          x: c.x + anchor.x + offset.x - width / 2,
          y: c.y + anchor.y + offset.y - height / 2,
        },
      });
    }
  }
  function finish(e: ReactPointerEvent<SVGSVGElement>, cancel = false) {
    if (connections.finish(e, cancel)) return;
    const g = gesture.current;
    if (!g || g.pointer !== e.pointerId) return;
    gesture.current = null;
    if (g.mode === "marquee") {
      // The marquee owns the gesture but never commits a document change:
      // releasing ownership comes first, and only a real release selects.
      // Cancelling keeps whatever was selected before the drag. The
      // rectangle comes from the gesture's synchronous endpoint, never from
      // render state a same-frame move might not have flushed yet.
      if (!cancel) {
        g.end = local(e.clientX, e.clientY);
        g.dragged ||= Math.hypot(g.end.x - g.start.x, g.end.y - g.start.y) >= 4;
      }
      setMarquee(null);
      editor.cancelGesture();
      if (!cancel && g.dragged) {
        const world = selectionBounds(
          screenToWorld(g.start, g.viewport),
          screenToWorld(g.end!, g.viewport),
        );
        editor.selectItems(
          allItems(editor.project)
            .filter((item) => boundsOverlap(itemBounds(item), world))
            .map((item) => item.id),
          e.shiftKey,
        );
      } else if (!cancel) {
        // A completed blank click clears normally; Shift keeps the roots.
        editor.setSelection(null, e.shiftKey);
      }
    } else if (g.mode !== "pan") {
      if (cancel) editor.cancelGesture();
      else editor.commitGesture();
    }
    if (svg.current?.hasPointerCapture?.(e.pointerId))
      svg.current.releasePointerCapture(e.pointerId);
  }
  const selected = allItems(editor.project).find(
      (i) => i.id === editor.selection,
    ),
    v = editor.viewport;
  return (
    <section
      className="canvas-area"
      aria-label="Concept workspace"
      ref={section}
    >
      <div className="canvas-header" hidden={!chrome.views}>
        <div className="canvas-heading">
          <span className="canvas-label">Concept canvas</span>
          <span className="canvas-dot" />
          <span>
            {editor.project.items.filter((i) => i.kind === "component").length}{" "}
            components
          </span>
        </div>
        <div className="view-controls">
          <span className="vehicle-control">
            <CarFront size={15} />
            <select
              aria-label="Vehicle type"
              value={
                editor.project.vehicle
                  ? editor.project.vehicle.asset === "custom"
                    ? `custom:${editor.project.vehicle.customModelId ?? ""}`
                    : editor.project.vehicle.asset
                  : ""
              }
              onChange={(e) => {
                const value = e.target.value;
                editor.dispatch({
                  type: "setVehicle",
                  asset: value.startsWith("custom:")
                    ? "custom"
                    : (value as NonNullable<
                        typeof editor.project.vehicle
                      >["asset"]),
                  view: editor.project.vehicle?.view ?? "top",
                  ...(value.startsWith("custom:")
                    ? { customModelId: value.slice(7) }
                    : {}),
                });
              }}
            >
              {!editor.project.vehicle && (
                <option value="">Choose vehicle</option>
              )}
              {VEHICLES.map((vehicle) => (
                <option key={vehicle.id} value={vehicle.id}>
                  {vehicle.name}
                </option>
              ))}
              {customModelsOf("vehicle").map((m) => (
                <option key={m.id} value={`custom:${m.id}`}>
                  {m.name}
                </option>
              ))}
            </select>
            {editor.project.vehicle?.asset === "custom" &&
              editor.project.vehicle.customModelId && (
                <span
                  className="vehicle-preview"
                  title={
                    modelMeta(editor.project.vehicle.customModelId)?.name ??
                    "Uploaded platform"
                  }
                >
                  <svg viewBox="0 0 100 100" aria-hidden="true">
                    <CustomArt
                      customModelId={editor.project.vehicle.customModelId}
                      color="#C4D4E1"
                    />
                  </svg>
                </span>
              )}
            <ChevronDown size={12} />
          </span>
          <VisualStyleControl editor={editor} />
          <div className="view-tabs">
            {(["top", "side"] as const).map((view) => (
              <button
                key={view}
                disabled={!editor.project.vehicle}
                aria-label={`${view === "top" ? "Top" : "Side"} view`}
                className={
                  editor.project.vehicle?.view === view ? "active" : ""
                }
                onClick={() =>
                  editor.dispatch({
                    type: "setVehicle",
                    asset: editor.project.vehicle?.asset ?? "car",
                    view,
                    ...(editor.project.vehicle?.customModelId
                      ? {
                          customModelId: editor.project.vehicle.customModelId,
                        }
                      : {}),
                  })
                }
              >
                {view === "top" ? "Top" : "Side"}
              </button>
            ))}
          </div>
        </div>
      </div>
      {!editor.project.vehicle &&
        !editor.project.items.length &&
        !editor.project.connections.length && (
          <div className="empty-canvas-hint" aria-label="Start a concept">
            <span className="empty-canvas-badge">Start here</span>
            <strong>Build your first concept</strong>
            <ol>
              <li>
                Pick a vehicle base — ten platforms plus your own uploaded GLB
                models — from the library.
              </li>
              <li>
                Drop in sensors, compute, and power; Vizio suggests mount
                positions on the platform.
              </li>
              <li>
                Wire them with real mediums (CAN, MIPI CSI-2, 12 V DC…), then
                check, present, and export.
              </li>
            </ol>
            {onOpenLibrary && (
              <button className="primary-button" onClick={onOpenLibrary}>
                Open the asset library
              </button>
            )}
            <small>
              Or start from a template in <strong>Projects</strong>.
            </small>
          </div>
        )}
      <svg
        ref={svg}
        className={`drawing-surface tool-${editor.tool}`}
        aria-label="Concept canvas"
        role="application"
        onPointerDown={start}
        onPointerMove={move}
        onPointerLeave={() => setHoveredItem(null)}
        onPointerUp={(e) => finish(e)}
        onPointerCancel={(e) => finish(e, true)}
        onLostPointerCapture={(e) => finish(e, true)}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }}
        onDrop={(e) => {
          e.preventDefault();
          const asset = ASSETS.find(
            (a) => a.id === e.dataTransfer.getData("application/vizio-asset"),
          );
          if (asset) {
            const point = screenToWorld(
                local(e.clientX, e.clientY),
                editor.viewport,
              ),
              item = makeComponent(asset.id, point);
            editor.dispatch({ type: "add", item });
            editor.setSelection(item.id);
            const host = hostNear(editor.project, point, asset.id);
            if (host) editor.setMountPrompt({ itemId: item.id, hostId: host });
          }
        }}
      >
        <defs>
          <pattern
            id="canvas-grid"
            width={24 * v.zoom}
            height={24 * v.zoom}
            patternUnits="userSpaceOnUse"
            x={v.x}
            y={v.y}
          >
            <circle cx="1" cy="1" r=".85" fill="#CED9E2" />
          </pattern>
        </defs>
        <rect
          width="100%"
          height="100%"
          fill={grid ? "url(#canvas-grid)" : "#F3F6F8"}
        />
        <g transform={`translate(${v.x} ${v.y}) scale(${v.zoom})`}>
          <Scene project={editor.project} idPrefix="canvas" />
          {editor.project.connections.map((edge) => {
            const a = editor.project.items.find((i) => i.id === edge.source),
              b = editor.project.items.find((i) => i.id === edge.target);
            if (a?.kind !== "component" || b?.kind !== "component") return null;
            const route = connectionRoute(editor.project, edge)!;
            return (
              <path
                key={edge.id}
                data-hit-id={edge.id}
                d={route.path}
                stroke={
                  editor.selection === edge.id ? "#246BCE" : "transparent"
                }
                strokeOpacity={editor.selection === edge.id ? 0.6 : 1}
                strokeWidth={editor.selection === edge.id ? 4 : 14 / v.zoom}
                fill="none"
                style={{ cursor: "pointer" }}
              />
            );
          })}
          {allItems(editor.project)
            .filter(
              (item) => item.kind !== "component" || !robotAssembly(item.asset),
            )
            .map((item) => (
              <rect
                key={item.id}
                data-hit-id={item.id}
                data-hit-label={item.label}
                transform={itemTransform(item)}
                width={item.width}
                height={renderedHeight(item)}
                rx="5"
                fill="transparent"
                stroke={source === item.id ? "#E48937" : "transparent"}
                strokeWidth={2 / v.zoom}
                style={{
                  cursor:
                    editor.tool === "connect"
                      ? "crosshair"
                      : item.locked
                        ? "default"
                        : "move",
                }}
              />
            ))}
          {allItems(editor.project)
            .filter(
              (i) => editor.selectedIds.includes(i.id) && i.id !== selected?.id,
            )
            .map((i) => (
              <rect
                key={`selection-${i.id}`}
                transform={itemTransform(i)}
                width={i.width}
                height={renderedHeight(i)}
                fill="none"
                stroke="#246BCE"
                strokeWidth={1.5 / v.zoom}
                strokeDasharray="5 3"
                pointerEvents="none"
              />
            ))}
          {selected && !editor.partSelection && (
            <g
              transform={itemTransform(selected)}
              data-selection="true"
              pointerEvents="none"
            >
              <rect
                x={itemLocalBounds(selected).x - 5 / v.zoom}
                y={itemLocalBounds(selected).y - 5 / v.zoom}
                width={itemLocalBounds(selected).width + 10 / v.zoom}
                height={itemLocalBounds(selected).height + 10 / v.zoom}
                rx="3"
                data-hit-id={selected.id}
                pointerEvents="stroke"
                fill="none"
                stroke={selected.locked ? "#8BA0B0" : "#246BCE"}
                strokeWidth={1.3 / v.zoom}
                strokeDasharray={
                  selected.locked ? `${4 / v.zoom} ${3 / v.zoom}` : undefined
                }
              />
              {!selected.locked &&
                editor.selectedIds.length <= 1 &&
                (
                  [
                    [-1, -1],
                    [1, -1],
                    [-1, 1],
                    [1, 1],
                  ] as const
                ).map(([sx, sy]) => (
                  <g
                    key={`${sx},${sy}`}
                    transform={`translate(${sx === 1 ? selected.width : 0} ${sy === 1 ? renderedHeight(selected) : 0})`}
                    pointerEvents="all"
                    data-hit-id={selected.id}
                    data-corner={`${sx},${sy}`}
                    style={{
                      cursor: sx === sy ? "nwse-resize" : "nesw-resize",
                    }}
                  >
                    <rect
                      x={-12 / v.zoom}
                      y={-12 / v.zoom}
                      width={24 / v.zoom}
                      height={24 / v.zoom}
                      fill="transparent"
                    />
                    <rect
                      x={-4 / v.zoom}
                      y={-4 / v.zoom}
                      width={8 / v.zoom}
                      height={8 / v.zoom}
                      fill="#FFFFFF"
                      stroke="#246BCE"
                      strokeWidth={1.3 / v.zoom}
                    />
                  </g>
                ))}
            </g>
          )}
          {selected?.kind === "component" && editor.partSelection && (
            <RobotPartControls
              editor={editor}
              item={selected}
              partId={editor.partSelection.partId}
              activeControlId={editor.activeRobotControlId}
              canStart={() =>
                !space.current && editor.tool === "select" && !gesture.current
              }
            />
          )}
          {(() => {
            // Mount guidance is editor chrome: candidate markers and a ghost
            // preview that never reach exports.
            const prompt = editor.mountPrompt;
            if (!prompt) return null;
            const item = editor.project.items.find(
              (i): i is ComponentItem =>
                i.id === prompt.itemId && i.kind === "component",
            );
            const host = item
              ? resolveHost(editor.project, prompt.hostId)
              : null;
            if (!item || item.kind !== "component" || !host || item.mount)
              return null;
            const view = host.view ?? "component";
            const candidates = findCompatibleMounts(
              editor.project,
              host.id,
              item.asset,
            );
            const hovered = candidates.find((m) => m.id === hoveredMount);
            return (
              <>
                {candidates.map((m) => {
                  const p = mountPlacement2d(host, item, view, m, {
                    hostId: host.id,
                    mountId: m.id,
                  });
                  const cx = p.x + item.width / 2,
                    cy = p.y + renderedHeight(item) / 2;
                  return (
                    <circle
                      key={m.id}
                      cx={cx}
                      cy={cy}
                      r={hovered?.id === m.id ? 7 / v.zoom : 5 / v.zoom}
                      fill="#FFFFFF"
                      fillOpacity=".9"
                      stroke="#246BCE"
                      strokeWidth={1.4 / v.zoom}
                      pointerEvents="none"
                    />
                  );
                })}
                {hovered &&
                  (() => {
                    const p = mountPlacement2d(host, item, view, hovered, {
                      hostId: host.id,
                      mountId: hovered.id,
                    });
                    return (
                      <g
                        transform={itemTransform({ ...item, ...p })}
                        opacity=".55"
                        pointerEvents="none"
                      >
                        <svg
                          width={item.width}
                          height={renderedHeight(item)}
                          viewBox="0 0 100 100"
                          preserveAspectRatio="none"
                          overflow="visible"
                        >
                          <ComponentArt
                            asset={item.asset}
                            color={item.color}
                            style={editor.project.visualStyle ?? "realistic"}
                            customModelId={item.customModelId}
                          />
                        </svg>
                      </g>
                    );
                  })()}
              </>
            );
          })()}
          <ConnectionControls
            editor={editor}
            gesture={connections}
            hovered={hoveredItem}
          />
        </g>
        {marquee && (
          // Editor chrome in screen space: never exported with the Scene.
          <rect
            data-marquee="true"
            x={marquee.x}
            y={marquee.y}
            width={marquee.width}
            height={marquee.height}
            fill="#246BCE"
            fillOpacity=".06"
            stroke="#246BCE"
            strokeWidth="1"
            strokeDasharray="4 3"
            pointerEvents="none"
          />
        )}
      </svg>
      <MountChooser
        editor={editor}
        anchor={(() => {
          const item = editor.project.items.find(
            (i) => i.id === editor.mountPrompt?.itemId,
          );
          const s = section.current?.getBoundingClientRect();
          const r = svg.current?.getBoundingClientRect();
          if (!item || !s || !r) return { x: 0, y: 0 };
          return {
            x: (item.x + item.width / 2) * v.zoom + v.x + (r.left - s.left),
            y:
              (item.y + renderedHeight(item) / 2) * v.zoom +
              v.y +
              (r.top - s.top),
          };
        })()}
        onHover={onHoverMount}
      />
      <CanvasToolbar
        hidden={!chrome.tools}
        editor={editor}
        grid={grid}
        setGrid={setGrid}
        snap={snap}
        setSnap={setSnap}
      />
      <div className="canvas-bottom" hidden={!chrome.tools}>
        <span className="canvas-help">
          {connections.draft
            ? "Choose another port to connect · Escape to cancel"
            : editor.tool === "connect"
              ? source
                ? "Choose the component to connect to"
                : "Drag between ports, or choose two components"
              : editor.tool === "note"
                ? "Click anywhere to place a note"
                : editor.tool === "pan"
                  ? "Drag to explore your canvas"
                  : "Drag a port to connect · Space + drag to pan · Scroll to zoom"}
        </span>
        <div className="zoom-controls">
          <button
            aria-label="Zoom out"
            onClick={() => {
              const d = dimensions();
              editor.setViewport(
                zoomAt(v, { x: d.width / 2, y: d.height / 2 }, v.zoom / 1.2),
              );
            }}
          >
            <Minus size={16} />
          </button>
          <span>{Math.round(v.zoom * 100)}%</span>
          <button
            aria-label="Zoom in"
            onClick={() => {
              const d = dimensions();
              editor.setViewport(
                zoomAt(v, { x: d.width / 2, y: d.height / 2 }, v.zoom * 1.2),
              );
            }}
          >
            <Plus size={16} />
          </button>
          <i />
          <button aria-label="Fit content" title="Fit content" onClick={fit}>
            <Maximize size={16} />
          </button>
        </div>
      </div>
    </section>
  );
}
