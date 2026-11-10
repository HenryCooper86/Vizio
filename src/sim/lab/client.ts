// The panel's side of Vizio Lab: one WebSocket to the companion on this
// computer (127.0.0.1). It finds out within a deadline whether a companion
// answers, checks the protocol version, and hands everything it receives to
// the hooks as data: nothing the companion sends is ever run or put in the
// page as HTML. The hook in useConsole owns the retry (every 5 s while the
// panel wants the lab and none answered).

import type { Warning } from "../../checks/types";
import type { Design } from "../../design/types";
import type { Lang } from "../../i18n/lang";
import type { SimVisual } from "../types";
import { LAB_PORT_BY_FAMILY, LAB_PROTOCOL, type LabErrorCode, type LabFamily, type LabIn, type LabOut } from "./protocol";

/**
 * How long a companion has to open the socket and say hello. A port nobody listens on is refused
 * in milliseconds whatever this is, so the deadline only matters while the socket stays pending:
 * on Chrome's first connection from the site to 127.0.0.1 (its local network access check) a
 * shorter deadline said "isn't running" for a few seconds before the late hello connected.
 */
export const LAB_DEADLINE_MS = 6000;

export type LabHooks = {
  /** Hello both ways, protocol agreed: the panel may send its design. */
  onConnected(version: string, companion: { family: LabFamily | null; boards: string[] }): void;
  /** The shell runs. */
  onReady(info: { user: string; host: string; uarts: string[]; setupFile: string | null }): void;
  /** A later design was applied; the shell was kept. */
  onUpdated(): void;
  onTerm(data: string): void;
  onExit(code: number): void;
  onVisuals(visuals: ReadonlyMap<string, SimVisual>): void;
  /** Nobody answered in time, or the socket failed before hello. */
  onUnavailable(): void;
  onError(code: LabErrorCode, message: string): void;
  /** The socket ended after a good hello. */
  onClose(): void;
};

export interface LabHandle {
  send(msg: LabIn): void;
  sendDesign(design: Design, warnings: Warning[], boardId: string, lang: Lang, cols: number, rows: number): void;
  close(): void;
}

export const labSupported = (): boolean => typeof WebSocket === "function";

/** The family's companion port: `?lab=PORT` on the page wins for every family. */
export function labPort(family: LabFamily): number {
  try {
    const raw = new URLSearchParams(window.location.search).get("lab");
    const n = raw === null ? NaN : Number(raw);
    if (Number.isInteger(n) && n > 0 && n < 65536) return n;
  } catch {
    /* no location: the default */
  }
  return LAB_PORT_BY_FAMILY[family];
}

export const labUrl = (family: LabFamily = "linux"): string => `ws://127.0.0.1:${labPort(family)}/`;

export function connectLab(hooks: LabHooks, family: LabFamily = "linux"): LabHandle {
  let socket: WebSocket | null = null;
  let done = false; // no more hooks after this
  let greeted = false;
  // The deadline passed and the panel was told "unavailable", but the socket stays: Chrome may be
  // asking the maker to allow local network access, and a late hello still connects.
  let reported = false;
  let deadline: ReturnType<typeof setTimeout> | null = null;

  const stop = () => {
    done = true;
    if (deadline) clearTimeout(deadline);
    deadline = null;
    const s = socket;
    socket = null;
    if (s) {
      s.onopen = s.onmessage = s.onerror = s.onclose = null;
      try {
        s.close();
      } catch {
        /* already closed */
      }
    }
  };
  const unavailable = () => {
    if (done) return;
    stop();
    if (!reported) hooks.onUnavailable();
  };
  const deadlinePassed = () => {
    deadline = null;
    if (done || greeted || reported) return;
    reported = true;
    hooks.onUnavailable();
  };

  try {
    socket = new WebSocket(labUrl(family));
  } catch {
    // A page that may not open a plain socket (a browser's mixed-content rule) throws here.
    queueMicrotask(unavailable);
    return { send() {}, sendDesign() {}, close: stop };
  }
  const ws = socket;
  deadline = setTimeout(deadlinePassed, LAB_DEADLINE_MS);

  const send = (msg: LabIn) => {
    if (!done && ws.readyState === 1) ws.send(JSON.stringify(msg));
  };

  ws.onopen = () => send({ type: "hello", protocol: LAB_PROTOCOL, app: "vizio" });
  ws.onerror = () => {
    if (!greeted) unavailable();
  };
  ws.onclose = () => {
    if (done) return;
    if (!greeted) return unavailable();
    stop();
    hooks.onClose();
  };
  ws.onmessage = (ev) => {
    if (done || typeof ev.data !== "string") return;
    let m: LabOut;
    try {
      m = JSON.parse(ev.data) as LabOut;
    } catch {
      return;
    }
    if (!m || typeof m !== "object") return;
    if (!greeted) {
      // A companion that refuses a session says why and closes: busy, or another protocol version.
      if (m.type === "error") {
        stop();
        hooks.onError(m.code, String(m.message));
        return;
      }
      if (m.type !== "hello") return;
      if (deadline) clearTimeout(deadline);
      deadline = null;
      if (m.protocol !== LAB_PROTOCOL) {
        stop();
        // The panel words this per language from the code; the sentence here is only detail.
        hooks.onError("protocol", `Vizio Lab speaks protocol ${String(m.protocol)}; this page speaks ${LAB_PROTOCOL}.`);
        return;
      }
      greeted = true;
      const known = (["linux", "avr", "esp32", "pico"] as const).find((f) => f === m.family) ?? null;
      hooks.onConnected(String(m.version), { family: known, boards: Array.isArray(m.boards) ? m.boards.map(String) : [] });
      return;
    }
    switch (m.type) {
      case "ready":
        hooks.onReady({ user: String(m.user), host: String(m.host), uarts: m.uarts ?? [], setupFile: m.setupFile ?? null });
        break;
      case "updated":
        hooks.onUpdated();
        break;
      case "term.out":
        if (typeof m.data === "string") hooks.onTerm(m.data);
        break;
      case "term.exit":
        hooks.onExit(Number(m.code));
        break;
      case "visuals":
        if (Array.isArray(m.entries)) hooks.onVisuals(new Map(m.entries));
        break;
      case "error":
        hooks.onError(m.code, String(m.message));
        break;
    }
  };

  return {
    send,
    sendDesign: (design, warnings, boardId, lang, cols, rows) => send({ type: "design", design, warnings, boardId, lang, cols, rows }),
    close: stop,
  };
}
