import type { Editor } from "../editor/useEditor";
import type { ComponentItem } from "../model/types";
import {
  connectionRoute,
  curveBetween,
  portControls,
} from "../editor/connectionGeometry";
import { connectionVisuals } from "./Scene";
import {
  resolveEndpoint,
  type useConnectionGesture,
} from "./useConnectionGesture";

export function ConnectionControls({
  editor,
  gesture,
  hovered,
}: {
  editor: Editor;
  gesture: ReturnType<typeof useConnectionGesture>;
  hovered: string | null;
}) {
  const { draft } = gesture,
    zoom = editor.viewport.zoom;
  const edge = editor.project.connections.find(
    (e) => e.id === editor.selection,
  );
  const route = edge ? connectionRoute(editor.project, edge) : null;
  const components = editor.project.items.filter(
    (i): i is ComponentItem => i.kind === "component",
  );
  const controlOf = (ref: { item: string; port?: string }) => {
    const endpoint = resolveEndpoint(editor.project, ref);
    return endpoint
      ? portControls(endpoint.item, zoom).find((p) => p.port.id === ref.port)
      : undefined;
  };
  const previewStart = draft ? controlOf(draft.from)?.point : undefined;
  const rewiringEdge = draft?.rewire
    ? editor.project.connections.find((e) => e.id === draft.rewire!.id)
    : undefined;
  const legacyRoute = rewiringEdge
    ? connectionRoute(editor.project, rewiringEdge)
    : null;
  const start =
    previewStart ??
    (draft?.rewire?.end === "source" ? legacyRoute?.end : legacyRoute?.start);
  const target = draft?.target ? controlOf(draft.target) : undefined;
  const preview =
    start && draft
      ? curveBetween(
          start,
          target?.point ?? draft.cursor,
          resolveEndpoint(editor.project, draft.from)?.anchor?.normal,
          target?.normal,
        )
      : null;
  return (
    <g className="connection-controls">
      {preview && (
        <path
          aria-label="Connection preview"
          d={preview.path}
          fill="none"
          stroke={connectionVisuals(draft!.kind).color ?? "#246BCE"}
          strokeWidth={2 / zoom}
          strokeDasharray={`${6 / zoom} ${4 / zoom}`}
          pointerEvents="none"
        />
      )}
      {components.map((item) => {
        const visible =
          draft ||
          editor.tool === "connect" ||
          editor.selection === item.id ||
          hovered === item.id;
        return (
          <g
            key={item.id}
            className={`component-ports ${visible ? "visible" : ""}`}
          >
            {portControls(item, zoom).map(({ port, point, normal, anchor }) => {
              const candidate =
                !!draft &&
                draft.from.item !== item.id &&
                port.kind === draft.kind;
              const hot =
                draft?.target?.item === item.id &&
                draft.target.port === port.id;
              const from =
                draft?.from.item === item.id && draft.from.port === port.id;
              const color = connectionVisuals(port.kind).color ?? "#246BCE";
              const right = normal.x >= 0;
              return (
                <g
                  key={port.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${item.label} · ${port.label}`}
                  aria-pressed={from}
                  data-port-item={item.id}
                  data-port-id={port.id}
                  className={`canvas-port ${candidate ? "candidate" : draft && !from ? "unavailable" : ""} ${hot ? "hot" : ""}`}
                  transform={`translate(${point.x} ${point.y})`}
                  style={{ color }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      e.stopPropagation();
                      gesture.activate({ item: item.id, port: port.id });
                    }
                  }}
                >
                  <title>
                    {port.label} · {port.kind} ·{" "}
                    {port.direction === "in"
                      ? "input"
                      : port.direction === "out"
                        ? "output"
                        : "bidirectional"}
                    . Drag or choose this port, then another port.
                  </title>
                  <circle r={14 / zoom} fill="transparent" />
                  <line
                    x1={anchor.x - point.x}
                    y1={anchor.y - point.y}
                    x2={0}
                    y2={0}
                    stroke={color}
                    strokeWidth={1 / zoom}
                    opacity=".45"
                    pointerEvents="none"
                  />
                  <circle
                    className="port-dot"
                    r={(hot ? 6 : 4.5) / zoom}
                    fill={from || hot ? color : "#FFFFFF"}
                    stroke={color}
                    strokeWidth={1.7 / zoom}
                  />
                  <text
                    className="port-label"
                    x={(right ? 11 : -11) / zoom}
                    y={3.5 / zoom}
                    textAnchor={right ? "start" : "end"}
                    fontSize={10 / zoom}
                    fill="#3D566C"
                    stroke="#F3F6F8"
                    strokeWidth={4 / zoom}
                    paintOrder="stroke"
                    pointerEvents="none"
                  >
                    {port.label}
                  </text>
                </g>
              );
            })}
          </g>
        );
      })}
      {edge &&
        route &&
        !draft &&
        (["source", "target"] as const).map((end) => {
          const point = end === "source" ? route.start : route.end;
          return (
            <g
              key={end}
              role="button"
              tabIndex={0}
              aria-label={`Reconnect ${end}`}
              data-wire-end={end}
              data-wire-id={edge.id}
              className="wire-end"
              transform={`translate(${point.x} ${point.y})`}
              onKeyDown={(e) => {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                e.stopPropagation();
                gesture.rewire(edge.id, end);
              }}
            >
              <title>Drag this end to reconnect it</title>
              <circle r={14 / zoom} fill="transparent" />
              <circle
                r={5.5 / zoom}
                fill="#FFFFFF"
                stroke="#246BCE"
                strokeWidth={2 / zoom}
              />
            </g>
          );
        })}
    </g>
  );
}
