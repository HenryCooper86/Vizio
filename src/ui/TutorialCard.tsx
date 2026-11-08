import { X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { errorText } from "../i18n/errors";
import { useLang, useUi } from "../i18n/LangProvider";
import type { TutorialView } from "../tutorial/useTutorial";
import {
  boxOf,
  DOCK_AT,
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
  /** Moves the diagram's view; used to bring a step's pins out from under the docked card. */
  onPan(dx: number, dy: number): void;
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
};
const NONE: Place = {
  ring: null,
  pos: null,
  docked: false,
  dockBottom: 0,
  dockMax: null,
  dockLeft: null,
  behind: false,
};
const DOCK_GUTTER = 16;
const DOCK_MIN_WIDTH = 240;
const samePlace = (a: Place, b: Place) =>
  sameBox(a.ring, b.ring) &&
  a.docked === b.docked &&
  a.dockBottom === b.dockBottom &&
  a.dockMax === b.dockMax &&
  a.dockLeft === b.dockLeft &&
  a.behind === b.behind &&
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

  // The one polite live region says the title when the step changes.
  const [announce, setAnnounce] = useState("");
  useEffect(() => setAnnounce(step ? title : ""), [step, title]);

  // Measure after every render (the design, the drawer and the step all re-render the app),
  // and on resize and scroll.
  const [place, setPlace] = useState<Place>(NONE);
  const [, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    window.addEventListener("resize", bump);
    window.addEventListener("scroll", bump, true);
    return () => {
      window.removeEventListener("resize", bump);
      window.removeEventListener("scroll", bump, true);
    };
  }, []);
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
  const fitted = useRef<string | null>(null);
  const revealed = useRef<string | null>(null);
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
      const dockMax = sheet
        ? Math.max(120, Math.round(vh - sheet.getBoundingClientRect().bottom))
        : null;
      const dockBottom =
        docked && bottom && !sheetOpen
          ? Math.max(0, Math.round(vh - bottom.getBoundingClientRect().top))
          : 0;
      const el = htmlTarget(targets, p.libraryShown, vw);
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
      next = { ring, pos, docked, dockBottom, dockMax, dockLeft, behind };
      // A pin step starts: bring far-off pins into view once. Fitting adds no undo step.
      if (pinEls.length > 0 && fitted.current !== running.state.step) {
        if (pinEls.every(Boolean) && areaBox) {
          fitted.current = running.state.step;
          if (pinBoxes.some((b) => !inside(b, areaBox))) p.onFit();
        }
      } else if (pinEls.length === 0) fitted.current = null;
      // Docked, the card covers the bottom of the diagram: a pin under it is as
      // hidden as one off-screen. Once per step, once the pins are on screen,
      // move the view up so they sit above the card (keeping them in the diagram).
      const cardBox = docked && ref.current ? boxOf(ref.current) : null;
      if (
        cardBox &&
        areaBox &&
        pinBoxes.length > 0 &&
        pinEls.every(Boolean) &&
        pinBoxes.every((b) => inside(b, areaBox)) &&
        revealed.current !== running.state.step
      ) {
        revealed.current = running.state.step;
        const lowest = Math.max(...pinBoxes.map((b) => b.top + b.height));
        const highest = Math.min(...pinBoxes.map((b) => b.top));
        const room = cardBox.top - DOCK_GUTTER;
        if (lowest > room) {
          // Up by enough to clear the card, but never past the diagram's top.
          const dy = Math.max(room - lowest, areaBox.top + DOCK_GUTTER - highest);
          if (dy < 0) p.onPan(0, dy);
        }
      } else if (pinEls.length === 0) revealed.current = null;
    } else {
      fitted.current = null;
      revealed.current = null;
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
  const style: CSSProperties | undefined = place.docked
    ? place.dockBottom > 0 || place.dockLeft !== null || place.dockMax !== null
      ? {
          ...(place.dockBottom > 0 ? { bottom: place.dockBottom } : {}),
          ...(place.dockMax !== null ? { maxHeight: place.dockMax, overflowY: "auto" as const } : {}),
          ...(place.dockLeft !== null ? { left: place.dockLeft } : {}),
        }
      : undefined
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
        className={`tutorial-card${place.docked ? " is-docked" : ""}${place.behind ? " is-behind" : ""}`}
        style={style}
        role="region"
        aria-label={t.region}
        tabIndex={-1}
      >
        <p
          className="sr-only"
          role="status"
          aria-live="polite"
          data-tour-announce=""
        >
          {announce}
        </p>
        {state.number !== null && (
          <p className="tutorial-step">
            {t.step(state.number, state.total)}
          </p>
        )}
        <h2 className="tutorial-title">{copy.title}</h2>
        <p className="tutorial-body">{copy.body}</p>
        {copy.hint && <p className="tutorial-hint">{copy.hint}</p>}
        {error && (
          <p className="tutorial-error" role="alert">
            {error}
          </p>
        )}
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
      </section>
    </>
  );
}
