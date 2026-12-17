// A design drawn with the editor's own part boxes, wires, cables and router,
// as a still picture: nothing in it can be pressed. The overview's
// demonstration and the embed view (embed.html) use it to show a real design
// in the page's theme, with the parts, wires and cables a warning names marked
// the way the editor marks them.

import { useMemo } from "react";
import type { Design } from "../design/types";
import type { Lang } from "../i18n/lang";
import { wireType } from "../tables/pinTable";
import { CableLabel, CableView, cableShape } from "./CableView";
import { diagramExtent } from "./extent";
import { usedPortsByPart } from "./layout";
import { paletteFor, type Palette } from "./palette";
import { FONT, PartBox } from "./PartBox";
import { routeWires } from "./routing";
import { useTheme } from "./ThemeProvider";
import { WireView } from "./WireView";

const MARGIN = 20;

type Props = {
  design: Design;
  lang: Lang;
  /** Ids of the parts and wires to mark as warned about. */
  marked: ReadonlySet<string>;
  /** What the picture shows, for someone who cannot see it. */
  label: string;
  /** The colours to draw in; the page's theme when left out (the assistant's preview draws in LIGHT, as exports do). */
  palette?: Palette;
};

export function DiagramStill({ design, lang, marked, label, palette: given }: Props) {
  const themed = paletteFor(useTheme().theme);
  const palette = given ?? themed;
  const routes = useMemo(() => routeWires(design), [design]);
  const used = useMemo(() => usedPortsByPart(design), [design]);
  const b = diagramExtent(design, lang, routes);
  if (!b) return null;
  const x = Math.floor(b.x - MARGIN);
  const y = Math.floor(b.y - MARGIN);
  const w = Math.ceil(b.w + 2 * MARGIN);
  const h = Math.ceil(b.h + 2 * MARGIN);
  return (
    <svg className="diagram-still" viewBox={`${x} ${y} ${w} ${h}`} role="img" aria-label={label} fontFamily={FONT}>
      {design.wires.map((wire) => {
        const points = routes.get(wire.id);
        return points ? (
          <WireView key={wire.id} id={wire.id} points={points} type={wireType(design, wire)} warning={marked.has(wire.id)} palette={palette} />
        ) : null;
      })}
      {design.cables.map((cable) => {
        const shape = cableShape(design, cable, lang, palette);
        return shape ? <CableView key={cable.id} id={cable.id} {...shape} warning={marked.has(cable.id)} exporting palette={palette} /> : null;
      })}
      {design.parts.map((part) => (
        <PartBox key={part.id} part={part} usedPorts={used.get(part.id)} warning={marked.has(part.id)} lang={lang} palette={palette} />
      ))}
      <g data-layer="cable-labels">
        {design.cables.map((cable) => {
          const shape = cableShape(design, cable, lang, palette);
          return shape ? <CableLabel key={cable.id} id={cable.id} from={shape.from} to={shape.to} name={shape.name} warning={marked.has(cable.id)} palette={palette} /> : null;
        })}
      </g>
    </svg>
  );
}
