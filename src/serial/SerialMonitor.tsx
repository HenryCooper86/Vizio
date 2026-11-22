// The real board's serial monitor, shown in the Console tab in place of the
// simulated shell: choose a board in the browser's own port list, read what
// it prints, send it lines. It is the first step towards the diagram showing
// a real board; for now the diagram stays on the simulation, and this says so.
// Loaded only when opened. Web Serial exists in Chrome and Edge on a computer;
// elsewhere this explains that and offers nothing to press.

import { useEffect, useId, useRef, useState } from "react";
import type { Lang } from "../i18n/lang";
import { SERIAL } from "../i18n/serial";
import { EMPTY_LOG, appendLog, type SerialLog } from "./log";
import { BAUD_RATES, DEFAULT_BAUD, LINE_ENDINGS, browserSerial, openSession, type LineEnding, type SerialLike, type Session } from "./session";

/** The speed and line ending last used, kept on this device. */
export const SERIAL_KEY = "vizio-maker-v1:serial";

type Saved = { baud: number; ending: LineEnding };

function loadSaved(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(SERIAL_KEY) ?? "null");
    return {
      baud: (BAUD_RATES as readonly number[]).includes(v?.baud) ? v.baud : DEFAULT_BAUD,
      ending: typeof v?.ending === "string" && v.ending in LINE_ENDINGS ? (v.ending as LineEnding) : "lf",
    };
  } catch {
    return { baud: DEFAULT_BAUD, ending: "lf" };
  }
}

type Status = "idle" | "connecting" | "connected";
type Problem = "cancelled" | "failed" | "lost" | null;

type Props = {
  lang: Lang;
  /** Back to the simulated console. */
  onClose(): void;
  /** The browser's Web Serial entry point; a test passes its own. */
  serial?: SerialLike | null;
};

export default function SerialMonitor({ lang, onClose, serial = browserSerial() }: Props) {
  const m = SERIAL[lang];
  const id = useId();
  const [saved, setSaved] = useState(loadSaved);
  const [status, setStatus] = useState<Status>("idle");
  const [problem, setProblem] = useState<Problem>(null);
  const [log, setLog] = useState<SerialLog>(EMPTY_LOG);
  const [draft, setDraft] = useState("");
  const session = useRef<Session | null>(null);
  const logEl = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const alive = useRef(true);

  // Leaving the monitor (or the page) lets go of the port, so another program can have it.
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      void session.current?.close();
      session.current = null;
    };
  }, []);

  useEffect(() => {
    logEl.current?.scrollTo?.({ top: logEl.current.scrollHeight });
  }, [log]);

  const remember = (next: Saved) => {
    setSaved(next);
    try {
      localStorage.setItem(SERIAL_KEY, JSON.stringify(next));
    } catch {
      /* remembering the speed is a convenience only */
    }
  };

  const connect = async () => {
    if (!serial || status !== "idle") return;
    setProblem(null);
    let port;
    try {
      port = await serial.requestPort();
    } catch {
      // The maker closed the list without choosing: not an error, but say why nothing happened.
      if (alive.current) setProblem("cancelled");
      return;
    }
    setStatus("connecting");
    try {
      const opened = await openSession(port, saved.baud, {
        onText: (text) => alive.current && setLog((l) => appendLog(l, text)),
        onLost: () => {
          session.current = null;
          if (!alive.current) return;
          setStatus("idle");
          setProblem("lost");
        },
      });
      if (!alive.current) return void opened.close();
      session.current = opened;
      setStatus("connected");
      input.current?.focus();
    } catch {
      if (!alive.current) return;
      setStatus("idle");
      setProblem("failed");
    }
  };

  const disconnect = async () => {
    const open = session.current;
    session.current = null;
    await open?.close();
    if (alive.current) setStatus("idle");
  };

  const send = async () => {
    const open = session.current;
    if (!open) return;
    try {
      await open.write(draft + LINE_ENDINGS[saved.ending]);
      setDraft("");
    } catch {
      /* the port closed under the write: the lost-board notice says so */
    }
  };

  if (!serial) {
    return (
      <div className="serial-monitor" data-serial="unsupported">
        <p className="console-empty" role="status">
          {m.unsupported}
        </p>
        <p className="serial-row">
          <button type="button" className="icon-btn" onClick={onClose}>
            {m.back}
          </button>
        </p>
      </div>
    );
  }

  const connected = status === "connected";
  return (
    <div className="serial-monitor" role="group" aria-label={m.title} data-serial={status}>
      <div className="serial-row">
        <label htmlFor={`${id}-baud`}>{m.baud}</label>
        <select id={`${id}-baud`} value={saved.baud} disabled={status !== "idle"} onChange={(e) => remember({ ...saved, baud: Number(e.target.value) })}>
          {BAUD_RATES.map((baud) => (
            <option key={baud} value={baud}>
              {baud}
            </option>
          ))}
        </select>
        {connected ? (
          <button type="button" className="icon-btn" onClick={() => void disconnect()}>
            {m.disconnect}
          </button>
        ) : (
          <button type="button" className="icon-btn primary" disabled={status !== "idle"} onClick={() => void connect()}>
            {m.connect}
          </button>
        )}
        <button type="button" className="icon-btn serial-back" onClick={onClose}>
          {m.back}
        </button>
      </div>
      <p className="assistant-hint serial-status" role="status" data-serial-status="">
        {connected ? m.connected(saved.baud) : status === "connecting" ? m.connecting : problem ? m[problem] : m.intro}
      </p>
      <div className="console-log" ref={logEl} role="log" aria-label={m.output} aria-live="polite" data-serial-log="">
        {log.dropped > 0 && <div className="console-line console-info">{m.dropped(log.dropped)}</div>}
        {log.lines.map((line, i) => (
          <div key={log.dropped + i} className="console-line">
            {line}
          </div>
        ))}
        {log.open && <div className="console-line">{log.open}</div>}
        {connected && !log.lines.length && !log.open && <div className="console-line console-info">{m.waiting}</div>}
      </div>
      <form
        className="console-input"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <input
          ref={input}
          aria-label={m.input}
          value={draft}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          disabled={!connected}
          onChange={(e) => setDraft(e.target.value)}
        />
        <select aria-label={m.ending} value={saved.ending} onChange={(e) => remember({ ...saved, ending: e.target.value as LineEnding })}>
          {(Object.keys(LINE_ENDINGS) as LineEnding[]).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).map((ending) => (
            <option key={ending} value={ending}>
              {m.endings[ending]}
            </option>
          ))}
        </select>
        <button type="submit" className="icon-btn primary" disabled={!connected}>
          {m.send}
        </button>
        <button type="button" className="icon-btn" onClick={() => setLog(EMPTY_LOG)}>
          {m.clear}
        </button>
      </form>
    </div>
  );
}

/** The line endings in the order a maker expects: the usual one first. */
const ORDER: LineEnding[] = ["lf", "crlf", "cr", "none"];
