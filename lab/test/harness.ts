// What the image tests share: start an image on a free port, and a WebSocket
// client that does what the Console panel does. Each family's file
// (lab.test.ts for the Linux image, pico.test.ts, avr.test.ts) runs only with
// VIZIO_LAB_IT set, so `npm test` never needs Docker.

import { execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { expect } from "vitest";
import WebSocket from "ws";
import { runChecks } from "../../src/checks";
import type { Design } from "../../src/design/types";
import { LAB_PROTOCOL, type LabOut } from "../../src/sim/lab/protocol";

export const ORIGIN = "http://127.0.0.1:5173";

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const s = createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const port = (s.address() as { port: number }).port;
      s.close(() => resolve(port));
    });
  });

export type Client = {
  ws: WebSocket;
  out: LabOut[];
  /** When each message arrived (Date.now()), by index in `out`. */
  at: number[];
  /** Everything the terminal printed so far. */
  text(): string;
  waitFor<T extends LabOut["type"]>(type: T, ms?: number): Promise<Extract<LabOut, { type: T }>>;
  waitText(re: RegExp, ms?: number): Promise<string>;
};

export type Lab = {
  url: string;
  connect(origin: string): Promise<Client>;
  session(design: Design, boardType: string): Promise<Client>;
  stop(): void;
};

/** Start `image` (the container listens on 7340) on a free port and wait for a hello; `args` are more of docker run's. */
export async function startLab(image: string, family: string, args: string[] = []): Promise<Lab> {
  const name = `vizio-lab-it-${family}-${process.pid}`;
  const port = await freePort();
  const url = `ws://127.0.0.1:${port}/`;
  execFileSync("docker", ["run", "-d", "--rm", "--init", "--name", name, "-p", `127.0.0.1:${port}:7340`, "-e", "VIZIO_LAB_VERSION=it", ...args, image], {
    stdio: "pipe",
  });
  const connect = (origin: string) => connectTo(url, origin);
  const lab: Lab = {
    url,
    connect,
    async session(design, boardType) {
      // A closed session lingers 5 s and at most four run: wait for a place.
      let c: Client;
      for (let tries = 0; ; tries++) {
        c = await connect(ORIGIN);
        c.ws.send(JSON.stringify({ type: "hello", protocol: LAB_PROTOCOL, app: "lab-test" }));
        const first = await Promise.race([c.waitFor("hello"), c.waitFor("error")]);
        if (first.type === "hello") break;
        c.ws.close();
        if (first.code !== "busy" || tries >= 20) throw new Error(`no session: ${first.code} ${first.message}`);
        await new Promise((r) => setTimeout(r, 500));
      }
      const board = design.parts.find((p) => p.type === boardType)!;
      c.ws.send(JSON.stringify({ type: "design", design, warnings: runChecks(design), boardId: board.id, lang: "en", cols: 120, rows: 30 }));
      return c;
    },
    stop() {
      try {
        execFileSync("docker", ["rm", "-f", name], { stdio: "pipe" });
      } catch {
        // already gone
      }
    },
  };
  // Up when a hello is answered.
  const deadline = Date.now() + 30_000;
  for (;;) {
    try {
      const c = await connect(ORIGIN);
      c.ws.send(JSON.stringify({ type: "hello", protocol: LAB_PROTOCOL, app: "lab-test" }));
      const h = await c.waitFor("hello", 2000);
      expect(h).toMatchObject({ protocol: LAB_PROTOCOL, version: "it", family });
      expect(["arm64", "x64"]).toContain(h.arch);
      c.ws.close();
      return lab;
    } catch (e) {
      if (Date.now() > deadline) {
        lab.stop();
        throw e;
      }
      await new Promise((r) => setTimeout(r, 300));
    }
  }
}

function connectTo(url: string, origin: string): Promise<Client> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { origin });
    const out: LabOut[] = [];
    const at: number[] = [];
    const listeners: (() => void)[] = [];
    ws.on("message", (d) => {
      out.push(JSON.parse(String(d)) as LabOut);
      at.push(Date.now());
      for (const l of [...listeners]) l();
    });
    const text = () =>
      out
        .filter((m) => m.type === "term.out")
        .map((m) => (m as { data: string }).data)
        .join("")
        // Colours, bracketed paste and window titles: the text a maker reads.
        .replace(/\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07]*\x07/g, "");
    const until = <R>(check: () => R | undefined, ms: number, what: string) =>
      new Promise<R>((res, rej) => {
        const done = () => {
          const r = check();
          if (r === undefined) return;
          listeners.splice(listeners.indexOf(done), 1);
          clearTimeout(timer);
          res(r);
        };
        const timer = setTimeout(() => {
          listeners.splice(listeners.indexOf(done), 1);
          rej(new Error(`timed out waiting for ${what}; terminal so far:\n${text()}\nmessages: ${out.map((m) => m.type).join(",")}`));
        }, ms);
        listeners.push(done);
        done();
      });
    ws.on("open", () =>
      resolve({
        ws,
        out,
        at,
        text,
        waitFor: (type, ms = 20_000) => until(() => out.find((m) => m.type === type) as never, ms, type),
        waitText: (re, ms = 20_000) => until(() => text().match(re)?.[0], ms, String(re)),
      }),
    );
    ws.on("unexpected-response", (_req, res) => reject(new Error(`HTTP ${res.statusCode}`)));
    ws.on("error", reject);
  });
}

/** Type a line and wait for `expect` in what the terminal prints after it. */
export async function run(c: Client, line: string, expect: RegExp, ms = 30_000): Promise<string> {
  const before = c.text().length;
  c.ws.send(JSON.stringify({ type: "term.in", data: `${line}\r` }));
  return new Promise<string>((resolve, reject) => {
    const start = Date.now();
    const poll = setInterval(() => {
      const after = c.text().slice(before);
      if (expect.test(after)) {
        clearInterval(poll);
        resolve(after);
      } else if (Date.now() - start > ms) {
        clearInterval(poll);
        reject(new Error(`no ${expect} after ${JSON.stringify(line)}; got:\n${JSON.stringify(after)}`));
      }
    }, 50);
  });
}

/** Write a file in the session's shell with a quoted heredoc (no expansion). */
export function heredoc(path: string, content: string): string {
  return `cat > ${path} <<'VIZIO_EOF'\r${content.replace(/\n/g, "\r")}\rVIZIO_EOF`;
}

/** Wait until `check` holds over the messages so far. */
export async function waitUntil(c: Client, check: () => boolean, ms: number, what: string) {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}; terminal so far:\n${c.text()}`);
    await new Promise((r) => setTimeout(r, 50));
  }
}
