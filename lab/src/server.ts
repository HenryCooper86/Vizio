// The companion's WebSocket server. Any web page the maker opens could try
// ws://127.0.0.1:7340, so the upgrade is refused (403) unless the page's
// Origin is Vizio's own (the hosted site, `npm run dev`, `npm run preview`)
// or one the maker lists in VIZIO_LAB_ORIGINS. A connection then says
// `hello` with the protocol version before anything else, and at most
// MAX_SESSIONS run at once.

import type { IncomingMessage } from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import { LAB_DESIGN_CAP, LAB_PROTOCOL, type LabIn, type LabOut, type LabFamily, labBoardsOf } from "../../src/sim/lab/protocol";
import { createSession, type Clock, type Session, type System } from "./session";

export const DEFAULT_ORIGINS = [
  "https://vizio.bionicloud.net",
  "http://127.0.0.1:5173",
  "http://localhost:5173",
  "http://127.0.0.1:4173",
];
export const MAX_SESSIONS = 4;
/** A connection has this long to say hello. */
export const HELLO_MS = 10_000;

/** The allowed origins: Vizio's own plus the comma-separated extra list. */
export function allowedOrigins(extra: string | undefined): Set<string> {
  const out = new Set(DEFAULT_ORIGINS);
  for (const o of (extra ?? "").split(",")) {
    const t = o.trim().replace(/\/+$/, "");
    if (t) out.add(t);
  }
  return out;
}

export function originAllowed(origin: string | undefined, allowed: Set<string>): boolean {
  return typeof origin === "string" && allowed.has(origin);
}

export type ServerOptions = {
  host: string;
  port: number;
  version: string;
  arch: string;
  /** Which image this companion is: decides the boards it runs. */
  family: LabFamily;
  /** The esp32 image with real firmware under QEMU (VIZIO_LAB_FIRMWARE). */
  firmware?: boolean;
  origins: Set<string>;
  system: System;
  clock?: Clock;
};

export function startServer(opts: ServerOptions): Promise<{ wss: WebSocketServer; close(): Promise<void> }> {
  const sessions = new Set<Session>();
  const wss = new WebSocketServer({
    host: opts.host,
    port: opts.port,
    // A design message is the biggest; the cap itself is checked on the text.
    maxPayload: LAB_DESIGN_CAP + 64 * 1024,
    verifyClient: (info: { origin: string; req: IncomingMessage }, done: (ok: boolean, code?: number, message?: string) => void) => {
      const ok = originAllowed(info.origin || info.req.headers.origin, opts.origins);
      if (!ok) opts.system.log(`refused a connection from origin ${JSON.stringify(info.origin ?? null)}`);
      done(ok, ok ? undefined : 403, ok ? undefined : "Forbidden");
    },
  });

  wss.on("connection", (ws: WebSocket) => {
    let n = 0;
    let session: Session | null = null;
    let greeted = false;
    const send = (m: LabOut) => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m));
    };
    const refuse = (m: Extract<LabOut, { type: "error" }>) => {
      send(m);
      ws.close(1008, m.code);
    };
    // A socket that never says hello holds nothing but itself: don't keep it for ever.
    const helloTimer = setTimeout(() => {
      if (!greeted) ws.close(1008, "protocol");
    }, HELLO_MS);
    ws.on("close", () => clearTimeout(helloTimer));

    ws.on("message", (data, isBinary) => {
      if (isBinary) return refuse({ type: "error", code: "protocol", message: "Messages are JSON text" });
      const text = Array.isArray(data) ? Buffer.concat(data).toString("utf8") : Buffer.from(data as ArrayBuffer).toString("utf8");
      if (!greeted) {
        let hello: LabIn | null = null;
        try {
          hello = JSON.parse(text) as LabIn;
        } catch {
          // handled below
        }
        if (!hello || hello.type !== "hello")
          return refuse({ type: "error", code: "protocol", message: "The first message is hello" });
        if (hello.protocol !== LAB_PROTOCOL)
          return refuse({ type: "error", code: "protocol", message: `Vizio Lab speaks protocol ${LAB_PROTOCOL}, not ${String(hello.protocol)}` });
        if (sessions.size >= MAX_SESSIONS)
          return refuse({ type: "error", code: "busy", message: `Vizio Lab already runs ${MAX_SESSIONS} sessions; close another Vizio tab` });
        greeted = true;
        n = nextId();
        const s = createSession({
          n,
          family: opts.family,
          firmware: opts.firmware,
          send,
          system: opts.system,
          clock: opts.clock,
          backlog: () => ws.bufferedAmount,
          onEnd: () => {
            sessions.delete(s);
            opts.system.log(`session ${n} ended`);
            if (ws.readyState === ws.OPEN) ws.close(1000, "session ended");
          },
        });
        session = s;
        sessions.add(s);
        opts.system.log(`session ${n} started`);
        send({ type: "hello", protocol: LAB_PROTOCOL, version: opts.version, arch: opts.arch, family: opts.family, boards: labBoardsOf(opts.family) });
        return;
      }
      void session?.receive(text);
    });
    ws.on("close", () => session?.socketClosed());
    ws.on("error", () => ws.terminate());
  });

  let count = 0;
  const nextId = () => ++count;

  return new Promise((resolve, reject) => {
    wss.once("error", reject);
    wss.once("listening", () => {
      wss.off("error", reject);
      resolve({
        wss,
        async close() {
          await Promise.all([...sessions].map((s) => s.end()));
          await new Promise<void>((done) => {
            for (const c of wss.clients) c.terminate();
            wss.close(() => done());
          });
        },
      });
    });
  });
}
