// The Picture view (R182, R186): the design drawn as its real parts and their
// wires, in the diagram's place, and edited there. It is the diagram's own
// canvas (Diagram.tsx) on another surface, so selecting, moving, wiring,
// deleting, undo, the part's card, touch and the keyboard are the same; this
// file adds what only the picture has: turning a part, giving the layout back
// to Vizio, the note, and the switch to the breadboard (R187), a second
// drawing with its own places. Loaded only when it is first turned on.

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Grid3x3, Image as PartsIcon, LayoutGrid, Play, RotateCw, Square, TriangleAlert } from "lucide-react";
import { placeInPicture, tidyPicture } from "../design/commands";
import { useLang } from "../i18n/LangProvider";
import { PICTURE } from "../i18n/picture";
import { Diagram, type DiagramControls, type DiagramProps } from "../ui/Diagram";
import { isTypingTarget, modalOpen } from "../ui/useDesign";
import { useStoredFlag } from "../ui/useStoredFlag";
import { pictureModel, pictureSpots, type PictureView as View } from "./model";
import { PITCH } from "./breadboard";
import { pictureNote } from "./note";
import { pictureSurface, turnInPicture } from "./surface";
import { HandsContext, useHands, type Run } from "./useHands";
import "./picture.css";

type Props = Omit<DiagramProps, "surface" | "className" | "controls"> & {
  controls?: RefObject<DiagramControls | null>;
  /** The breadboard (R187), when the app holds the choice (its heading follows it); else the view keeps it. */
  breadboard?: boolean;
  onBreadboard?(on: boolean): void;
  /**
   * The live picture (R214): whether the console runs, the picture's own run
   * (`mine`) and the console's hands. Absent: no Run, and the controls only
   * press on screen.
   */
  run?: Run & { mine: boolean; stop(): void };
};

/** Where the choice of the breadboard is kept (vizio-maker-v1:<this>). */
export const BREAD_FLAG = "picture-breadboard";

/** How far Shift and an arrow move the selected part, mm. */
const NUDGE = 2;

export default function PictureView(props: Props) {
  const { design, readOnly, selection } = props;
  const { breadboard: _b, onBreadboard: _o, run, ...canvas } = props;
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
  // R187: the breadboard, remembered on this device.
  const [kept, setKept] = useStoredFlag(BREAD_FLAG);
  const bread = props.breadboard ?? kept;
  const setBread = props.onBreadboard ?? setKept;
  const view: View = bread ? "breadboard" : "picture";
  const surface = useMemo(() => pictureSurface(open, onMore, view), [open, onMore, view]);
  const picture = useMemo(() => pictureModel(design, lang, { simple: true, view }), [design, lang, view]);
  // Switching drawings shows the whole of the new one.
  const shown = useRef(view);
  useEffect(() => {
    if (shown.current === view) return;
    shown.current = view;
    requestAnimationFrame(() => controls.current?.focusPart(null));
  }, [view, controls]);
  const note = useMemo(() => pictureNote(picture, lang), [picture, lang]);
  // The parts' controls and the console's visuals on the parts (R214).
  const { hands, onControl, start } = useHands(design.id, picture, lang, props.sim, run);
  const bb = picture.breadboard;

  const selected = selection?.kind === "part" ? selection.id : null;
  const canTurn = !readOnly && selected !== null;
  const turn = () => {
    if (!selected) return;
    let next = turnInPicture(design, selected, lang, view);
    // On the breadboard a turned part drops back into the nearest holes, if its pins come near them.
    const at = view === "breadboard" ? surface.origin(next, selected, lang) : null;
    if (at) next = surface.move(next, selected, at, lang);
    props.onApply(next);
  };
  const moved = design.parts.some((p) => p[view]);
  const tidy = () => {
    props.onApply(tidyPicture(design, view));
    // The parts have gone back: show where.
    requestAnimationFrame(() => controls.current?.focusPart(null));
  };

  const now = useRef({ design, lang, readOnly, selected, turn, view, onApply: props.onApply });
  now.current = { design, lang, readOnly, selected, turn, view, onApply: props.onApply };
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
      const spots = pictureSpots(s.design, s.lang, s.view);
      const at = spots.get(s.selected);
      // On the breadboard a nudge is one hole, so a part stays in the holes.
      const by = s.view === "breadboard" ? PITCH : NUDGE;
      if (at) s.onApply(placeInPicture(s.design, spots.set(s.selected, { ...at, x: at.x + step[0] * by, y: at.y + step[1] * by }), s.view));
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
    <div ref={root} className="picture-view" data-picture="" data-picture-view={view} data-picture-running={run?.running ? "true" : undefined} data-picture-parts={picture.parts.length} data-picture-real={picture.real} data-picture-strip={picture.onList}
      data-breadboard-plugged={bb?.plugged.length} data-breadboard-joins={bb?.joins.length} data-breadboard-crowded={bb?.crowded.length}>
      <div className="picture-stage">
        <HandsContext.Provider value={hands}>
          <Diagram {...canvas} controls={controls} surface={surface} className="picture-canvas" onCenterChange={undefined} onControl={onControl} />
        </HandsContext.Provider>
        {bb && (bb.joins.length > 0 || bb.crowded.length > 0) && (
          <div className="picture-alert" role="status">
            <TriangleAlert aria-hidden size={15} />
            <span>
              {bb.joins.length > 0 && t.joins(bb.joins.length)}
              {bb.joins.length > 0 && bb.crowded.length > 0 && " "}
              {bb.crowded.length > 0 && t.crowded(bb.crowded.length)}
            </span>
          </div>
        )}
        <div className="picture-bar">
        <div className="picture-views" role="group" aria-label={t.views}>
          <button type="button" className="icon-btn" aria-pressed={!bread} title={t.viewPartsTitle} onClick={() => setBread(false)} data-picture-parts-btn="">
            <PartsIcon aria-hidden size={15} />
            {t.viewParts}
          </button>
          <button type="button" className="icon-btn" aria-pressed={bread} title={t.viewBreadTitle} onClick={() => setBread(true)} data-picture-bread-btn="">
            <Grid3x3 aria-hidden size={15} />
            {t.viewBread}
          </button>
        </div>
        {run && (
          <div className="picture-tools picture-run" role="group" aria-label={t.run}>
            {run.mine ? (
              <button type="button" className="icon-btn" data-picture-run="on" title={t.stopTitle} onClick={run.stop}>
                <Square aria-hidden size={13} />
                {t.stop}
              </button>
            ) : run.running ? (
              <span className="picture-running" data-picture-run="console" title={t.runningTitle}>
                <span className="picture-running-dot" aria-hidden />
                {t.running}
              </span>
            ) : (
              <button type="button" className="icon-btn" data-picture-run="off" title={t.runTitle} onClick={start}>
                <Play aria-hidden size={14} />
                {t.run}
              </button>
            )}
          </div>
        )}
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
      </div>
      <details className="picture-note" data-picture-note="">
        <summary>{!picture.parts.length ? t.empty : bb ? t.shortBread : picture.onList ? t.short : t.shortReal}</summary>
        {note.map((line, i) => (
          <p key={i}>{line}</p>
        ))}
      </details>
    </div>
  );
}
