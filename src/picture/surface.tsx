// The Picture view as the editing canvas's drawing (R186): the same gestures as
// the wiring diagram, on the real parts. Canvas units are the picture's
// millimetres times PX_PER_MM, so 100% is the exports' size. Moving a part
// writes every part's place into the design (`PlacedPart.picture`), so nothing
// else shifts when one is moved; the diagram's own places are never touched.

import { useContext, useEffect, useMemo, useState, type PointerEvent } from "react";
import { placeInPicture } from "../design/commands";
import type { Design } from "../design/types";
import type { Lang } from "../i18n/lang";
import { PICTURE } from "../i18n/picture";
import type { Drawing, Surface } from "../ui/surface";
import { endOf, type End, type Point } from "../ui/touchTargets";
import { PLUGS, snapToHoles } from "./breadboard";
import { pictureModel, pictureParts, pictureSpots, PX_PER_MM as K, type PictureView, type Rect } from "./model";
import { PictureLayers } from "./PictureSvg";
import { HandsContext } from "./useHands";

const px = (r: Rect) => ({ x: r.x * K, y: r.y * K, w: r.w * K, h: r.h * K });

function PictureScreen({ drawing, open, onMore, view }: { drawing: Drawing; open: ReadonlySet<string>; onMore(part: string): void; view: PictureView }) {
  const { design, lang, palette, dragging, connecting, selection, dropTarget, pending } = drawing;
  const picture = useMemo(() => pictureModel(design, lang, { open, simple: dragging, view }), [design, lang, open, dragging, view]);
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
  // The live picture's hands (R214), from the Picture view round the canvas.
  const hands = useContext(HandsContext);
  return (
    <g transform={`scale(${K})`} onPointerOver={onPointerOver} onPointerLeave={() => setHover(null)}>
      <PictureLayers
        picture={picture}
        design={design}
        lang={lang}
        palette={palette}
        paper={palette.canvas}
        screen={{ ...drawing, active, hover: dropTarget ? null : (hover ?? waiting), onMore, hands }}
      />
    </g>
  );
}

/** The surface for the Picture view, or its breadboard (R187). `open`: the parts whose long pin list is unfolded. */
export function pictureSurface(open: ReadonlySet<string>, onMore: (part: string) => void, view: PictureView = "picture"): Surface {
  const partOf = (d: Design, id: string, lang: Lang) => pictureParts(d, lang, open, view).find((p) => p.id === id);
  const scaled = (p: Point): Point => ({ x: p.x * K, y: p.y * K });
  return {
    snap: K, // a millimetre
    limits: { min: 0.1, max: 8, fit: 1.6 },
    focusZoom: 2,
    label: (d, lang) => {
      if (!d.parts.length) return PICTURE[lang].empty;
      if (view === "picture") return PICTURE[lang].label(d.parts.length, d.wires.length);
      return PICTURE[lang].labelBread(d.parts.length, d.wires.length, pictureModel(d, lang, { open, view }).breadboard!.plugged.length);
    },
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
    extent: (d, lang) => (d.parts.length || view === "breadboard" ? px(pictureModel(d, lang, { open, view }).bounds) : null),
    partBox: (d, id, lang) => {
      const p = partOf(d, id, lang);
      return p ? px(p.block) : null;
    },
    origin: (d, id, lang) => {
      const p = partOf(d, id, lang);
      return p ? scaled(p.centre) : null;
    },
    move: (d, id, to, lang) => {
      const spots = pictureSpots(d, lang, view);
      const was = spots.get(id);
      let at = { x: to.x / K, y: to.y / K };
      // On the breadboard a part that plugs in drops into the holes when its pins come near them.
      const p = view === "breadboard" ? partOf(d, id, lang) : undefined;
      if (p && PLUGS.has(p.type) && !p.list?.pads.some((x) => x.kind === "pin"))
        at = snapToHoles(at, p.pins.map((q) => ({ x: q.at.x - p.centre.x, y: q.at.y - p.centre.y })));
      // Whole hundredths of a millimetre keep a hole's place exact; whole millimetres are enough off the board.
      at = at.x === to.x / K && at.y === to.y / K ? { x: Math.round(at.x), y: Math.round(at.y) } : { x: Math.round(at.x * 100) / 100, y: Math.round(at.y * 100) / 100 };
      if (!was || (was.x === at.x && was.y === at.y)) return d;
      return placeInPicture(d, spots.set(id, { ...was, ...at }), view);
    },
    layers: (drawing) => <PictureScreen drawing={drawing} open={open} onMore={onMore} view={view} />,
  };
}

/** One part a quarter turn clockwise, everything else where it is. */
export function turnInPicture(d: Design, id: string, lang: Lang, view: PictureView = "picture"): Design {
  const spots = pictureSpots(d, lang, view);
  const was = spots.get(id);
  if (!was) return d;
  const turn = (((was.turn ?? 0) + 1) % 4) as 0 | 1 | 2 | 3;
  const { turn: _old, ...at } = was;
  return placeInPicture(d, spots.set(id, turn ? { ...at, turn } : at), view);
}
