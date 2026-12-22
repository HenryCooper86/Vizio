// The hands on the parts (R214, R215): a press, a drag, a wheel turn or a key
// on a control (the Picture view's Diagram.tsx hands each one over, and the 3D
// bench's stage does the same) becomes the console's own setScene, or its
// reset for a board's reset button. While the console is stopped, a press or
// a turn starts it (the view's own run) and what the hand did lands once the
// board is up; a release, or the wheel, never starts it. A control shows where
// the hand has it at once, before the console answers. Without a run (no
// board) a control only moves on screen.

import { createContext, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Lang } from "../i18n/lang";
import { PICTURE } from "../i18n/picture";
import type { ConsoleControls } from "../sim/consoleControls";
import type { SimVisual } from "../sim/types";
import type { ControlEvent } from "../ui/surface";
import {
  angleOf, CLICK_MS, controlsOf, controlState, DETENT_DEG, KNOB_STEP, stickAt, sweep, turnBy, unturn,
  type Held, type PartControl, type SceneSet,
} from "./controls";
import type { PicPart } from "./model";

/**
 * A part as the hands need it: its shape (where its controls are) and how it
 * is turned, in quarter turns clockwise, on whatever shows it (the 3D bench,
 * R215, hands over points already in the part's own frame and says 0).
 */
export type HandPart = Pick<PicPart, "id" | "type" | "shape" | "turn">;

/** What the picture's drawing needs of the hands: where each control is held, and what each is called. */
export type Hands = {
  /** By part, then by control id. */
  held: ReadonlyMap<string, ReadonlyMap<string, Held>>;
  title(p: HandPart, c: PartControl): string;
};
/** Given by the Picture view to its surface's drawing, which the canvas renders deep inside it. */
export const HandsContext = createContext<Hands | null>(null);

export type Run = {
  /** The console runs (here, in its tab, or in the 3D tab). */
  running: boolean;
  /** Starts the picture's own run. */
  start(): void;
  /** The console's hands, while it is mounted. */
  console: ConsoleControls | null;
};

type Drag = { part: string; control: string; a: number; total: number; turn: number; position: number };
type Queued = { part: string; set: SceneSet } | { part: string; reset: true };

/** Whether a change may start a stopped console: a press or a turn, never a release or a stick let go. */
const starts = (set: SceneSet) => (set.id === "pressed" ? set.value === true : set.id === "stickX" || set.id === "stickY" ? set.value !== 0 : true);

export function useHands(designId: string, picture: { parts: readonly HandPart[] }, lang: Lang, sim: ReadonlyMap<string, SimVisual> | undefined, run: Run | undefined) {
  const t = PICTURE[lang];
  const [held, setHeld] = useState<ReadonlyMap<string, ReadonlyMap<string, Held>>>(new Map());
  const heldNow = useRef(held);
  heldNow.current = held;
  const now = useRef({ picture, sim, run });
  now.current = { picture, sim, run };
  const drag = useRef<Drag | null>(null);
  const queue = useRef<Queued[]>([]);
  const timers = useRef(new Set<number>());
  const later = useCallback((ms: number, f: () => void) => {
    const id = window.setTimeout(() => {
      timers.current.delete(id);
      f();
    }, ms);
    timers.current.add(id);
  }, []);
  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);

  const hold = useCallback((part: string, control: string, h: Held | null) => {
    setHeld((was) => {
      const next = new Map(was);
      const mine = new Map(next.get(part) ?? []);
      if (h) mine.set(control, { ...mine.get(control), ...h });
      else mine.delete(control);
      if (mine.size) next.set(part, mine);
      else next.delete(part);
      return next;
    });
  }, []);

  /** Apply what waits, in order; a press waiting with its release keeps the switch down a click's length first. */
  const flush = useCallback(() => {
    const c = now.current.run?.console;
    if (!c?.ready || !now.current.run?.running) return;
    while (queue.current.length) {
      const q = queue.current.shift()!;
      if ("reset" in q) c.reset();
      else c.setScene(q.part, q.set.id, q.set.value);
      if (!("reset" in q) && q.set.id === "pressed" && q.set.value === true && queue.current.length) {
        later(CLICK_MS, flush);
        return;
      }
    }
  }, [later]);
  const ready = !!run?.running && !!run.console?.ready;
  // Asked to start once until it runs: what else the hand does meanwhile waits in the queue.
  const asked = useRef(false);
  // The picture started it: once the board is up, the console's Run for the starter program (a shared design waits for one).
  const wantPlay = useRef(false);
  // What waits belongs to this design and this run: a board taken away, a Stop or another design drops it.
  const hasRun = run !== undefined, running = !!run?.running;
  const wasRunning = useRef(running);
  useEffect(() => {
    const stopped = wasRunning.current && !running;
    wasRunning.current = running;
    if (running) asked.current = false;
    if (!hasRun || stopped) {
      queue.current = [];
      asked.current = false;
      wantPlay.current = false;
    }
  }, [hasRun, running]);
  useEffect(
    () => () => {
      queue.current = [];
      asked.current = false;
      wantPlay.current = false;
    },
    [designId],
  );
  useEffect(() => {
    if (!ready) return;
    if (wantPlay.current) {
      wantPlay.current = false;
      now.current.run?.console?.play();
    }
    flush();
  }, [ready, run?.console, flush]);
  /** The picture's own run: Run, or a press while stopped. */
  const start = useCallback(() => {
    const r = now.current.run;
    if (!r || r.running || asked.current) return;
    asked.current = true;
    wantPlay.current = true;
    r.start();
  }, []);

  /**
   * A change to the console's scene: now, or once the board is up. A press or
   * a turn starts a stopped console; a release while it is stopped (and not
   * starting) is only the hand letting go. Nothing without a run.
   */
  const send = useCallback(
    (part: string, set: SceneSet) => {
      const r = now.current.run;
      if (!r) return;
      if (r.running && r.console?.ready && !queue.current.length) {
        r.console.setScene(part, set.id, set.value);
        return;
      }
      if (!r.running && !asked.current && !starts(set)) return;
      // While it starts, only the latest of a dragged value matters.
      if (set.id !== "pressed") queue.current = queue.current.filter((q) => "reset" in q || q.part !== part || q.set.id !== set.id);
      queue.current.push({ part, set });
      if (!r.running) start();
      else flush();
    },
    [flush, start],
  );

  const onControl = useCallback(
    (e: ControlEvent): boolean => {
      const { picture: pic, sim: visuals, run: r } = now.current;
      const p = pic.parts.find((x) => x.id === e.part);
      const c = p && controlsOf(p.type, p.shape).find((x) => x.id === e.control);
      if (!p || !c) {
        // The part went while its control was held (an undo): let go, or it comes back drawn pressed.
        if (e.phase === "up" || e.phase === "cancel") hold(e.part, e.control, null);
        return false;
      }
      const v = visuals?.get(p.id);
      const state = controlState(c.kind, v, heldNow.current.get(p.id)?.get(c.id));
      // Without a run the wheel zooms as before; while stopped it still does, so a scroll never starts the board.
      if (e.phase === "turn" && !e.key && !r?.running) return false;
      // A part the console doesn't simulate presses on screen and nothing more; its title says why.
      const dead = !!r?.running && !!r.console?.ready && r.console.why(p.id) !== null;
      const press = (down: boolean) => {
        hold(p.id, c.id, down ? { pressed: true } : null);
        if (!dead) send(p.id, { id: "pressed", value: down });
      };
      const click = () => {
        hold(p.id, c.id, { pressed: true });
        if (!dead) send(p.id, { id: "pressed", value: true });
        later(CLICK_MS, () => {
          hold(p.id, c.id, null);
          if (!dead) send(p.id, { id: "pressed", value: false });
        });
      };
      switch (c.kind) {
        case "button":
        case "lever":
          if (e.phase === "down") press(true);
          else if (e.phase === "up" || e.phase === "cancel") press(false);
          return e.phase !== "turn";
        case "reset":
        case "onboard":
          if (e.phase === "down") hold(p.id, c.id, { pressed: true });
          else if (e.phase === "up" || e.phase === "cancel") {
            hold(p.id, c.id, null);
            // A reset takes effect as it is let go, as a chip's does; a stopped board just starts.
            // Another board's reset is not the running board's: it presses, and nothing else.
            if (c.kind === "reset" && e.phase === "up" && r && !otherBoard(r, p.id)) {
              if (!r.running) start();
              else if (r.console?.ready && !queue.current.length) r.console.reset();
              else queue.current.push({ part: p.id, reset: true });
            }
          }
          return e.phase !== "turn";
        case "stick":
          if (e.phase === "down") {
            if (e.key) press(true);
          } else if (e.phase === "move") {
            const own = unturn(e.x, e.y, p.turn);
            const at = stickAt(own.x, own.y);
            hold(p.id, c.id, { stick: at });
            send(p.id, { id: "stickX", value: at.x });
            send(p.id, { id: "stickY", value: at.y });
          } else if (e.phase === "up" || e.phase === "cancel") {
            if (e.phase === "up" && e.key) press(false);
            else if (e.phase === "up" && !e.moved) click();
            else {
              // It springs back to the middle.
              hold(p.id, c.id, null);
              send(p.id, { id: "stickX", value: 0 });
              send(p.id, { id: "stickY", value: 0 });
            }
          }
          return e.phase !== "turn";
        case "knob":
        case "encoder": {
          if (e.phase === "turn") {
            if (c.kind === "knob") {
              const turn = Math.max(0, Math.min(100, state.turn + e.steps * KNOB_STEP));
              hold(p.id, c.id, { turn });
              send(p.id, { id: "turn", value: turn });
            } else {
              const position = state.position + e.steps;
              hold(p.id, c.id, { position });
              send(p.id, { id: "position", value: position });
            }
            // Where it was left shows until the console's own value comes back.
            later(600, () => hold(p.id, c.id, null));
            return true;
          }
          if (e.phase === "down") {
            if (e.key) {
              if (c.kind === "encoder") press(true);
              return true;
            }
            drag.current = { part: p.id, control: c.id, a: angleOf(e.x, e.y), total: 0, turn: state.turn, position: state.position };
          } else if (e.phase === "move") {
            const d = drag.current;
            if (!d || d.part !== p.id) return true;
            const a = angleOf(e.x, e.y);
            d.total += sweep(d.a, a);
            d.a = a;
            if (c.kind === "knob") {
              const turn = turnBy(d.turn, d.total);
              if (turn !== state.turn) {
                hold(p.id, c.id, { turn });
                send(p.id, { id: "turn", value: turn });
              }
            } else {
              const position = d.position + Math.trunc(d.total / DETENT_DEG);
              if (position !== state.position) {
                hold(p.id, c.id, { position });
                send(p.id, { id: "position", value: position });
              }
            }
          } else {
            drag.current = null;
            if (e.phase === "up" && e.key && c.kind === "encoder") press(false);
            else if (e.phase === "up" && !e.moved && c.kind === "encoder") click();
            else later(600, () => hold(p.id, c.id, null));
          }
          return true;
        }
      }
    },
    [hold, send, later, start],
  );

  const title = useCallback(
    (p: HandPart, c: PartControl): string => {
      const r = now.current.run;
      // The HC-05's key button is printed with no name of its own.
      const label = !c.label || c.label.toLowerCase() === "button" ? t.control.unnamed : c.label;
      const name =
        c.kind === "reset" ? (r && otherBoard(r, p.id) ? t.control.otherBoard(label) : t.control.reset(label)) : c.kind === "onboard" ? t.control.onboard(label) : t.control[c.kind];
      const why = r?.running && r.console?.ready ? r.console.why(p.id) : null;
      const more = why ? t.notSimulated(why) : r && !r.running && c.kind !== "onboard" ? t.starts : "";
      return more ? t.then(name, more) : name;
    },
    // The title reads the run's state when drawn; it is made again whenever that changes.
    [t, run?.running, run?.console],
  );

  const hands = useMemo<Hands>(() => ({ held, title }), [held, title]);
  return { hands, onControl, start };
}

/** A reset button on a board the console isn't running. */
function otherBoard(r: Run, partId: string): boolean {
  const b = r.running ? r.console?.boardId : null;
  return !!b && b !== partId;
}
