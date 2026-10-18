import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  ChevronDown,
  ChevronUp,
  EyeOff,
  GripHorizontal,
  MoveDiagonal2,
} from "lucide-react";
import {
  clampPanelRect,
  type Bounds,
  type PanelId,
  type PanelRect,
} from "../workspace/panels";
import "./workspace-panels.css";
import {
  COLLAPSED_PANEL_HEIGHT,
  snapPanelRect,
  type SnapGuide,
} from "../workspace/panelSnapping";

export type FloatingPanelProps = {
  id: PanelId;
  title: string;
  icon: ReactNode;
  rect: PanelRect;
  bounds: Bounds;
  snapTargets?: readonly PanelRect[];
  visible: boolean;
  collapsed: boolean;
  zIndex: number;
  children: ReactNode;
  onRectChange(rect: PanelRect): void;
  onCollapse(): void;
  onHide(): void;
  onBringForward(): void;
};
type Gesture = {
  mode: "move" | "resize";
  pointer: number;
  node: HTMLElement;
  x: number;
  y: number;
  start: PanelRect;
  preview: PanelRect;
  cleanup: () => void;
};
const directions: Record<string, [number, number]> = {
  ArrowLeft: [-16, 0],
  ArrowRight: [16, 0],
  ArrowUp: [0, -16],
  ArrowDown: [0, 16],
};

export function FloatingPanel(props: FloatingPanelProps) {
  const {
    id,
    title,
    icon,
    rect,
    bounds,
    visible,
    collapsed,
    zIndex,
    children,
    onRectChange,
    onCollapse,
    onHide,
    onBringForward,
  } = props;
  const uid = useId(),
    latest = useRef(props);
  latest.current = props;
  const gesture = useRef<Gesture | null>(null);
  const [preview, setPreview] = useState<PanelRect | null>(null);
  const [guides, setGuides] = useState<SnapGuide[]>([]);
  const displayed = clampPanelRect(preview ?? rect, bounds);
  const end = useCallback((cancelled: boolean) => {
    const g = gesture.current;
    if (!g) return;
    gesture.current = null;
    g.cleanup();
    setPreview(null);
    setGuides([]);
    try {
      if (g.node.hasPointerCapture?.(g.pointer))
        g.node.releasePointerCapture(g.pointer);
    } catch {
      /* Node may have been hidden. */
    }
    if (!cancelled) latest.current.onRectChange(g.preview);
  }, []);
  useEffect(() => {
    end(true);
  }, [visible, collapsed, bounds.width, bounds.height, end]);
  useEffect(() => {
    const cancel = () => end(true);
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("blur", cancel);
      end(true);
    };
  }, [end]);

  function start(event: ReactPointerEvent<HTMLElement>, mode: Gesture["mode"]) {
    if (event.button !== 0 || gesture.current) return;
    const control = (event.target as Element).closest(
      "button,input,select,textarea,a",
    );
    if (mode === "move" && control && !control.hasAttribute("data-panel-move"))
      return;
    event.preventDefault();
    event.stopPropagation();
    const initial = clampPanelRect(rect, bounds);
    const escape = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key !== "Escape") return;
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      end(true);
    };
    window.addEventListener("keydown", escape, true);
    gesture.current = {
      mode,
      pointer: event.pointerId,
      node: event.currentTarget,
      x: event.clientX,
      y: event.clientY,
      start: initial,
      preview: initial,
      cleanup: () => window.removeEventListener("keydown", escape, true),
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setPreview(initial);
  }
  function resized(initial: PanelRect, dx: number, dy: number) {
    return clampPanelRect(
      {
        ...initial,
        width: Math.min(initial.width + dx, bounds.width - 12 - initial.x),
        height: Math.min(initial.height + dy, bounds.height - 12 - initial.y),
      },
      bounds,
    );
  }
  function move(event: ReactPointerEvent<HTMLElement>) {
    const g = gesture.current;
    if (!g || g.pointer !== event.pointerId) return;
    const dx = event.clientX - g.x,
      dy = event.clientY - g.y;
    if (g.mode === "move") {
      // Always use the pointer's raw delta so pulling away releases the snap.
      const snapped = snapPanelRect(
        { ...g.start, x: g.start.x + dx, y: g.start.y + dy },
        bounds,
        latest.current.snapTargets ?? [],
        collapsed,
      );
      g.preview = snapped.rect;
      setGuides(snapped.guides);
    } else {
      g.preview = resized(g.start, dx, dy);
    }
    setPreview(g.preview);
  }
  function key(event: ReactKeyboardEvent, mode: Gesture["mode"]) {
    if (event.key === "Escape" && gesture.current) {
      event.preventDefault();
      event.stopPropagation();
      end(true);
      return;
    }
    const delta = directions[event.key];
    if (!delta) return;
    event.preventDefault();
    event.stopPropagation();
    end(true);
    onRectChange(
      mode === "move"
        ? clampPanelRect(
            {
              ...displayed,
              x: displayed.x + delta[0],
              y: displayed.y + delta[1],
            },
            bounds,
          )
        : resized(displayed, delta[0], delta[1]),
    );
  }
  const pointerEvents = {
    onPointerMove: move,
    onPointerUp: (event: ReactPointerEvent<HTMLElement>) => {
      if (gesture.current?.pointer === event.pointerId) end(false);
    },
    onPointerCancel: () => end(true),
    onLostPointerCapture: () => end(true),
  };
  return (
    <>
      {visible && guides.length > 0 && (
        <svg
          className="panel-snap-guides"
          aria-hidden="true"
          style={{ zIndex }}
        >
          {guides.map((guide, index) => (
            <line key={index} {...guide} />
          ))}
        </svg>
      )}
      <section
        className={`floating-panel${preview ? " adjusting" : ""}`}
        data-panel-id={id}
        aria-labelledby={`${uid}-title`}
        hidden={!visible}
        style={{
          left: displayed.x,
          top: displayed.y,
          width: displayed.width,
          height: collapsed ? COLLAPSED_PANEL_HEIGHT : displayed.height,
          zIndex,
        }}
        onPointerDownCapture={onBringForward}
        onFocusCapture={onBringForward}
        onKeyDown={(event) => {
          if (event.key === "Escape" && gesture.current) {
            event.preventDefault();
            event.stopPropagation();
            end(true);
            return;
          }
          // Content keeps editor shortcuts; panel chrome owns its own keys.
          if (
            !(event.target instanceof Element) ||
            !event.target.closest(".floating-panel-body")
          )
            event.stopPropagation();
        }}
      >
        <header
          className="floating-panel-heading"
          onPointerDown={(event) => start(event, "move")}
          {...pointerEvents}
        >
          <button
            className="panel-move-handle"
            aria-label={`Move ${title} panel`}
            data-panel-move
            aria-describedby={`${uid}-move-help`}
            title="Drag near another panel to snap; pull away to separate. Arrow keys move when focused."
            onKeyDown={(event) => key(event, "move")}
          >
            <GripHorizontal size={16} />
          </button>
          {icon}
          <h2 id={`${uid}-title`}>{title}</h2>
          <button
            className="panel-icon-button"
            aria-label={`${collapsed ? "Expand" : "Collapse"} ${title} panel`}
            title={collapsed ? "Expand panel" : "Collapse panel"}
            onClick={onCollapse}
          >
            {collapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
          </button>
          <button
            className="panel-icon-button"
            aria-label={`Hide ${title} panel`}
            title="Hide panel"
            onClick={onHide}
          >
            <EyeOff size={16} />
          </button>
        </header>
        <span className="sr-only" id={`${uid}-move-help`}>
          Drag near another panel to snap and pull away to separate. Use arrow
          keys to move this panel. Escape cancels an active drag.
        </span>
        <div className="floating-panel-body" hidden={collapsed}>
          {children}
        </div>
        {!collapsed && (
          <button
            className="panel-resize-handle"
            aria-label={`Resize ${title} panel`}
            aria-describedby={`${uid}-resize-help`}
            title="Drag to resize; use arrow keys when focused"
            onPointerDown={(event) => start(event, "resize")}
            onKeyDown={(event) => key(event, "resize")}
            {...pointerEvents}
          >
            <MoveDiagonal2 size={14} />
          </button>
        )}
        <span className="sr-only" id={`${uid}-resize-help`}>
          Use arrow keys to resize this panel. Escape cancels an active resize.
        </span>
      </section>
    </>
  );
}
