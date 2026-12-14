// The Picture view as the editing canvas's drawing (R186): the same gestures as
// the wiring diagram, on the real parts. Canvas units are the picture's
// millimetres times PX_PER_MM, so 100% is the exports' size. Moving a part
// writes every part's place into the design (`PlacedPart.picture`), so nothing
// else shifts when one is moved; the diagram's own places are never touched.

import { useEffect, useMemo, useState, type PointerEvent } from "react";
import { placeInPicture } from "../design/commands";
import type { Design } from "../design/types";
import type { Lang } from "../i18n/lang";
import { PICTURE } from "../i18n/picture";
import type { Drawing, Surface } from "../ui/surface";
import { endOf, type End, type Point } from "../ui/touchTargets";
import { pictureModel, pictureParts, pictureSpots, PX_PER_MM as K, type Rect } from "./model";
import { PictureLayers } from "./PictureSvg";

const px = (r: Rect) => ({ x: r.x * K, y: r.y * K, w: r.w * K, h: r.h * K });

function PictureScreen({ drawing, open, onMore }: { drawing: Drawing; open: ReadonlySet<string>; onMore(part: string): void }) {
  const { design, lang, palette, dragging, connecting, selection, dropTarget, pending } = drawing;
  const picture = useMemo(() => pictureModel(design, lang, { open, simple: dragging }), [design, lang, open, dragging]);
  const [hover, setHover] = useState<{ part: string; pin: string } | null>(null);
  useEffect(() => setHover(null), [design.id]);
  const onPointerOver = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    const end = endOf((e.target as Element).closest("[data-pin]"));
    setHover(end?.kind === "pin" ? end.ref : null);
  };
  // Every pin is named on the part in hand; while a wire is being made, on all of them.
  const active = useMemo(() => {
    if (connecting) return new Set(design.parts.map((p) => p.id));
    const mine = selection?.kind === "part" ? selection.id : selection?.kind === "pin" || selection?.kind === "port" ? selection.ref.part : null;
    return new Set(mine ? [mine] : []);
  }, [connecting, selection, design.parts]);
  // A pin waiting for its other end keeps its name up while nothing else is pointed at.
  const waiting = pending?.kind === "pin" ? pending.ref : null;
  return (
    <g transform={`scale(${K})`} onPointerOver={onPointerOver} onPointerLeave={() => setHover(null)}>
      <PictureLayers
        picture={picture}
        design={design}
        lang={lang}
        palette={palette}
        paper={palette.canvas}
        screen={{ ...drawing, active, hover: dropTarget ? null : (hover ?? waiting), onMore }}
      />
    </g>
  );
}

/** The surface for the Picture view. `open`: the parts whose long pin list is unfolded. */
export function pictureSurface(open: ReadonlySet<string>, onMore: (part: string) => void): Surface {
  const partOf = (d: Design, id: string, lang: Lang) => pictureParts(d, lang, open).find((p) => p.id === id);
  const scaled = (p: Point): Point => ({ x: p.x * K, y: p.y * K });
  return {
    snap: K, // a millimetre
    limits: { min: 0.1, max: 8, fit: 1.6 },
    focusZoom: 2,
    label: (d, lang) => (d.parts.length ? PICTURE[lang].label(d.parts.length, d.wires.length) : PICTURE[lang].empty),
    endPoint: (d, e: End, lang) => {
      const p = partOf(d, e.ref.part, lang);
      if (!p) return null;
      const id = e.kind === "pin" ? e.ref.pin : e.ref.port;
      const at = (e.kind === "pin" ? p.pins.find((x) => x.pin === id)?.at : undefined) ?? p.list?.pads.find((x) => x.kind === e.kind && x.pin === id)?.at;
      // A pin folded away in a long list: its wire starts at the list's button.
      if (at) return scaled(at);
      const more = p.list?.more?.rect;
      return more ? scaled({ x: more.x + more.w / 2, y: more.y + more.h / 2 }) : null;
    },
    extent: (d, lang) => (d.parts.length ? px(pictureModel(d, lang, { open }).bounds) : null),
    partBox: (d, id, lang) => {
      const p = partOf(d, id, lang);
      return p ? px(p.block) : null;
    },
    origin: (d, id, lang) => {
      const p = partOf(d, id, lang);
      return p ? scaled(p.centre) : null;
    },
    move: (d, id, to, lang) => {
      const spots = pictureSpots(d, lang);
      const was = spots.get(id);
      const at = { x: Math.round(to.x / K), y: Math.round(to.y / K) };
      if (!was || (was.x === at.x && was.y === at.y)) return d;
      return placeInPicture(d, spots.set(id, { ...was, ...at }));
    },
    layers: (drawing) => <PictureScreen drawing={drawing} open={open} onMore={onMore} />,
  };
}

/** One part a quarter turn clockwise, everything else where it is. */
export function turnInPicture(d: Design, id: string, lang: Lang): Design {
  const spots = pictureSpots(d, lang);
  const was = spots.get(id);
  if (!was) return d;
  const turn = (((was.turn ?? 0) + 1) % 4) as 0 | 1 | 2 | 3;
  const { turn: _old, ...at } = was;
  return placeInPicture(d, spots.set(id, turn ? { ...at, turn } : at));
}
