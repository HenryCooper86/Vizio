import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import type { Editor } from "../editor/useEditor";
import type { ComponentItem, Point, Project } from "../model/types";
import { type ConnectionKind } from "../assets/interactions";
import {
  connectionRoute,
  curveBetween,
  portAnchors,
  portControls,
  sharedMedium,
} from "../editor/connectionGeometry";
import { screenToWorld } from "../editor/geometry";

export type Endpoint = { item: string; port?: string };
export type Draft = {
  from: Endpoint;
  kind: ConnectionKind;
  cursor: Point;
  base: Project;
  tool: Editor["tool"];
  rewire?: { id: string; end: "source" | "target" };
  pointer?: { id: number; x: number; y: number; moved: boolean };
  target?: Endpoint;
};
export function resolveEndpoint(project: Project, ref: Endpoint) {
  const item = project.items.find(
    (i): i is ComponentItem => i.kind === "component" && i.id === ref.item,
  );
  return item
    ? { item, anchor: portAnchors(item).find((p) => p.port.id === ref.port) }
    : null;
}
function endpointAt(target: EventTarget | null): Endpoint | undefined {
  const el =
    target instanceof Element ? target.closest("[data-port-id]") : null;
  return el
    ? {
        item: el.getAttribute("data-port-item")!,
        port: el.getAttribute("data-port-id")!,
      }
    : undefined;
}

export function useConnectionGesture(
  editor: Editor,
  svg: RefObject<SVGSVGElement | null>,
) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const ref = useRef<Draft | null>(null);
  const latest = useRef(editor);
  latest.current = editor;
  function update(value: Draft | null) {
    ref.current = value;
    setDraft(value);
  }
  function release(d: Draft | null) {
    if (d?.pointer && svg.current?.hasPointerCapture?.(d.pointer.id))
      svg.current.releasePointerCapture(d.pointer.id);
  }
  function cancel() {
    const d = ref.current;
    update(null);
    release(d);
  }
  const world = (e: ReactPointerEvent<SVGSVGElement>) => {
    const bounds = svg.current!.getBoundingClientRect();
    return screenToWorld(
      { x: e.clientX - bounds.left, y: e.clientY - bounds.top },
      latest.current.viewport,
    );
  };
  function accepts(d: Draft, target?: Endpoint) {
    return (
      !!target &&
      target.item !== d.from.item &&
      resolveEndpoint(d.base, target)?.anchor?.port.kind === d.kind
    );
  }
  function commit(target: Endpoint) {
    const d = ref.current,
      current = latest.current;
    if (!d || d.base !== current.committedProject || !accepts(d, target))
      return;
    let result: Project | undefined;
    let selectedId = d.rewire?.id;
    if (d.rewire) {
      result = current.dispatch({
        type: "patchConnection",
        id: d.rewire.id,
        patch:
          d.rewire.end === "source"
            ? { source: target.item, sourcePort: target.port }
            : { target: target.item, targetPort: target.port },
      });
    } else {
      let from = d.from,
        to = target;
      const a = resolveEndpoint(d.base, from)?.anchor?.port,
        b = resolveEndpoint(d.base, to)?.anchor?.port;
      if (!a || !b) return;
      if (a.direction === "in" && b.direction !== "in") [from, to] = [to, from];
      result = current.dispatch({
        type: "connect",
        source: from.item,
        target: to.item,
        sourcePort: from.port,
        targetPort: to.port,
        kind: d.kind,
        technology: sharedMedium(a, b),
      });
      selectedId = result?.connections.find(
        (edge) =>
          edge.source === from.item &&
          edge.target === to.item &&
          edge.kind === d.kind &&
          edge.sourcePort === from.port &&
          edge.targetPort === to.port &&
          edge.technology === sharedMedium(a, b),
      )?.id;
    }
    cancel();
    if (selectedId) current.setSelection(selectedId);
  }
  function activate(endpoint: Endpoint) {
    if (ref.current) {
      if (
        endpoint.item === ref.current.from.item &&
        endpoint.port === ref.current.from.port
      )
        cancel();
      else commit(endpoint);
      return;
    }
    const current = latest.current,
      found = resolveEndpoint(current.project, endpoint);
    if (!found?.anchor) return;
    update({
      from: endpoint,
      kind: found.anchor.port.kind,
      cursor: portControls(found.item, current.viewport.zoom).find(
        (p) => p.port.id === endpoint.port,
      )!.point,
      base: current.committedProject,
      tool: current.tool,
    });
  }
  function rewire(id: string, end: "source" | "target") {
    const current = latest.current;
    const edge = current.project.connections.find((c) => c.id === id);
    const route = edge ? connectionRoute(current.project, edge) : null;
    if (!edge || !route) return;
    const fixed = end === "source" ? "target" : "source";
    update({
      from: { item: edge[fixed], port: edge[`${fixed}Port`] },
      kind: edge.kind,
      cursor: end === "source" ? route.start : route.end,
      base: current.committedProject,
      tool: current.tool,
      rewire: { id, end },
    });
  }
  function start(e: ReactPointerEvent<SVGSVGElement>) {
    const endpoint = endpointAt(e.target);
    const handle = (e.target as Element).closest("[data-wire-end]");
    if (!endpoint && !handle) {
      if (ref.current && !ref.current.pointer) cancel();
      return false;
    }
    e.preventDefault();
    if (ref.current?.pointer) return true;
    const current = latest.current;
    let next: Draft | undefined;
    if (endpoint && ref.current) {
      // A second tap is still a pointer gesture: only its release may commit.
      next = ref.current;
    } else if (endpoint) {
      const found = resolveEndpoint(current.project, endpoint);
      if (found?.anchor)
        next = {
          from: endpoint,
          kind: found.anchor.port.kind,
          cursor: portControls(found.item, current.viewport.zoom).find(
            (p) => p.port.id === endpoint.port,
          )!.point,
          base: current.committedProject,
          tool: current.tool,
        };
    } else if (handle) {
      rewire(
        handle.getAttribute("data-wire-id")!,
        handle.getAttribute("data-wire-end") as "source" | "target",
      );
      next = ref.current ?? undefined;
    }
    if (next) {
      update({
        ...next,
        target: accepts(next, endpoint) ? endpoint : undefined,
        pointer: {
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          moved: false,
        },
      });
      svg.current?.setPointerCapture?.(e.pointerId);
    }
    return true;
  }
  function under(e: ReactPointerEvent<SVGSVGElement>) {
    // Capture retargets events to the SVG. Read the actual surface under the pointer.
    return endpointAt(
      document.elementFromPoint?.(e.clientX, e.clientY) ?? e.target,
    );
  }
  function move(e: ReactPointerEvent<SVGSVGElement>) {
    const d = ref.current;
    if (!d || (d.pointer && d.pointer.id !== e.pointerId)) return false;
    const target = under(e);
    update({
      ...d,
      cursor: world(e),
      target: accepts(d, target) ? target : undefined,
      pointer: d.pointer
        ? {
            ...d.pointer,
            moved:
              d.pointer.moved ||
              Math.hypot(e.clientX - d.pointer.x, e.clientY - d.pointer.y) > 4,
          }
        : undefined,
    });
    return true;
  }
  function finish(e: ReactPointerEvent<SVGSVGElement>, interrupted = false) {
    const d = ref.current;
    if (!d?.pointer || d.pointer.id !== e.pointerId) return false;
    if (interrupted) {
      cancel();
      return true;
    }
    const target = under(e);
    if (accepts(d, target)) commit(target!);
    else if (d.pointer.moved) cancel();
    else {
      update({ ...d, pointer: undefined });
      release(d);
    }
    return true;
  }
  useEffect(() => {
    if (
      ref.current &&
      (ref.current.base !== editor.committedProject ||
        ref.current.tool !== editor.tool)
    )
      cancel();
  }, [editor.committedProject, editor.tool]);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && ref.current) {
        e.preventDefault();
        cancel();
      }
    };
    const abandon = () => cancel();
    window.addEventListener("keydown", escape, true);
    window.addEventListener("blur", abandon);
    return () => {
      release(ref.current);
      ref.current = null;
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("blur", abandon);
    };
  }, []);
  return { draft, start, move, finish, cancel, activate, rewire };
}
