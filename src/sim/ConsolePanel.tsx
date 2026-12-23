// The console: a simulated board in the bottom panel's Console tab. Pick a board, see the
// devices wired to it (simulated, or why not), turn the scene's knobs, type
// into the board's own shell, and read the program the simulated board runs.
// Lazy-loaded from App on first open and kept mounted while another tab shows,
// so a lab session stays connected. Nothing here edits the design.

import { pinRows, type PinRow } from "./pinReadout";
import { lazy, useContext, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Loaded } from "../ui/Loaded";
import { createPortal } from "react-dom";
import type { Warning } from "../checks/types";
import type { Design } from "../design/types";
import { useWarningsHidden } from "../challenges/hiding";
import { AUTOPLAY } from "../i18n/autoplay";
import { CONSOLE } from "../i18n/console";
import type { Lang } from "../i18n/lang";
import { SERIAL } from "../i18n/serial";
import { labPort } from "./lab/client";
import { LAB_VERSION, labImage, labOutdated, type LabErrorCode, type LabFamily } from "./lab/protocol";
import { PanelActionsContext } from "../ui/panelActions";
import { useTheme } from "../ui/ThemeProvider";
import { useMedia } from "../ui/useMedia";
import type { ConsoleControls } from "./consoleControls";
import { deviceStatus } from "./deviceStatus";
import { useConsole } from "./useConsole";
import type { SceneValue, SceneKnob, SimDevice, SimVisual } from "./types";

// xterm.js and its stylesheet: fetched only once a companion has answered.
const LabTerminal = lazy(() => import("./lab/Terminal"));
// The real board's serial monitor: fetched only when the maker opens it.
const SerialMonitor = lazy(() => import("../serial/SerialMonitor"));

/** What the status block shows to start a family's Lab: its published image, bound to this computer only (the container listens on 7340 inside; the host port is the family's, or the page's `?lab=PORT`). */
export const labCommand = (family: LabFamily): string => `docker run --rm --init -p 127.0.0.1:${labPort(family)}:7340 ${labImage(family)}`;

/** Below this width the board and parts column stacks above the shell and folds. */
const STACK = "(max-width: 639px)";

type Props = {
  design: Design;
  warnings: Warning[];
  lang: Lang;
  open?: boolean;
  /** The simulation runs (and sends visuals) while this is true: the Console tab or the 3D tab shows. Defaults to `open`. */
  live?: boolean;
  /** The selected part's id, so a selected board is the console's default. */
  preferredBoard: string | null;
  /** The simulated devices' visuals for the diagram, or null when the panel is closed. */
  onVisuals: (v: ReadonlyMap<string, SimVisual> | null) => void;
  /** The console has half the panel (it shows beside the 3D view): the board and parts fold, as on a phone. */
  compact?: boolean;
  /** Bumped to put the caret in the input once there is a shell (the 3D tab opened the arm example). */
  focusRequest?: number;
  /** A new value opens the real board's serial monitor on that board (the pin setup dialog's way to put a Pico's starter program on it). */
  realBoardRequest?: { boardId: string; n: number } | null;
  /** A shared design: the starter program waits for the viewer to start it. */
  readOnly?: boolean;
  /** Told the console's hands whenever they change (the Picture view's controls press with them, R214); null on unmount. */
  onControls?: (c: ConsoleControls | null) => void;
  /** Told whether the real board's serial monitor has the shell's place: it wants a taller panel. */
  onRealBoard?: (open: boolean) => void;
};

export default function ConsolePanel({ design, warnings, lang, open = true, live = open, preferredBoard, onVisuals, compact = false, focusRequest = 0, realBoardRequest = null, readOnly = false, onControls, onRealBoard }: Props) {
  const m = CONSOLE[lang];
  const ap = AUTOPLAY[lang];
  // A running challenge keeps the starter program off: its notes would name the parts left out, and why.
  const hidden = useWarningsHidden();
  const c = useConsole(design, warnings, lang, live, preferredBoard, onVisuals, { hidden, readOnly });
  const [draft, setDraft] = useState("");
  // The console's hands for the Picture view (R214): its own setScene, a reset that plays the starter program
  // again, its Run for a shared design, and why a part isn't simulated. The functions read the console as it is now.
  const now = useRef({ c, readOnly, lang });
  now.current = { c, readOnly, lang };
  const handsTo = useRef(onControls);
  handsTo.current = onControls;
  const { ready, boardId: runningBoard, board } = c;
  useEffect(() => {
    handsTo.current?.({
      ready,
      boardId: runningBoard,
      setScene: (partId, id, value) => now.current.c.setScene(partId, id, value),
      reset: () => now.current.c.restartAndPlay(),
      play: () => {
        const { c: n, readOnly: shared } = now.current;
        // A design of the maker's own played it on its fresh start, or the maker stopped it; a shared one waits for Run.
        if (shared && n.autoplay.available && !n.autoplay.playing) n.autoplay.start();
      },
      why: (partId) => {
        const devices = now.current.c.board?.devices ?? [];
        const d = devices.find((x) => x.part.id === partId);
        return d && !d.device ? deviceStatus(d, devices, now.current.lang) : null;
      },
    });
  }, [ready, runningBoard, board, lang]);
  useEffect(() => () => handsTo.current?.(null), []);
  const [steps, setSteps] = useState(0); // history recall position
  const [showCode, setShowCode] = useState(false);
  const [showProgram, setShowProgram] = useState(false);
  // The real board's serial monitor takes the shell's place while this is true; the simulation carries on under it.
  const [usb, setUsb] = useState(false);
  useEffect(() => onRealBoard?.(usb), [usb, onRealBoard]);
  const [copied, setCopied] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const id = useId();
  const { theme } = useTheme();
  const [labCopied, setLabCopied] = useState(false);
  const [showUpdated, setShowUpdated] = useState(false);
  const actionsEl = useContext(PanelActionsContext);
  const stacked = useMedia(STACK) || compact;

  // Focus the input when the panel opens (and when a shell first appears), not
  // on every design edit, which rebuilds the shell: an arrow-key nudge of a
  // part must not land in the console.
  const wasOpen = useRef(false);
  useEffect(() => {
    const opened = open && !wasOpen.current;
    wasOpen.current = open;
    if (opened && c.shell) input.current?.focus();
  }, [open, c.shell]);
  const askedUsb = useRef(0);
  const { setBoardId } = c;
  useEffect(() => {
    if (!realBoardRequest || realBoardRequest.n === askedUsb.current) return;
    askedUsb.current = realBoardRequest.n;
    setBoardId(realBoardRequest.boardId);
    setUsb(true);
  }, [realBoardRequest, setBoardId]);
  const focused = useRef(focusRequest);
  useEffect(() => {
    if (focused.current === focusRequest || !open || !c.shell) return;
    focused.current = focusRequest;
    input.current?.focus();
  }, [focusRequest, open, c.shell]);
  useEffect(() => {
    log.current?.scrollTo?.({ top: log.current.scrollHeight });
  }, [c.lines]);
  // "Board updated from the design" shows for a moment after each update.
  useEffect(() => {
    if (!c.lab.updates) return;
    setShowUpdated(true);
    const t = window.setTimeout(() => setShowUpdated(false), 3000);
    return () => window.clearTimeout(t);
  }, [c.lab.updates]);
  useEffect(() => {
    if (!labCopied) return;
    const t = window.setTimeout(() => setLabCopied(false), 1500);
    return () => window.clearTimeout(t);
  }, [labCopied]);
  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(t);
  }, [copied]);

  const submit = () => {
    if (!c.shell || c.busy || c.loading) return;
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
  // Tab in the program editor indents (four spaces), as a code editor does.
  const onProgramKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Tab" || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const t = e.currentTarget;
    const { selectionStart: a, selectionEnd: b, value } = t;
    c.setProgram(value.slice(0, a) + "    " + value.slice(b));
    requestAnimationFrame(() => t.setSelectionRange(a + 4, a + 4));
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

  const copyLabCommand = async () => {
    try {
      if (c.lab.family) await navigator.clipboard.writeText(labCommand(c.lab.family));
      setLabCopied(true);
    } catch {
      /* no clipboard: the command is on screen to select */
    }
  };

  /** The sentence for the code in this language, with the companion's own message as detail. */
  // A wrong-family refusal is worded from the board's own family (its message is only detail), with the right command below.
  const labErrorText = (e: { code: LabErrorCode; message: string }) => (e.code === "wrong-family" ? m.lab.errors[e.code] : `${m.lab.errors[e.code] ?? m.lab.refused} (${e.message})`);

  const boardPart = c.boards.find((b) => b.id === c.boardId) ?? null;

  const actions = usb ? null : c.shell ? (
    <>
      <button type="button" className="icon-btn" data-real-board="" onClick={() => setUsb(true)}>{SERIAL[lang].open}</button>
      <button type="button" className="icon-btn" onClick={c.restart}>{m.restart}</button>
      {c.mode === "lab" ? null : c.mode === "real" ? (
        <button type="button" className="icon-btn" aria-expanded={showProgram} onClick={() => setShowProgram((s) => !s)}>{m.program}</button>
      ) : (
        <button type="button" className="icon-btn" aria-pressed={showCode} onClick={() => setShowCode((s) => !s)}>{showCode ? m.hideCode : m.showCode}</button>
      )}
    </>
  ) : null;

  const labLive = c.labCapable && c.lab.enabled && c.lab.status !== "connected";
  const side: ReactNode = (
    <>
      <p className="assistant-note console-simulated">{m.simulated}</p>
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
      {c.labCapable && (
        <div className="console-mode" role="group" aria-label={m.lab.modeLabel}>
          <button type="button" aria-pressed={c.lab.enabled} onClick={() => c.setLabEnabled(true)}>{m.lab.lab}</button>
          <button type="button" aria-pressed={!c.lab.enabled} onClick={() => c.setLabEnabled(false)}>{m.lab.scripted}</button>
        </div>
      )}
      {c.realCapable && c.mode !== "lab" && (
        <div className="console-mode" role="group" aria-label={m.modeLabel}>
          <button type="button" aria-pressed={c.mode === "real"} onClick={() => c.setMode("real")}>{m.real}</button>
          <button type="button" aria-pressed={c.mode === "scripted"} onClick={() => c.setMode("scripted")}>{m.scripted}</button>
        </div>
      )}
      {c.boardId && c.mode === "lab" && (
        <>
          {c.board && <Devices devices={c.board.devices} lang={lang} onScene={c.setScene} tick={c.tickCount} />}
          <Pins rows={pinRows(design, c.boardId, c.visuals, lang)} lang={lang} />
          <p className="console-lab-status console-lab-line" role="status">
            {c.lab.user && c.lab.host ? m.lab.connectedAs(c.lab.version ?? "", c.lab.user, c.lab.host) : m.lab.connected(c.lab.version ?? "")}
            {showUpdated && <span className="console-lab-updated"> · {m.lab.updated}</span>}
            {c.lab.error && <span className="console-lab-updated"> · {labErrorText(c.lab.error)}</span>}
          </p>
          {labOutdated(c.lab.version) && c.lab.family && (
            // An older image from Docker's cache: say so, with the line that starts this site's version.
            <div className="console-lab-status" role="status" data-lab-outdated="">
              <p>{m.lab.outdated(c.lab.version ?? "", LAB_VERSION)}</p>
              <LabCommand family={c.lab.family} label={m.lab.command} copied={labCopied} onCopy={() => void copyLabCommand()} copy={m.lab.copy} copiedText={m.lab.copied} />
            </div>
          )}
          {c.lab.exited && (
            <p className="console-lab-status console-lab-line">
              {m.lab.exited} <button type="button" className="icon-btn" onClick={c.restart}>{m.restart}</button>
            </p>
          )}
        </>
      )}
      {c.boardId && c.mode !== "lab" && c.board && c.shell && (
        <>
          <Devices devices={c.board.devices} lang={lang} onScene={c.setScene} tick={c.tickCount} />
          <Pins rows={pinRows(design, c.boardId, c.visuals, lang)} lang={lang} />
          {c.busy && c.board.devices.some((d) => d.device?.scene.length) && <p className="assistant-hint console-knobs-wait">{m.knobsWait}</p>}
          {labLive && (
            <div className="console-lab-status" role="status">
              {c.lab.status === "looking" && <p>{m.lab.looking}</p>}
              {c.lab.status === "own-parts" && <p data-lab-own-parts="">{m.lab.ownParts}</p>}
              {c.lab.status === "unavailable" && c.lab.family && (
                <>
                  <p>{m.lab.notRunning(m.lab.families[c.lab.family])}</p>
                  <LabCommand family={c.lab.family} label={m.lab.command} copied={labCopied} onCopy={() => void copyLabCommand()} copy={m.lab.copy} copiedText={m.lab.copied} />
                  <p className="assistant-hint">{m.lab.hint}</p>
                </>
              )}
              {c.lab.status === "error" && <p>{c.lab.error ? labErrorText(c.lab.error) : m.lab.refused}</p>}
              {c.lab.status === "error" && c.lab.error?.code === "wrong-family" && c.lab.family && (
                <LabCommand family={c.lab.family} label={m.lab.command} copied={labCopied} onCopy={() => void copyLabCommand()} copy={m.lab.copy} copiedText={m.lab.copied} />
              )}
            </div>
          )}
        </>
      )}
    </>
  );

  const main: ReactNode = !c.boardId ? (
    <p className="console-empty">{m.noBoard}</p>
  ) : c.mode === "lab" ? (
    // The terminal stays mounted while the session lives, even with the tab hidden (no board is built then),
    // so its scrollback and a full-screen editor survive switching tabs.
    <Loaded fallback={<div className="console-terminal" />}>
      <LabTerminal
        theme={theme}
        label={m.lab.terminal}
        subscribe={c.lab.term.subscribe}
        onData={c.lab.sendTerm}
        onResize={c.lab.resize}
      />
    </Loaded>
  ) : !c.board || !c.shell ? (
    <p className="console-empty">{m.notYet(boardPart?.name ?? "")}</p>
  ) : (
    <>
      {c.mode === "real" && showProgram && (
        <div className="console-program">
          <textarea
            aria-label={m.program}
            value={c.program}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            wrap="off"
            onChange={(e) => c.setProgram(e.target.value)}
            onKeyDown={onProgramKey}
          />
          <div className="console-program-actions">
            <button type="button" className="icon-btn primary" disabled={c.busy || c.loading} onClick={c.runProgram}>{m.run}</button>
            <button type="button" className="icon-btn danger" disabled={!c.busy} onClick={c.stopProgram}>{m.stop}</button>
          </div>
        </div>
      )}
      {c.mode === "scripted" && showCode && (
        <div className="console-code">
          <div className="console-code-head">
            <span>{m.code(c.shell.codeFilename)}</span>
            <button type="button" className="icon-btn" onClick={() => void copyCode()}>{copied ? m.copied : m.copyCode}</button>
          </div>
          <pre tabIndex={0}>{c.shell.code}</pre>
        </div>
      )}
      {c.autoplay.available && (
        // The starter program runs by itself; this starts and stops it, and the choice is remembered (R192).
        <div className="console-autoplay" data-autoplay={c.autoplay.playing ? "playing" : "idle"}>
          <span className="console-autoplay-status" role="status">{c.autoplay.playing ? (c.mode === "real" ? ap.runningReal : ap.running) : ""}</span>
          {c.autoplay.playing ? (
            <button type="button" className="icon-btn" onClick={c.autoplay.stop}>{ap.stop}</button>
          ) : (
            <button type="button" className="icon-btn" disabled={c.busy || c.loading} onClick={c.autoplay.start}>{ap.run}</button>
          )}
        </div>
      )}
      <div className="console-log" ref={log} role="log" tabIndex={0} aria-label={m.output} aria-live="polite">
        {c.lines.map((l, i) => (
          <div key={i} className={`console-line console-${l.kind}${l.text.startsWith("\u2139 ") ? " console-info" : ""}`}>{l.text}</div>
        ))}
      </div>
      <form
        className="console-input"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <span className="console-prompt" aria-hidden="true">{c.prompt}</span>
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
          readOnly={c.busy || c.loading}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onInputKey}
        />
        <button type="submit" className="icon-btn primary" disabled={c.busy || c.loading}>{m.send}</button>
        {/* A line that never ends blocks the board as a program does: Stop is here too while the Program editor is closed. */}
        {c.busy && !showProgram && !c.autoplay.playing && (
          <button type="button" className="icon-btn danger" onClick={c.stopProgram}>{m.stop}</button>
        )}
        <button type="button" className="icon-btn" onClick={c.clear}>{m.clear}</button>
      </form>
      <p id={`${id}-hint`} className="assistant-hint console-hint">{c.busy ? m.running : c.mode === "real" ? m.realHint : m.inputHint}</p>
    </>
  );

  const shown: ReactNode = usb ? (
    <Loaded fallback={<div className="serial-monitor" />}>
      <SerialMonitor lang={lang} onClose={() => setUsb(false)} design={design} boardId={c.boardId} />
    </Loaded>
  ) : (
    main
  );

  return (
    <div className={`console-dock${compact ? " is-compact" : ""}`} role="region" aria-label={m.title} hidden={!open}>
      {/* The tab bar's actions slot while the tab shows; a plain row where there is no panel around. */}
      {actionsEl ? (open && actions ? createPortal(actions, actionsEl) : null) : actions && <div className="console-actions">{actions}</div>}
      {stacked ? (
        <>
          {/* On a phone the shell comes first and the board and parts fold below it, closed. */}
          <div className="console-main">{shown}</div>
          <details className="console-side">
            <summary>{m.sideSummary}</summary>
            {side}
          </details>
        </>
      ) : (
        <>
          <div className="console-side">{side}</div>
          <div className="console-main">{shown}</div>
        </>
      )}
    </div>
  );
}

/** The board's pins as the code left them (R165); nothing while no state has come in (the Vizio Lab images send none yet). */
function Pins({ rows, lang }: { rows: PinRow[]; lang: Lang }) {
  if (!rows.length) return null;
  const m = CONSOLE[lang].pins;
  return (
    <table className="console-pins" aria-label={m.title} data-console-pins="">
      <caption>{m.title}</caption>
      <tbody>
        {rows.map((r) => (
          <tr key={r.pin} data-pin={r.pin} data-state={r.kind} className={r.on ? "is-on" : undefined}>
            <th scope="row">{r.label}</th>
            <td>{r.state}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Devices({ devices, lang, onScene, tick }: { devices: SimDevice[]; lang: Lang; onScene: (partId: string, id: SceneKnob["id"], value: SceneValue) => void; tick: number }) {
  const m = CONSOLE[lang];
  if (!devices.length) return <p className="console-empty">{m.noDevices}</p>;
  const status = (d: SimDevice) => deviceStatus(d, devices, lang);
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

function Knob({ knob, lang, onChange }: { knob: SceneKnob; lang: Lang; onChange: (v: SceneValue) => void }) {
  const m = CONSOLE[lang];
  const label = m.knob[knob.id];
  if (knob.kind === "text") return <TextKnob label={label} send={m.send} onSend={onChange} />;
  if (knob.kind === "range") {
    const unit = m.unit[knob.unit];
    return (
      <label className="console-knob">
        <span>{label}</span>
        <input type="range" min={knob.min} max={knob.max} step={knob.step} value={knob.value} onChange={(e) => onChange(Number(e.target.value))} />
        <output>{knob.value}{unit.startsWith("°") ? "" : " "}{unit}</output>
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
  // hold: a press that stays until pressed again, so the maker can press the
  // button and then type the line that reads it (R111).
  return (
    <button type="button" className="icon-btn console-hold" aria-pressed={knob.value} onClick={() => onChange(!knob.value)}>
      {label}
    </button>
  );
}

/** A line "the phone" sends (the HC-05): the strip owns the text; the device gets it on Send. */
function TextKnob({ label, send, onSend }: { label: string; send: string; onSend: (v: string) => void }) {
  const [text, setText] = useState("");
  return (
    <form
      className="console-knob console-knob-text"
      onSubmit={(e) => {
        e.preventDefault();
        const line = text.trim();
        if (!line) return;
        onSend(line);
        setText("");
      }}
    >
      <label>
        <span>{label}</span>
        <input type="text" value={text} maxLength={120} onChange={(e) => setText(e.target.value)} />
      </label>
      <button type="submit" className="icon-btn" disabled={!text.trim()}>{send}</button>
    </form>
  );
}

function LabCommand({ family, label, copied, onCopy, copy, copiedText }: { family: LabFamily; label: string; copied: boolean; onCopy(): void; copy: string; copiedText: string }) {
  return (
    <div className="console-lab-command">
      <code aria-label={label}>{labCommand(family)}</code>
      <button type="button" className="icon-btn" onClick={onCopy}>{copied ? copiedText : copy}</button>
    </div>
  );
}
