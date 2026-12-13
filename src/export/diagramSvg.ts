// Static SVG of the wiring diagram, for the SVG/PNG exports and the printable
// summary. Uses the same PartBox/WireView as the screen, with no selection,
// highlight or warning outlines. React escapes every name. Always light,
// whatever the app's theme: every view gets LIGHT, and nothing here reads
// the theme, the DOM or CSS. The paper stays white.

import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Design } from "../design/types";
import { exportMessages } from "../i18n/export";
import type { Lang } from "../i18n/lang";
import { wireType } from "../tables/pinTable";
import { CableLabel, CableView, cableShape } from "../ui/CableView";
import { diagramExtent } from "../ui/extent";
import { usedPortsByPart } from "../ui/layout";
import { LIGHT } from "../ui/palette";
import { FONT, PartBox } from "../ui/PartBox";
import { routeWires } from "../ui/routing";
import { WireView } from "../ui/WireView";
import { creditFooter, type Credit } from "./creditFooter";

const MARGIN = 32;

/**
 * The diagram with its words (port labels, cable names, the empty-design note) in `lang`.
 * With a `credit` it ends in the credit footer (name, "Made with Vizio", QR code); without
 * one the output is exactly as it always was.
 */
export function diagramSvg(d: Design, lang: Lang = "en", credit?: Credit): string {
  const routes = routeWires(d);
  // An empty design still gets a small page for its note.
  const b = diagramExtent(d, lang, routes);
  const x0 = b?.x ?? 0, y0 = b?.y ?? 0, x1 = b ? b.x + b.w : 160, y1 = b ? b.y + b.h : 40;
  const vx = Math.floor(x0 - MARGIN);
  const vy = Math.floor(y0 - MARGIN);
  const w0 = Math.ceil(x1 - x0 + 2 * MARGIN);
  const ht0 = Math.ceil(y1 - y0 + 2 * MARGIN);
  const footer = credit ? creditFooter(credit, lang, vx, vy, w0, ht0) : null;
  const w = footer ? footer.width : w0;
  const ht = footer ? ht0 + footer.height : ht0;

  const used = usedPortsByPart(d);
  const tree = h(
    "svg",
    {
      xmlns: "http://www.w3.org/2000/svg",
      viewBox: `${vx} ${vy} ${w} ${ht}`,
      width: w,
      height: ht,
      fontFamily: FONT,
    },
    h("rect", { x: vx, y: vy, width: w, height: ht, fill: "#FFFFFF" }),
    b
      ? [
          ...d.wires.flatMap((wire) => {
            const points = routes.get(wire.id);
            return points ? [h(WireView, { key: wire.id, id: wire.id, points, type: wireType(d, wire), palette: LIGHT })] : [];
          }),
          ...d.cables.flatMap((c) => {
            const shape = cableShape(d, c, lang, LIGHT);
            return shape ? [h(CableView, { key: c.id, id: c.id, ...shape, exporting: true, palette: LIGHT })] : [];
          }),
          ...d.parts.map((p) => h(PartBox, { key: p.id, part: p, usedPorts: used.get(p.id), lang, palette: LIGHT })),
          h(
            "g",
            { key: "cable-labels", "data-layer": "cable-labels" },
            d.cables.flatMap((c) => {
              const shape = cableShape(d, c, lang, LIGHT);
              return shape ? [h(CableLabel, { key: c.id, id: c.id, from: shape.from, to: shape.to, name: shape.name, palette: LIGHT })] : [];
            }),
          ),
        ]
      : h("text", { x: vx + w0 / 2, y: vy + ht0 / 2, textAnchor: "middle", fontSize: 14, fill: LIGHT.sub }, exportMessages[lang].emptyDiagram),
    footer?.nodes,
  );
  return renderToStaticMarkup(tree);
}
