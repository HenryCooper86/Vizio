// The presentation view's floating bar (rulings R174): the design's name, the
// stops (the whole design, then each part), and the few controls a talk needs.
// It fades after a few seconds without the mouse and comes back when it moves,
// so a recording or a shared screen shows the diagram alone. The keys work
// anywhere outside a field: arrows, Page Up/Down (a clicker's keys), Home,
// End, Esc.

import { Cable, ChevronLeft, ChevronRight, CircleStop, Expand, Link2, Maximize, MousePointerClick, Shrink, Video, Waves, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLang, useUi } from "../i18n/LangProvider";
import { STAGE } from "../i18n/stage";
import { clock } from "../record/recorder";
import { isTypingTarget, modalOpen } from "../ui/useDesign";
import type { Fullscreen } from "../ui/useFullscreen";
import { stepFrom, type Stop } from "./stops";
import "./present.css";

/** How long the bar stays after the last move of the mouse or press of a key. */
const IDLE_MS = 3200;
/** How long the keys' hint shows when the view opens. */
const HINT_MS = 7000;

export type LinkResult = { copied: true } | { copied: false; link: string | null };

type Props = {
  designName: string;
  stops: Stop[];
  index: number;
  onStep(index: number): void;
  showFlow: boolean;
  onShowFlow(on: boolean): void;
  onFit(): void;
  pointer: boolean;
  onPointer(on: boolean): void;
  fullscreen: Fullscreen;
  /** The recorder: absent where the browser can't record; `ms` is set while one runs. */
  record?: { ms: number | null; start(): void; stop(): void };
  onCopyLink(): Promise<LinkResult>;
  onExit(): void;
};

export function PresentBar(p: Props) {
  const { lang } = useLang();
  const t = STAGE[lang].present;
  const all = STAGE[lang];
  const top = useUi().topBar;
  const root = useRef<HTMLDivElement>(null);
  const [idle, setIdle] = useState(false);
  const [hint, setHint] = useState(true);
  const [link, setLink] = useState<LinkResult | null>(null);
  const stop = p.stops[Math.min(p.index, p.stops.length - 1)] ?? { kind: "overview" };
  const parts = p.stops.length - 1;
  const live = useRef(p);
  live.current = p;

  // Awake while the mouse moves or a key is pressed, and while the bar is in use.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => {
        const el = root.current;
        if (el && (el.matches(":hover") || el.querySelector(":focus-visible, input"))) return wake();
        setIdle(true);
      }, IDLE_MS);
    };
    wake();
    const events = ["pointermove", "pointerdown", "keydown"] as const;
    for (const e of events) window.addEventListener(e, wake, { passive: true });
    const hide = setTimeout(() => setHint(false), HINT_MS);
    return () => {
      clearTimeout(timer);
      clearTimeout(hide);
      for (const e of events) window.removeEventListener(e, wake);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const now = live.current;
      // The design can't change here: undo and redo wait for the presentation to end.
      if ((e.metaKey || e.ctrlKey) && ["z", "y"].includes(e.key.toLowerCase()) && !isTypingTarget(e.target)) {
        e.stopPropagation();
        e.preventDefault();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target) || modalOpen()) return;
      const go = (to: number) => {
        e.preventDefault();
        e.stopPropagation();
        setHint(false);
        now.onStep(to);
      };
      // On a pin the arrows move between pins, as they do outside a presentation.
      const onPin = e.target instanceof Element && !!e.target.closest("[data-pin], [data-port]");
      const count = now.stops.length;
      switch (e.key) {
        case "ArrowRight":
        case "ArrowDown":
          if (!onPin) go(stepFrom(now.index, 1, count));
          break;
        case "ArrowLeft":
        case "ArrowUp":
          if (!onPin) go(stepFrom(now.index, -1, count));
          break;
        case "PageDown":
          go(stepFrom(now.index, 1, count));
          break;
        case "PageUp":
          go(stepFrom(now.index, -1, count));
          break;
        case "Home":
          if (!onPin) go(0);
          break;
        case "End":
          if (!onPin) go(count - 1);
          break;
        case "Escape":
          if (e.defaultPrevented) return; // a menu or the warnings list took it
          e.preventDefault();
          now.onExit();
          break;
      }
    };
    // Capture: before the diagram's own keys and the app's undo.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const copy = async () => {
    const r = await p.onCopyLink();
    setLink(r);
    if (r.copied) setTimeout(() => setLink((now) => (now === r ? null : now)), 2600);
  };

  const label = stop.kind === "overview" ? t.overview : stop.name;
  const place = stop.kind === "overview" ? "" : t.count(p.index, parts);
  const said = stop.kind === "overview" ? t.overview : t.step(p.index, parts, stop.name);
  const recording = p.record && p.record.ms !== null;

  return (
    <>
      {p.pointer && <LaserPointer />}
      <div ref={root} className={`present-bar${idle ? " is-idle" : ""}`} role="toolbar" aria-label={t.region} data-present-bar="">
        {hint && parts > 0 && <p className="present-hint present-keys">{t.hint}</p>}
        {link && !link.copied && link.link && (
          <label className="present-link">
            {t.linkManual}
            <input
              readOnly
              value={link.link}
              autoFocus
              onFocus={(e) => e.currentTarget.select()}
              onBlur={() => setLink(null)}
              onKeyDown={(e) => {
                // Esc puts the field away; the next one ends the presentation.
                if (e.key !== "Escape") return;
                e.preventDefault();
                setLink(null);
              }}
            />
          </label>
        )}
        {link?.copied && (
          <p className="present-hint" role="status">
            {t.linkCopied}
          </p>
        )}
        <span className="present-name" title={p.designName}>
          <span className="brand-mark" aria-hidden>
            <Cable size={15} />
          </span>
          <span className="present-name-text">{p.designName}</span>
        </span>
        {parts > 0 && (
          <div className="present-steps" role="group" aria-label={said}>
            <button type="button" className="icon-btn" aria-label={t.previous} title={t.previous} disabled={p.index <= 0} onClick={() => p.onStep(stepFrom(p.index, -1, p.stops.length))}>
              <ChevronLeft aria-hidden size={18} />
            </button>
            <span className="present-step" data-present-step={p.index}>
              {place && <span className="present-count">{place}</span>}
              <span className="present-step-name">{label}</span>
            </span>
            <button
              type="button"
              className="icon-btn"
              aria-label={t.next}
              title={t.next}
              disabled={p.index >= p.stops.length - 1}
              onClick={() => p.onStep(stepFrom(p.index, 1, p.stops.length))}
            >
              <ChevronRight aria-hidden size={18} />
            </button>
          </div>
        )}
        <div className="present-group">
          <button type="button" className="icon-btn" aria-label={top.showFlow} title={top.showFlowTitle} aria-pressed={p.showFlow} onClick={() => p.onShowFlow(!p.showFlow)}>
            <Waves aria-hidden size={17} />
          </button>
          <button type="button" className="icon-btn" aria-label={t.pointer} title={t.pointerTitle} aria-pressed={p.pointer} data-present-pointer="" onClick={() => p.onPointer(!p.pointer)}>
            <MousePointerClick aria-hidden size={17} />
          </button>
          <button type="button" className="icon-btn present-fit" aria-label={top.fit} title={top.fitTitle} onClick={p.onFit}>
            <Maximize aria-hidden size={17} />
          </button>
        </div>
        <div className="present-group">
          <button type="button" className="icon-btn" aria-label={t.copyLink} title={t.copyLinkTitle} data-present-link="" onClick={() => void copy()}>
            <Link2 aria-hidden size={17} />
          </button>
          {p.record &&
            (recording ? (
              <button type="button" className="icon-btn record-live" aria-label={all.record.stopTitle} title={all.record.stopTitle} data-record-stop="" onClick={p.record.stop}>
                <CircleStop aria-hidden size={17} />
                <span className="record-clock">{clock(p.record.ms ?? 0)}</span>
              </button>
            ) : (
              <button type="button" className="icon-btn" aria-label={all.record.start} title={all.record.startTitle} onClick={p.record.start}>
                <Video aria-hidden size={17} />
              </button>
            ))}
          {p.fullscreen.supported && (
            <button
              type="button"
              className="icon-btn"
              aria-label={p.fullscreen.active ? all.fullscreen.exit : all.fullscreen.enter}
              title={p.fullscreen.active ? all.fullscreen.exit : all.fullscreen.enter}
              aria-pressed={p.fullscreen.active}
              onClick={p.fullscreen.toggle}
            >
              {p.fullscreen.active ? <Shrink aria-hidden size={17} /> : <Expand aria-hidden size={17} />}
            </button>
          )}
        </div>
        <button type="button" className="icon-btn present-exit" aria-label={t.exit} title={t.exitTitle} data-present-exit="" onClick={p.onExit}>
          <X aria-hidden size={16} />
          <span>{t.exit}</span>
        </button>
        <p className="sr-only" role="status" data-present-said="">
          {p.index === 0 ? `${t.started} ${said}` : said}
        </p>
      </div>
    </>
  );
}

/** A bright dot under the mouse, and a ring that spreads from each press. Drawn over everything; takes no clicks. */
function LaserPointer() {
  const layer = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const el = dot.current;
      if (!el) return;
      el.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
      el.style.opacity = e.pointerType === "touch" ? "0" : "1";
    };
    const down = (e: PointerEvent) => {
      const host = layer.current;
      if (!host) return;
      const ring = document.createElement("span");
      ring.className = "present-ring";
      ring.style.left = `${e.clientX}px`;
      ring.style.top = `${e.clientY}px`;
      host.appendChild(ring);
      setTimeout(() => ring.remove(), 700);
    };
    const away = () => {
      if (dot.current) dot.current.style.opacity = "0";
    };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerdown", down, { passive: true, capture: true });
    document.documentElement.addEventListener("pointerleave", away);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", down, true);
      document.documentElement.removeEventListener("pointerleave", away);
    };
  }, []);
  return (
    <div className="present-laser" ref={layer} aria-hidden data-present-laser="">
      <div className="present-dot" ref={dot} />
    </div>
  );
}
