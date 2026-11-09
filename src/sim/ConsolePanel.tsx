// The console: a simulated board in a side panel. Pick a board, see the
// devices wired to it (simulated, or why not), turn the scene's knobs, type
// into the board's own shell, and read the program the simulated board runs.
// Lazy-loaded from App on first open and kept mounted while hidden, like the
// assistant. Nothing here edits the design.

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import type { Warning } from "../checks/types";
import type { Design } from "../design/types";
import { CONSOLE } from "../i18n/console";
import type { Lang } from "../i18n/lang";
import { useConsole } from "./useConsole";
import type { SceneKnob, SimDevice, SimVisual } from "./types";

/** The panel's top: just below the top bar, like the assistant's. */
function useBarBottom(open: boolean): number | null {
  const [top, setTop] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const bar = document.querySelector(".topbar");
    if (!bar) return;
    const measure = () => setTop(Math.round(bar.getBoundingClientRect().bottom) + 8);
    measure();
    window.addEventListener("resize", measure);
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    ro?.observe(bar);
    return () => {
      window.removeEventListener("resize", measure);
      ro?.disconnect();
    };
  }, [open]);
  return top;
}

type Props = {
  design: Design;
  warnings: Warning[];
  lang: Lang;
  open?: boolean;
  /** The selected part's id, so a selected board is the console's default. */
  preferredBoard: string | null;
  onClose: () => void;
  /** The simulated devices' visuals for the diagram, or null when the panel is closed. */
  onVisuals: (v: ReadonlyMap<string, SimVisual> | null) => void;
};

export default function ConsolePanel({ design, warnings, lang, open = true, preferredBoard, onClose, onVisuals }: Props) {
  const m = CONSOLE[lang];
  const c = useConsole(design, warnings, lang, open, preferredBoard, onVisuals);
  const [draft, setDraft] = useState("");
  const [steps, setSteps] = useState(0); // history recall position
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const id = useId();
  const top = useBarBottom(open);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open, c.shell]);
  useEffect(() => {
    log.current?.scrollTo?.({ top: log.current.scrollHeight });
  }, [c.lines]);
  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(t);
  }, [copied]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    onClose();
    e.preventDefault();
    e.stopPropagation();
  };
  const submit = () => {
    if (!c.shell) return;
    c.run(draft);
    setDraft("");
    setSteps(0);
  };
  const onInputKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      const next = steps + (e.key === "ArrowUp" ? 1 : -1);
      const text = c.recall(next);
      if (text === null) return;
      e.preventDefault();
      setSteps(next);
      setDraft(text);
    }
  };
  const copyCode = async () => {
    if (!c.shell) return;
    try {
      await navigator.clipboard.writeText(c.shell.code);
      setCopied(true);
    } catch {
      /* no clipboard: the code is on screen to select */
    }
  };

  const boardPart = c.boards.find((b) => b.id === c.boardId) ?? null;

  return (
    <section
      className="assistant-panel console-panel"
      role="region"
      aria-label={m.title}
      hidden={!open}
      style={top === null ? undefined : ({ "--assistant-top": `${top}px` } as CSSProperties)}
      onKeyDown={onKeyDown}
    >
      <header className="assistant-head">
        <h2>{m.title}</h2>
        <div className="assistant-actions">
          {c.boards.length > 1 && (
            <label className="console-board">
              <span className="sr-only">{m.board}</span>
              <select value={c.boardId ?? ""} onChange={(e) => c.setBoardId(e.target.value)}>
                {c.boards.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </label>
          )}
          {c.shell && (
            <>
              <button type="button" className="icon-btn" onClick={c.restart}>{m.restart}</button>
              <button type="button" className="icon-btn" aria-pressed={showCode} onClick={() => setShowCode((s) => !s)}>{showCode ? m.hideCode : m.showCode}</button>
            </>
          )}
          <button type="button" className="icon-btn" aria-label={m.close} title={m.close} onClick={onClose}>×</button>
        </div>
      </header>
      <p className="assistant-note console-note">{m.simulated}</p>

      {!c.boardId ? (
        <p className="console-empty">{m.noBoard}</p>
      ) : !c.board || !c.shell ? (
        <p className="console-empty">{m.notYet(boardPart?.name ?? "")}</p>
      ) : (
        <>
          <Devices devices={c.board.devices} lang={lang} onScene={c.setScene} tick={c.tickCount} />
          {showCode && (
            <div className="console-code">
              <div className="console-code-head">
                <span>{m.code(c.shell.codeFilename)}</span>
                <button type="button" className="icon-btn" onClick={() => void copyCode()}>{copied ? m.copied : m.copyCode}</button>
              </div>
              <pre tabIndex={0}>{c.shell.code}</pre>
            </div>
          )}
          <div className="console-log" ref={log} role="log" aria-label={m.output} aria-live="polite">
            {c.lines.map((l, i) => (
              <div key={i} className={`console-line console-${l.kind}`}>{l.text}</div>
            ))}
          </div>
          <form
            className="console-input"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <span className="console-prompt" aria-hidden="true">{c.shell.prompt}</span>
            <input
              ref={input}
              id={`${id}-in`}
              aria-label={m.input}
              aria-describedby={`${id}-hint`}
              value={draft}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onInputKey}
            />
            <button type="submit" className="icon-btn primary">{m.send}</button>
            <button type="button" className="icon-btn" onClick={c.clear}>{m.clear}</button>
          </form>
          <p id={`${id}-hint`} className="assistant-hint console-hint">{m.inputHint}</p>
        </>
      )}
    </section>
  );
}

function Devices({ devices, lang, onScene, tick }: { devices: SimDevice[]; lang: Lang; onScene: (partId: string, id: SceneKnob["id"], value: number | boolean) => void; tick: number }) {
  const m = CONSOLE[lang];
  if (!devices.length) return <p className="console-empty">{m.noDevices}</p>;
  const status = (d: SimDevice) => {
    if (d.device) return m.status.simulated;
    switch (d.why?.status) {
      case "not-ready":
        return m.status.notReady(d.why.what);
      case "no-model":
        return m.status.noModel;
      case "via-cable":
        return m.status.viaCable;
      case "unpowered":
        return m.status.unpowered;
      default:
        return "";
    }
  };
  return (
    <ul className="console-devices" aria-label={m.devices} data-tick={tick}>
      {devices.map((d) => (
        <li key={d.part.id} className={d.device ? "is-simulated" : "is-off"}>
          <div className="console-device-head">
            <span className="console-device-name">{d.part.name}</span>
            <span className="console-device-status">{status(d)}</span>
          </div>
          {d.device && d.device.scene.length > 0 && (
            <div className="console-knobs">
              {d.device.scene.map((k) => (
                <Knob key={k.id} knob={k} lang={lang} onChange={(v) => onScene(d.part.id, k.id, v)} />
              ))}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function Knob({ knob, lang, onChange }: { knob: SceneKnob; lang: Lang; onChange: (v: number | boolean) => void }) {
  const m = CONSOLE[lang];
  const label = m.knob[knob.id];
  if (knob.kind === "range") {
    const unit = m.unit[knob.unit];
    return (
      <label className="console-knob">
        <span>{label}</span>
        <input type="range" min={knob.min} max={knob.max} step={knob.step} value={knob.value} onChange={(e) => onChange(Number(e.target.value))} />
        <output>{knob.value}{unit === "°" ? "" : " "}{unit}</output>
      </label>
    );
  }
  if (knob.kind === "toggle") {
    return (
      <label className="console-knob console-knob-toggle">
        <input type="checkbox" checked={knob.value} onChange={(e) => onChange(e.target.checked)} />
        <span>{label}</span>
      </label>
    );
  }
  // hold: pressed while the pointer or Space is down
  return (
    <button
      type="button"
      className="icon-btn console-hold"
      aria-pressed={knob.value}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        onChange(true);
      }}
      onPointerUp={() => onChange(false)}
      onPointerCancel={() => onChange(false)}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) {
          e.preventDefault();
          onChange(true);
        }
      }}
      onKeyUp={(e) => {
        if (e.key === " " || e.key === "Enter") onChange(false);
      }}
      onBlur={() => onChange(false)}
    >
      {label}
    </button>
  );
}
