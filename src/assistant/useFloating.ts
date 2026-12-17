// The assistant card's place (ruling R213, after Schematica's panel-drag):
// it sits in the bottom right corner until the maker moves it by its header,
// with the pointer or the arrow keys; then it keeps that place, inside the
// window, re-clamped whenever the window or the card changes size. Folded,
// only the header shows. Place and fold are kept on this device under
// `vizio-maker-v1:ai-panel`; a phone's overlay has neither.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { assistantMoved } from "../ui/assistantPlace";

export const PANEL_KEY = "vizio-maker-v1:ai-panel";
/** What the arrow keys move the card by. */
export const STEP = 16;
/** The gap kept between the card and the window's edge. */
const EDGE = 8;

type Pos = { x: number; y: number };
type Stored = { pos: Pos | null; folded: boolean };

const store = (): Storage | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

export function readPanel(): Stored {
  try {
    const j = JSON.parse(store()?.getItem(PANEL_KEY) ?? "null");
    const ok = (v: unknown) => typeof v === "number" && Number.isFinite(v);
    const pos = j && ok(j.x) && ok(j.y) ? { x: Math.round(j.x), y: Math.round(j.y) } : null;
    return { pos, folded: j?.folded === true };
  } catch {
    return { pos: null, folded: false };
  }
}

function writePanel(s: Stored) {
  try {
    store()?.setItem(PANEL_KEY, JSON.stringify({ v: 1, ...(s.pos ?? {}), folded: s.folded }));
  } catch {
    /* blocked storage: the place lasts for the session */
  }
}

/** Keeps a card of size w x h inside the window. */
export function clampPos(p: Pos, w: number, h: number, vw: number, vh: number): Pos {
  const maxX = Math.max(EDGE, vw - w - EDGE);
  const maxY = Math.max(EDGE, vh - h - EDGE);
  return { x: Math.round(Math.min(Math.max(p.x, EDGE), maxX)), y: Math.round(Math.min(Math.max(p.y, EDGE), maxY)) };
}

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const NOT_HANDLE = "button, input, select, textarea, a, label, summary";

export function useFloating(panel: RefObject<HTMLElement | null>, o: { open: boolean; enabled: boolean }) {
  const [state, setState] = useState<Stored>(readPanel);
  const latest = useRef(state);
  latest.current = state;
  const [dragging, setDragging] = useState(false);

  const size = () => {
    const el = panel.current;
    return { w: el?.offsetWidth ?? 0, h: el?.offsetHeight ?? 0 };
  };
  const settle = useCallback(
    (p: Pos, remember: boolean) => {
      const { w, h } = size();
      const next = { ...latest.current, pos: clampPos(p, w, h, window.innerWidth, window.innerHeight) };
      latest.current = next;
      setState(next);
      if (remember) writePanel(next);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // A moved card is pulled back inside when the window shrinks, when it opens and when it unfolds.
  const { open, enabled } = o;
  useLayoutEffect(() => {
    if (!open || !enabled) return;
    const fit = () => {
      const pos = latest.current.pos;
      if (pos) settle(pos, false);
      assistantMoved();
    };
    fit();
    window.addEventListener("resize", fit);
    const ro = typeof ResizeObserver === "function" && panel.current ? new ResizeObserver(fit) : null;
    if (ro && panel.current) ro.observe(panel.current);
    return () => {
      window.removeEventListener("resize", fit);
      ro?.disconnect();
    };
  }, [open, enabled, state.folded, settle, panel]);

  // The first move freezes the corner place into window coordinates.
  const from = (): Pos | null => {
    if (latest.current.pos) return latest.current.pos;
    const r = panel.current?.getBoundingClientRect();
    return r ? { x: r.left, y: r.top } : null;
  };

  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    if (!enabled || !e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    if ((e.target as Element).closest(NOT_HANDLE)) return;
    const start = from();
    if (!start) return;
    const h = e.currentTarget;
    const id = e.pointerId;
    const x0 = e.clientX;
    const y0 = e.clientY;
    try {
      h.setPointerCapture(id);
    } catch {
      /* the header still hears moves over itself */
    }
    h.focus({ preventScroll: true });
    e.preventDefault();
    setDragging(true);
    const move = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== id) return;
      settle({ x: start.x + ev.clientX - x0, y: start.y + ev.clientY - y0 }, false);
    };
    const end = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== id) return;
      h.removeEventListener("pointermove", move);
      h.removeEventListener("pointerup", end);
      h.removeEventListener("pointercancel", end);
      setDragging(false);
      writePanel(latest.current);
      assistantMoved();
    };
    h.addEventListener("pointermove", move);
    h.addEventListener("pointerup", end);
    h.addEventListener("pointercancel", end);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const step = ARROWS[e.key];
    if (!enabled || !step || e.target !== e.currentTarget || e.altKey || e.metaKey || e.ctrlKey) return;
    const start = from();
    if (!start) return;
    e.preventDefault();
    settle({ x: start.x + step[0] * STEP, y: start.y + step[1] * STEP }, true);
    assistantMoved();
  };

  const setFolded = (folded: boolean) => {
    const next = { ...latest.current, folded };
    latest.current = next;
    setState(next);
    writePanel(next);
  };

  const style = enabled && state.pos ? { left: state.pos.x, top: state.pos.y, right: "auto", bottom: "auto" } : undefined;
  return { folded: enabled && state.folded, setFolded, moved: enabled && !!state.pos, dragging, style, onPointerDown, onKeyDown };
}
