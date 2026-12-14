// The Picture view (R182, R186): the design drawn as its real parts and their
// wires, in the diagram's place, and edited there. It is the diagram's own
// canvas (Diagram.tsx) on another surface, so selecting, moving, wiring,
// deleting, undo, the part's card, touch and the keyboard are the same; this
// file adds what only the picture has: turning a part, giving the layout back
// to Vizio, and the note. Loaded only when it is first turned on.

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { LayoutGrid, RotateCw } from "lucide-react";
import { placeInPicture, tidyPicture } from "../design/commands";
import { useLang } from "../i18n/LangProvider";
import { PICTURE } from "../i18n/picture";
import { Diagram, type DiagramControls, type DiagramProps } from "../ui/Diagram";
import { isTypingTarget, modalOpen } from "../ui/useDesign";
import { pictureModel, pictureSpots } from "./model";
import { pictureNote } from "./note";
import { pictureSurface, turnInPicture } from "./surface";
import "./picture.css";

type Props = Omit<DiagramProps, "surface" | "className" | "controls"> & { controls?: RefObject<DiagramControls | null> };

/** How far Shift and an arrow move the selected part, mm. */
const NUDGE = 2;

export default function PictureView(props: Props) {
  const { design, readOnly, selection } = props;
  const { lang } = useLang();
  const t = PICTURE[lang];
  const own = useRef<DiagramControls>(null);
  const controls = props.controls ?? own;
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const onMore = useCallback((part: string) => {
    setOpen((was) => {
      const next = new Set(was);
      if (!next.delete(part)) next.add(part);
      return next;
    });
  }, []);
  // An unfolded list is taller than the room it had: go to it.
  const unfolded = useRef(open);
  useEffect(() => {
    const fresh = [...open].find((id) => !unfolded.current.has(id));
    unfolded.current = open;
    if (fresh) controls.current?.focusPart(fresh);
  }, [open, controls]);
  const surface = useMemo(() => pictureSurface(open, onMore), [open, onMore]);
  const picture = useMemo(() => pictureModel(design, lang, { simple: true }), [design, lang]);
  const note = useMemo(() => pictureNote(picture, lang), [picture, lang]);

  const selected = selection?.kind === "part" ? selection.id : null;
  const canTurn = !readOnly && selected !== null;
  const turn = () => selected && props.onApply(turnInPicture(design, selected, lang));
  const moved = design.parts.some((p) => p.picture);
  const tidy = () => {
    props.onApply(tidyPicture(design));
    // The parts have gone back: show where.
    requestAnimationFrame(() => controls.current?.focusPart(null));
  };

  const now = useRef({ design, lang, readOnly, selected, turn, onApply: props.onApply });
  now.current = { design, lang, readOnly, selected, turn, onApply: props.onApply };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = now.current;
      if (s.readOnly || !s.selected || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target) || modalOpen()) return;
      // Only from the picture itself, or from nowhere: another panel keeps its own keys.
      if (e.target !== document.body && !root.current?.contains(e.target as Node)) return;
      if (e.key.toLowerCase() === "r" && !e.shiftKey) {
        e.preventDefault();
        s.turn();
        return;
      }
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!e.shiftKey || !step) return;
      e.preventDefault();
      const spots = pictureSpots(s.design, s.lang);
      const at = spots.get(s.selected);
      if (at) s.onApply(placeInPicture(s.design, spots.set(s.selected, { ...at, x: at.x + step[0] * NUDGE, y: at.y + step[1] * NUDGE })));
    };
    // Before the canvas's own keys, which move between a part's pins with the arrows.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  // A part added from the library may land out of view: show everything again.
  const count = useRef({ id: design.id, parts: design.parts.length });
  useEffect(() => {
    const was = count.current;
    count.current = { id: design.id, parts: design.parts.length };
    if (was.id === design.id && design.parts.length > was.parts) controls.current?.focusPart(null);
  }, [design, controls]);

  return (
    <div ref={root} className="picture-view" data-picture="" data-picture-parts={picture.parts.length} data-picture-real={picture.real} data-picture-strip={picture.onList}>
      <div className="picture-stage">
        <Diagram {...props} controls={controls} surface={surface} className="picture-canvas" onCenterChange={undefined} />
        {!readOnly && design.parts.length > 0 && (
          <div className="picture-tools" role="group" aria-label={t.tools}>
            <button type="button" className="icon-btn" data-picture-turn="" disabled={!canTurn} title={t.turnTitle} onClick={turn}>
              <RotateCw aria-hidden size={15} />
              {t.turn}
            </button>
            <button type="button" className="icon-btn" data-picture-tidy="" disabled={!moved} title={t.tidyTitle} onClick={tidy}>
              <LayoutGrid aria-hidden size={15} />
              {t.tidy}
            </button>
          </div>
        )}
      </div>
      <details className="picture-note" data-picture-note="">
        <summary>{picture.parts.length ? (picture.onList ? t.short : t.shortReal) : t.empty}</summary>
        {note.map((line, i) => (
          <p key={i}>{line}</p>
        ))}
      </details>
    </div>
  );
}
