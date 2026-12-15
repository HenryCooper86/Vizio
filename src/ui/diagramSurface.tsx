// The wiring diagram as the canvas's drawing: part boxes, routed wires and cables.

import { useMemo } from "react";
import { movePart } from "../design/commands";
import { wireType } from "../tables/pinTable";
import { CableLabel, CableView, cableShape } from "./CableView";
import { diagramExtent } from "./extent";
import { glowColor, iconRun } from "./glow";
import { partBox, pinPoint, portPoint, usedPortsByPart } from "./layout";
import { PartBox } from "./PartBox";
import { routeWires } from "./routing";
import { SimLayer } from "./SimLayer";
import type { Drawing, Surface } from "./surface";
import type { End } from "./touchTargets";
import { DIAGRAM_ZOOM } from "./viewport";
import { WireView } from "./WireView";

const LABEL_ZOOM = 0.75; // cable names show from this zoom up

const endId = (e: End) => (e.kind === "pin" ? e.ref.pin : e.ref.port);

function DiagramLayers(p: Drawing) {
  const { design, lang, palette, selection, hiParts, hiWires, warnParts, warnWires, ready, flows, live, sim, dragging, tabStops, pending, dropTarget } = p;
  const routes = useMemo(() => routeWires(design, { simple: dragging }), [design, dragging]);
  const usedPorts = useMemo(() => usedPortsByPart(design), [design.cables]);
  return (
    <>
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
              flow={flows?.get(w.id)}
              live={live?.get(w.id)}
              palette={palette}
            />
          );
        })}
      </g>
      <g data-layer="cables">
        {design.cables.map((c) => {
          const shape = cableShape(design, c, lang, palette);
          if (!shape) return null;
          return (
            <CableView
              key={c.id}
              id={c.id}
              {...shape}
              selected={selection?.kind === "cable" && selection.id === c.id}
              highlighted={hiWires.has(c.id)}
              warning={warnWires.has(c.id)}
              palette={palette}
            />
          );
        })}
      </g>
      <g data-layer="parts">
        {design.parts.map((part) => (
          <PartBox
            key={part.id}
            part={part}
            selected={selection?.kind === "part" && selection.id === part.id}
            highlighted={hiParts.has(part.id)}
            warning={warnParts.has(part.id)}
            glow={ready.has(part.id) ? glowColor(part.type, palette) : undefined}
            run={iconRun(part.type, sim?.get(part.id))}
            usedPorts={usedPorts.get(part.id)}
            lang={lang}
            palette={palette}
            interaction={{
              tabStop: tabStops[part.id] ?? null,
              pending: pending?.kind === "pin" && pending.ref.part === part.id ? endId(pending) : null,
              target: dropTarget?.kind === "pin" && dropTarget.ref.part === part.id ? endId(dropTarget) : null,
              pendingPort: pending?.kind === "port" && pending.ref.part === part.id ? endId(pending) : null,
              targetPort: dropTarget?.kind === "port" && dropTarget.ref.part === part.id ? endId(dropTarget) : null,
            }}
          />
        ))}
      </g>
      {sim && sim.size > 0 && <SimLayer design={design} visuals={sim} palette={palette} />}
      {p.zoom >= LABEL_ZOOM && (
        <g data-layer="cable-labels" pointerEvents="none" aria-hidden="true">
          {design.cables.map((c) => {
            const shape = cableShape(design, c, lang);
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
                palette={palette}
              />
            );
          })}
        </g>
      )}
    </>
  );
}

export const DIAGRAM_SURFACE: Surface = {
  snap: 10,
  limits: DIAGRAM_ZOOM,
  focusZoom: 1.25,
  endPoint: (d, e) => (e.kind === "pin" ? pinPoint(d, e.ref) : portPoint(d, e.ref)),
  // Everything drawn, not only the part boxes: a cable's sag and label count too.
  extent: (d, lang) => diagramExtent(d, lang),
  partBox: (d, id) => {
    const part = d.parts.find((p) => p.id === id);
    if (!part) return null;
    const box = partBox(part);
    return { x: part.x, y: part.y, w: box.width, h: box.height };
  },
  origin: (d, id) => {
    const part = d.parts.find((p) => p.id === id);
    return part ? { x: part.x, y: part.y } : null;
  },
  move: (d, id, to) => movePart(d, id, to),
  layers: (drawing) => <DiagramLayers {...drawing} />,
};
