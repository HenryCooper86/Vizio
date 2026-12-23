// The real board's serial monitor, shown in the Console tab in place of the
// simulated shell: choose a board in the browser's own port list, read what
// it prints, send it lines. It is the first step towards the diagram showing
// a real board; for now the diagram stays on the simulation, and this says so.
// Loaded only when opened. Web Serial exists in Chrome and Edge on a computer;
// elsewhere this explains that and offers nothing to press.
//
// For a design on a Pico 2 or Pico W it can also put the design's starter
// program on the board as main.py and start it (rawRepl.ts does the talking).

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useWarningsHidden } from "../challenges/hiding";
import type { Design } from "../design/types";
import type { Lang } from "../i18n/lang";
import { SERIAL } from "../i18n/serial";
import { getPart } from "../parts/catalog";
import { starterProgram } from "../program/starterProgram";
import { EMPTY_LOG, appendLog, type SerialLog } from "./log";
import { MICROPYTHON_DOWNLOAD, UploadError, isPicoBoard, openRawRepl, type PicoBoard, type Progress, type RawRepl, type ReplOptions } from "./rawRepl";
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

/** Where putting the starter program on the board has got to. */
type Upload =
  | { phase: "idle" }
  | { phase: "busy"; progress: Progress }
  | { phase: "confirm"; machine: string }
  | { phase: "done"; backup: string | null }
  | { phase: "cancelled" }
  | { phase: "failed"; error: UploadError };

type Props = {
  lang: Lang;
  /** Back to the simulated console. */
  onClose(): void;
  /** The browser's Web Serial entry point; a test passes its own. */
  serial?: SerialLike | null;
  /** The design and the console's board: on a Pico 2 or Pico W, its starter program can be put on the board. */
  design?: Design;
  boardId?: string | null;
  /** The raw REPL's waits; a test passes short ones. */
  replOptions?: ReplOptions;
};

export default function SerialMonitor({ lang, onClose, serial = browserSerial(), design, boardId = null, replOptions }: Props) {
  const m = SERIAL[lang];
  const u = m.upload;
  // A running challenge hides the starter program: its header names what the checks found.
  const hidden = useWarningsHidden();
  const boardType = design?.parts.find((x) => x.id === boardId)?.type;
  const pico: PicoBoard | null = boardType && isPicoBoard(boardType) ? boardType : null;
  const starter = useMemo(() => (design && boardId && pico && !hidden ? starterProgram(design, boardId, lang) : null), [design, boardId, pico, hidden, lang]);
  const [upload, setUpload] = useState<Upload>({ phase: "idle" });
  // True from the press until the upload ends; the raw REPL waiting on the maker's answer; a lost cable the upload already reported.
  const uploading = useRef(false);
  const pending = useRef<{ repl: RawRepl; code: string } | null>(null);
  const uploadLost = useRef(false);
  const id = useId();
  const [saved, setSaved] = useState(loadSaved);
  const [status, setStatus] = useState<Status>("idle");
  const [problem, setProblem] = useState<Problem>(null);
  const [log, setLog] = useState<SerialLog>(EMPTY_LOG);
  const [draft, setDraft] = useState("");
  const session = useRef<Session | null>(null);
  const logEl = useRef<HTMLDivElement>(null);
  const uploadEl = useRef<HTMLDivElement>(null);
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

  // In a short panel the monitor scrolls: what the upload says now is brought into view.
  useEffect(() => {
    if (upload.phase !== "idle") uploadEl.current?.scrollIntoView?.({ block: "nearest" });
  }, [upload.phase]);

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
    setUpload({ phase: "idle" });
    uploadLost.current = false;
    try {
      const opened = await openSession(port, saved.baud, {
        onText: (text) => alive.current && setLog((l) => appendLog(l, text)),
        onLost: () => {
          session.current = null;
          if (!alive.current) return;
          setStatus("idle");
          // A pulled cable during an upload is reported once, by the upload, with what state the board is in.
          if (pending.current) {
            pending.current = null;
            uploading.current = false;
            setUpload({ phase: "failed", error: new UploadError("lost", "check") });
            return;
          }
          if (uploading.current || uploadLost.current) {
            uploadLost.current = false;
            return;
          }
          setProblem("lost");
        },
      });
      if (!alive.current) return void opened.close();
      session.current = opened;
      setStatus("connected");
      input.current?.focus({ preventScroll: true }); // in a short panel the lines above it stay in view
    } catch {
      if (!alive.current) return;
      setStatus("idle");
      setProblem("failed");
    }
  };

  const disconnect = async () => {
    const open = session.current;
    session.current = null;
    if (pending.current) {
      pending.current = null;
      uploading.current = false;
      setUpload({ phase: "idle" });
    }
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

  const uploadFailed = (e: unknown) => {
    uploading.current = false;
    pending.current = null;
    const error = e instanceof UploadError ? e : new UploadError("stuck", "check");
    if (error.code === "lost") uploadLost.current = true;
    if (alive.current) setUpload({ phase: "failed", error });
  };

  const progress = (p: Progress) => alive.current && setUpload({ phase: "busy", progress: p });

  const finishPut = async (repl: RawRepl, code: string) => {
    const { backup } = await repl.putMain(code, progress);
    progress({ step: "restarting" });
    await repl.runMain();
    uploading.current = false;
    if (alive.current) setUpload({ phase: "done", backup });
  };

  const putStarter = async () => {
    const open = session.current;
    if (!open || !starter || uploading.current) return;
    // The program as it is now: a design edit while the maker answers doesn't change what is written.
    const code = starter.code;
    uploading.current = true;
    progress({ step: "checking" });
    try {
      const repl = await openRawRepl(open, replOptions);
      const who = await repl.identify();
      if (who.kind !== pico) {
        pending.current = { repl, code };
        if (alive.current) setUpload({ phase: "confirm", machine: who.machine });
        return;
      }
      await finishPut(repl, code);
    } catch (e) {
      uploadFailed(e);
    }
  };

  const confirmPut = async () => {
    const held = pending.current;
    pending.current = null;
    if (!held) return;
    try {
      await finishPut(held.repl, held.code);
    } catch (e) {
      uploadFailed(e);
    }
  };

  const cancelPut = async () => {
    const held = pending.current;
    pending.current = null;
    if (!held) return;
    try {
      await held.repl.leave();
    } catch {
      /* the board is left at its raw prompt; the next connection's Ctrl-C clears it */
    }
    uploading.current = false;
    if (alive.current) setUpload({ phase: "cancelled" });
  };

  /** Ctrl-C: stops the program MicroPython is running, as in any terminal. */
  const stopProgram = async () => {
    try {
      await session.current?.write("\x03");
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
  const locked = upload.phase === "busy" || upload.phase === "confirm";
  const boardName = pico ? (getPart(pico)?.name ?? pico) : "";
  const install = pico && (
    <>
      <ol className="serial-upload-steps">
        {u.install(boardName).map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <p className="serial-upload-line">
        <a href={MICROPYTHON_DOWNLOAD[pico]} target="_blank" rel="noopener noreferrer">
          {u.download(boardName)}
        </a>
      </p>
    </>
  );
  const uploadStatus = (() => {
    switch (upload.phase) {
      case "idle":
        return <p className="serial-upload-line assistant-hint">{u.hint}</p>;
      case "busy": {
        const p = upload.progress;
        return <p className="serial-upload-line">{p.step === "writing" ? u.writing(p.percent) : u[p.step]}</p>;
      }
      case "confirm":
        return (
          <>
            <p className="serial-upload-line">{u.otherBoard(upload.machine || u.noName, boardName)}</p>
            <p className="serial-row">
              <button type="button" className="icon-btn primary" onClick={() => void confirmPut()}>
                {u.writeAnyway}
              </button>
              <button type="button" className="icon-btn" onClick={() => void cancelPut()}>
                {u.cancel}
              </button>
            </p>
          </>
        );
      case "done":
        return <p className="serial-upload-line">{u.done(upload.backup)}</p>;
      case "cancelled":
        return <p className="serial-upload-line">{u.cancelled}</p>;
      case "failed": {
        const e = upload.error;
        if (e.code === "no-answer" || e.code === "not-micropython")
          return (
            <>
              <p className="serial-upload-line">{e.code === "no-answer" ? u.noAnswer : u.notMicroPython(e.detail)}</p>
              {install}
            </>
          );
        if (e.code === "board-error")
          return (
            <>
              <p className="serial-upload-line">{u.boardError}</p>
              <pre className="serial-upload-error">{e.detail}</pre>
              <p className="serial-upload-line">{u.untouched}</p>
            </>
          );
        return (
          <p className="serial-upload-line">
            {e.code === "lost" ? u.lost : u.stuck} {e.stage === "restart" ? u.saved(e.backup) : u.state[e.stage]}
          </p>
        );
      }
    }
  })();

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
      {starter && (
        <div className="serial-upload" data-upload={upload.phase}>
          <div className="serial-row">
            <button type="button" className="icon-btn primary" disabled={!connected || locked} onClick={() => void putStarter()}>
              {u.put}
            </button>
            {connected && (
              <button type="button" className="icon-btn" disabled={locked} onClick={() => void stopProgram()}>
                {u.stop}
              </button>
            )}
          </div>
          <div className="serial-upload-status" ref={uploadEl} role="status" data-upload-status="">
            {uploadStatus}
          </div>
        </div>
      )}
      <div className="console-log" ref={logEl} role="log" tabIndex={0} aria-label={m.output} aria-live="polite" data-serial-log="">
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
          disabled={!connected || locked}
          onChange={(e) => setDraft(e.target.value)}
        />
        <select aria-label={m.ending} value={saved.ending} onChange={(e) => remember({ ...saved, ending: e.target.value as LineEnding })}>
          {(Object.keys(LINE_ENDINGS) as LineEnding[]).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).map((ending) => (
            <option key={ending} value={ending}>
              {m.endings[ending]}
            </option>
          ))}
        </select>
        <button type="submit" className="icon-btn primary" disabled={!connected || locked}>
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
