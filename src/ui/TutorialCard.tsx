import { ChevronDown, ChevronUp, X } from "lucide-react";
import { ASSISTANT_MOVED } from "./assistantPlace";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { errorText } from "../i18n/errors";
import { useLang, useUi } from "../i18n/LangProvider";
import { tutorialMessages } from "../i18n/tutorial";
import type { TutorialView } from "../tutorial/useTutorial";
import {
  boxOf,
  DOCK_AT,
  framePins,
  htmlTarget,
  inside,
  placeBeside,
  placeInCorner,
  sameBox,
  type Box,
} from "./tourTargets";

type Props = {
  view: TutorialView;
  onStart(): void;
  onNoThanks(): void;
  onSkip(): void;
  onNext(): void;
  onFinish(): void;
  /** The assistant panel is open: its rectangle is covered ground, like a pin. */
  assistantOpen?: boolean;
  /** Whether the parts drawer is open: then the tile is the target, not the Parts button. */
  drawerOpen: boolean;
  /** Library on screen: drawer open, or a permanent sidebar. The tile is the target then. */
  libraryShown: boolean;
  /** Fits the diagram to the design; used when a step's pins are off-screen. */
  onFit(): void;
  /**
   * Frames a step's pins above the docked card: zooms by `factor` about `about`
   * (a point in the window), then pans by (dx, dy) screen pixels.
   */
  onFrame(dx: number, dy: number, factor: number, about: { x: number; y: number }): void;
  /** The diagram's zoom now, so framing keeps above the lowest zoom a tap can pick at. */
  zoom?: number;
  /** How many times the maker has panned or zoomed the diagram by hand; once it changes, framing stops for the step. */
  userMoves?: number;
};

type Place = {
  ring: Box | null;
  pos: { left: number; top: number } | null;
  docked: boolean;
  dockBottom: number;
  /** Docked over an open selection sheet: the most height the card may take, so it stays below the sheet. */
  dockMax: number | null;
  /** Docked beside an open drawer: the card's left edge. */
  dockLeft: number | null;
  /** Docked over a drawer too wide to leave room: the card goes behind it. */
  behind: boolean;
  /** Docked on a short screen: the step's text can fold away. */
  short: boolean;
  /** A tapped wire waits for its other pin: the hint strip along the diagram's top says what to do. */
  waiting: boolean;
};
const NONE: Place = {
  ring: null,
  pos: null,
  docked: false,
  dockBottom: 0,
  dockMax: null,
  dockLeft: null,
  behind: false,
  short: false,
  waiting: false,
};
const DOCK_GUTTER = 16;
/** Below this viewport height a docked card is compact: wiring steps after the first fold their text away. */
const SHORT_BELOW = 760;
/** Room kept clear around a framed pin, for a fingertip. */
const FINGER = 24;
/** The overlays along the diagram's top: a framed pin keeps below them. */
const TOP_COVERS = ".diagram .warn-badge, .diagram .wire-hint";
const DOCK_MIN_WIDTH = 240;
const samePlace = (a: Place, b: Place) =>
  sameBox(a.ring, b.ring) &&
  a.docked === b.docked &&
  a.dockBottom === b.dockBottom &&
  a.dockMax === b.dockMax &&
  a.dockLeft === b.dockLeft &&
  a.behind === b.behind &&
  a.short === b.short &&
  a.waiting === b.waiting &&
  a.pos?.left === b.pos?.left &&
  a.pos?.top === b.pos?.top;
const FALLBACK = { w: 320, h: 180 };
/** The assistant panel on screen (closed, it stays mounted but hidden). */
const PANEL_SHOWN = ".assistant-panel:not([hidden])";

/** The whole viewport, for when there is no diagram to place the card in. */
const zoneOf = (vw: number, vh: number): Box => ({ left: 0, top: 0, width: vw, height: vh });

/** A small non-modal card: the offer, or the step the maker is on. It never handles Escape. */
export function TutorialCard(p: Props) {
  const { lang } = useLang();
  const t = useUi().tutorial;
  const ref = useRef<HTMLElement>(null);
  const token = p.view.kind === "running" ? p.view.focusToken : 0;
  // Only Start and Help move focus here; a resume on reload (token 0) does not.
  useEffect(() => {
    if (token > 0) ref.current?.focus();
  }, [token]);

  const running = p.view.kind === "running" ? p.view : null;
  const step = running?.state.step ?? null;
  const title = running?.copy.title ?? "";

  // On a short screen the maker can fold a step's text away (or open it); the choice lasts for the step.
  const [fold, setFold] = useState<{ step: string; open: boolean } | null>(null);

  // The one polite live region says the title when the step changes.
  const [announce, setAnnounce] = useState("");
  useEffect(() => setAnnounce(step ? title : ""), [step, title]);

  // Measure after every render (the design, the drawer and the step all re-render the app),
  // and on resize and scroll.
  const [place, setPlace] = useState<Place>(NONE);
  const [, setTick] = useState(0);
  const shown = p.view.kind !== "off";
  useEffect(() => {
    if (!shown) return; // nothing to place: scrolling a table mustn't re-render the card
    const bump = () => setTick((t) => t + 1);
    window.addEventListener("resize", bump);
    window.addEventListener("scroll", bump, true);
    // The floating assistant moved or folded: its rectangle is covered ground.
    window.addEventListener(ASSISTANT_MOVED, bump);
    return () => {
      window.removeEventListener("resize", bump);
      window.removeEventListener("scroll", bump, true);
      window.removeEventListener(ASSISTANT_MOVED, bump);
    };
  }, [shown]);
  // The drawer slides in: measure again once it has settled. The timeout covers reduced
  // motion, where no transition runs.
  const drawerOpen = p.drawerOpen;
  useEffect(() => {
    if (!drawerOpen) return;
    const lib = document.querySelector(".library");
    const bump = () => setTick((t) => t + 1);
    lib?.addEventListener("transitionend", bump);
    const timer = setTimeout(bump, 300);
    return () => {
      lib?.removeEventListener("transitionend", bump);
      clearTimeout(timer);
    };
  }, [drawerOpen]);
  // The panel's code loads after it opens: measure again once it is on screen.
  const assistantOpen = !!p.assistantOpen;
  useEffect(() => {
    if (!assistantOpen) return;
    const bump = () => setTick((t) => t + 1);
    const timers = [setTimeout(bump, 50), setTimeout(bump, 400)];
    const poll = setInterval(() => {
      if (document.querySelector(PANEL_SHOWN)) {
        bump();
        clearInterval(poll);
      }
    }, 30);
    return () => {
      timers.forEach(clearTimeout);
      clearInterval(poll);
    };
  }, [assistantOpen]);
  // The wire hint strip comes and goes along the diagram's top with no render of
  // the app: measure again when the diagram's overlays change, so framing keeps
  // the pins clear of it. Only while a step points at pins.
  const pinStep = !!running?.state.targets.some((t) => t.kind === "pin");
  useEffect(() => {
    const view = pinStep ? document.querySelector(".diagram-view") : null;
    if (!view || typeof MutationObserver === "undefined") return;
    const mo = new MutationObserver(() => setTick((t) => t + 1));
    mo.observe(view, { childList: true, attributes: true, subtree: true, attributeFilter: ["data-waiting"] });
    return () => mo.disconnect();
  }, [pinStep]);
  const fitted = useRef<string | null>(null);
  // The last framing done (step, pins and free area), so it re-runs only when one changes.
  const framedKey = useRef<string | null>(null);
  // The step the maker moved the diagram in by hand: no more framing in it.
  const manual = useRef<string | null>(null);
  const seenMoves = useRef<number | null>(null);
  // The deferred re-measure after a fit: cleared on unmount.
  const remeasure = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (remeasure.current !== null) clearTimeout(remeasure.current);
    },
    [],
  );
  // The pins the last framing brought into view ("part:pin", space-separated).
  const [framed, setFramed] = useState("");
  const scrolled = useRef<string | null>(null);
  useLayoutEffect(() => {
    let next = NONE;
    const offer = p.view.kind === "offer";
    if (offer && p.assistantOpen) {
      // The offer has no target, but an open panel is still covered ground: keep off it
      // on a desktop, and wait behind it where it fills the screen.
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const panelEl = document.querySelector(PANEL_SHOWN);
      if (panelEl && vw <= DOCK_AT) next = { ...NONE, behind: true };
      else if (panelEl) {
        const size = { w: ref.current?.offsetWidth || FALLBACK.w, h: ref.current?.offsetHeight || FALLBACK.h };
        next = { ...NONE, pos: placeInCorner(zoneOf(vw, vh), [boxOf(panelEl)], size, vw, vh) };
      }
    } else if (running) {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const { targets } = running.state;
      const docked = vw <= DOCK_AT;
      const bottom = document.querySelector(".bottom-panel");
      // A setting step is done in the selection sheet, which sits at the diagram's
      // bottom, right where the card docks above the bottom panel: while the sheet
      // is open, dock at the screen's bottom instead, over the panel.
      const sheet =
        docked && running.state.kind === "setting"
          ? document.querySelector(".selection-card")
          : null;
      const sheetOpen = !!sheet;
      // At the screen's bottom the card must not climb over the sheet: cap it to the room
      // below the sheet (never under 120 px, and it scrolls).
      // Docked, a card never takes more than 40% of the screen either.
      const dockMax = sheet
        ? Math.min(Math.round(vh * 0.4), Math.max(120, Math.round(vh - sheet.getBoundingClientRect().bottom)))
        : null;
      const dockBottom =
        docked && bottom && !sheetOpen
          ? Math.max(0, Math.round(vh - bottom.getBoundingClientRect().top))
          : 0;
      const el = htmlTarget(targets, p.libraryShown);
      // A tile in the sidebar may be scrolled out of the list: bring it into view once
      // per tile (a two-part add step points at its second tile once the first is placed).
      const tile = targets.find((t) => t.kind === "tile");
      const tileKey = `${running.state.step}:${p.libraryShown}:${tile?.kind === "tile" ? tile.type : ""}`;
      if (
        el &&
        targets.some((t) => t.kind === "tile") &&
        p.libraryShown &&
        scrolled.current !== tileKey
      ) {
        scrolled.current = tileKey;
        el.scrollIntoView?.({ block: "nearest" });
      }
      const box = el ? boxOf(el) : null;
      const ring = box && (box.width > 0 || box.height > 0) ? box : null;
      const size = {
        w: ref.current?.offsetWidth || FALLBACK.w,
        h: ref.current?.offsetHeight || FALLBACK.h,
      };
      const pinEls = targets.flatMap((t) =>
        t.kind === "pin"
          ? [document.querySelector(`[data-pin="${t.ref.part}:${t.ref.pin}"]`)]
          : [],
      );
      const pinBoxes = pinEls.flatMap((e) => (e ? [boxOf(e)] : []));
      const area = document.querySelector("section.diagram");
      const areaBox = area ? boxOf(area) : null;
      const panelEl = p.assistantOpen ? document.querySelector(PANEL_SHOWN) : null;
      const panelBox = panelEl ? boxOf(panelEl) : null;
      const avoid = panelBox ? [...pinBoxes, panelBox] : pinBoxes;
      let pos: Place["pos"] = null;
      if (!docked) {
        if (ring) pos = placeBeside(ring, size, vw, vh, avoid);
        // An open panel counts whatever the step, even one with no target and no diagram to measure.
        if (!pos && avoid.length > 0 && (areaBox || panelBox))
          pos = placeInCorner(areaBox ?? zoneOf(vw, vh), avoid, size, vw, vh);
        else if (!pos && ring) pos = placeBeside(ring, size, vw, vh);
      }
      let dockLeft: number | null = null;
      let behind = false;
      const drawer =
        docked && p.drawerOpen ? document.querySelector(".library") : null;
      if (drawer) {
        const left =
          Math.round(drawer.getBoundingClientRect().right) + DOCK_GUTTER;
        if (vw - left >= DOCK_MIN_WIDTH) dockLeft = left;
        else behind = true;
      }
      // Docked, a panel that covers the screen hides the card too; it waits behind it.
      if (docked && panelEl) behind = true;
      const short = docked && vh < SHORT_BELOW;
      const waiting = !!document.querySelector(".diagram-view > .wire-hint[data-waiting]");
      next = { ring, pos, docked, dockBottom, dockMax, dockLeft, behind, short, waiting };
      const step = running.state.step;
      // The maker panned or zoomed by hand: leave the view to them for the rest of the step.
      const moves = p.userMoves ?? 0;
      if (seenMoves.current !== null && seenMoves.current !== moves) manual.current = step;
      seenMoves.current = moves;
      // A pin step starts: bring far-off pins into view once. Fitting adds no undo step.
      let fitting = false;
      if (pinEls.length > 0 && fitted.current !== step) {
        if (pinEls.every(Boolean) && areaBox) {
          fitted.current = step;
          if (pinBoxes.some((b) => !inside(b, areaBox))) {
            p.onFit();
            fitting = true;
            // The pins move once the diagram draws the fit: measure again then.
            if (remeasure.current !== null) clearTimeout(remeasure.current);
            remeasure.current = setTimeout(() => {
              remeasure.current = null;
              setTick((t) => t + 1);
            }, 0);
          }
        }
      } else if (pinEls.length === 0) fitted.current = null;
      // Docked, the card covers the bottom of the diagram: a pin under it is as
      // hidden as one off-screen. Frame the pins in the diagram above the card
      // (and clear of the overlays along the diagram's top and the selection
      // sheet), zooming out if they need it. It runs again when that free area
      // changes (the card grows or shrinks, the screen's height changes), but
      // never after the maker has moved the view by hand in this step.
      const cardBox = docked && ref.current ? boxOf(ref.current) : null;
      if (
        place.docked && // the card wears its docked style, so its box is the one to clear
        cardBox &&
        areaBox &&
        !panelEl &&
        !fitting &&
        pinBoxes.length > 0 &&
        pinEls.every(Boolean) &&
        manual.current !== step
      ) {
        const coverTop = Math.max(
          areaBox.top,
          ...[...document.querySelectorAll(TOP_COVERS)].map((e) => {
            const b = boxOf(e);
            return b.height > 0 ? b.top + b.height : areaBox.top;
          }),
        );
        const sheetEl = document.querySelector(".diagram .selection-card");
        const sheetBox = sheetEl ? boxOf(sheetEl) : null;
        const coverBottom = Math.min(
          areaBox.top + areaBox.height,
          cardBox.top,
          sheetBox && sheetBox.height > 0 ? sheetBox.top : Infinity,
        );
        const free = {
          left: areaBox.left + DOCK_GUTTER,
          top: coverTop + DOCK_GUTTER,
          width: areaBox.width - 2 * DOCK_GUTTER,
          height: coverBottom - DOCK_GUTTER - (coverTop + DOCK_GUTTER),
        };
        const keys = targets.flatMap((t) => (t.kind === "pin" ? [`${t.ref.part}:${t.ref.pin}`] : []));
        const key = [step, keys.join(" "), vh, ...[free.left, free.top, free.width, free.height].map(Math.round)].join("|");
        if (framedKey.current !== key && free.width > 0 && free.height > 0) {
          framedKey.current = key;
          const padded = pinBoxes.map((b) => ({
            left: b.left - FINGER,
            top: b.top - FINGER,
            width: b.width + 2 * FINGER,
            height: b.height + 2 * FINGER,
          }));
          const r = framePins(padded, free, p.zoom ?? 1);
          if (r.dx !== 0 || r.dy !== 0 || r.factor !== 1)
            p.onFrame(r.dx, r.dy, r.factor, { x: free.left + free.width / 2, y: free.top + free.height / 2 });
          setFramed(keys.slice(0, r.framed).join(" "));
        }
      } else if (pinEls.length === 0) framedKey.current = null;
    } else {
      fitted.current = null;
      framedKey.current = null;
      manual.current = null;
      seenMoves.current = null;
    }
    setPlace((cur) => (samePlace(cur, next) ? cur : next));
  });

  if (p.view.kind === "off") return null;
  if (p.view.kind === "offer") {
    return (
      <section
        ref={ref}
        className={`tutorial-card${place.behind ? " is-behind" : ""}`}
        style={place.pos ? { left: place.pos.left, top: place.pos.top, right: "auto", bottom: "auto" } : undefined}
        role="region"
        aria-label={t.region}
        tabIndex={-1}
      >
        <button
          type="button"
          className="icon-btn tutorial-close"
          aria-label={t.close}
          onClick={p.onNoThanks}
        >
          <X aria-hidden size={16} />
        </button>
        <p className="tutorial-body">
          {t.offer}
        </p>
        {p.view.error && (
          <p className="tutorial-error" role="alert">
            {errorText(lang, p.view.errorCode ?? undefined, undefined, p.view.error)}
          </p>
        )}
        <div className="tutorial-actions">
          <button type="button" className="icon-btn" onClick={p.onStart}>
            {t.start}
          </button>
          <button type="button" className="icon-btn" onClick={p.onNoThanks}>
            {t.noThanks}
          </button>
        </div>
      </section>
    );
  }
  const { state, copy, error } = p.view;
  const tt = tutorialMessages[lang];
  // Compact (docked on a short screen): wiring steps after the first open folded,
  // to the step line, the title, the fold button and Skip. Every other step opens.
  // The first wiring step folds too once a tapped wire waits for its other pin:
  // the maker has read it, the hint strip says what to do, and the pins need the room.
  // A fold or unfold by the maker wins for the rest of the step.
  const compact = place.short;
  const open =
    !compact ||
    (fold?.step === state.step
      ? fold.open
      : !(state.kind === "wire" && (!state.firstWire || place.waiting)));
  const style: CSSProperties | undefined = place.docked
    ? {
        ...(place.dockBottom > 0 ? { bottom: place.dockBottom } : {}),
        // Capped at 40% of the screen (less over an open selection sheet); it scrolls.
        maxHeight: place.dockMax ?? "40vh",
        overflowY: "auto" as const,
        ...(place.dockLeft !== null ? { left: place.dockLeft } : {}),
      }
    : place.pos
      ? {
          left: place.pos.left,
          top: place.pos.top,
          right: "auto",
          bottom: "auto",
        }
      : undefined;
  return (
    <>
      {place.ring && (
        <div
          data-tour-ring=""
          className="tour-ring"
          aria-hidden="true"
          style={{
            left: place.ring.left,
            top: place.ring.top,
            width: place.ring.width,
            height: place.ring.height,
            pointerEvents: "none",
          }}
        />
      )}
      <section
        ref={ref}
        className={`tutorial-card${place.docked ? " is-docked" : ""}${compact && !open ? " is-folded" : ""}${place.behind ? " is-behind" : ""}`}
        style={style}
        role="region"
        aria-label={t.region}
        tabIndex={-1}
        data-framed={framed || undefined}
      >
        <p
          className="sr-only"
          role="status"
          aria-live="polite"
          data-tour-announce=""
        >
          {announce}
        </p>
        {compact ? (
          <div className="tutorial-head">
            {state.number !== null && (
              <p className="tutorial-step">
                {t.step(state.number, state.total)}
              </p>
            )}
            <h2 className="tutorial-title">{copy.title}</h2>
            <button
              type="button"
              className="icon-btn tutorial-fold"
              aria-expanded={open}
              aria-label={open ? tt.hideStep : tt.showStep}
              onClick={() => setFold({ step: state.step, open: !open })}
            >
              {open ? <ChevronUp aria-hidden size={16} /> : <ChevronDown aria-hidden size={16} />}
            </button>
            {!open && state.kind !== "done" && (
              <button type="button" className="tutorial-skip" onClick={p.onSkip}>
                {t.skip}
              </button>
            )}
          </div>
        ) : (
          <>
            {state.number !== null && (
              <p className="tutorial-step">
                {t.step(state.number, state.total)}
              </p>
            )}
            <h2 className="tutorial-title">{copy.title}</h2>
          </>
        )}
        {open && <p className="tutorial-body">{copy.body}</p>}
        {open && copy.hint && <p className="tutorial-hint">{copy.hint}</p>}
        {error && (
          <p className="tutorial-error" role="alert">
            {errorText(lang, p.view.errorCode ?? undefined, undefined, error)}
          </p>
        )}
        {open && (
          <div className="tutorial-actions">
            {state.kind === "panel" && (
              <button type="button" className="icon-btn" onClick={p.onNext}>
                {t.next}
              </button>
            )}
            {state.kind === "done" && (
              <button type="button" className="icon-btn" onClick={p.onFinish}>
                {t.finish}
              </button>
            )}
            {state.kind !== "done" && (
              <button type="button" className="tutorial-skip" onClick={p.onSkip}>
                {t.skip}
              </button>
            )}
          </div>
        )}
      </section>
    </>
  );
}
