// @vitest-environment node
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { LAB_PROTOCOL, type LabOut } from "../../src/sim/lab/protocol";
import type { System } from "./session";
import { DEFAULT_ORIGINS, MAX_SESSIONS, allowedOrigins, originAllowed, startServer } from "./server";

describe("the Origin allowlist", () => {
  it("lets Vizio's own pages in and nothing else", () => {
    const allowed = allowedOrigins(undefined);
    for (const o of DEFAULT_ORIGINS) expect(originAllowed(o, allowed)).toBe(true);
    for (const o of [undefined, "", "null", "https://evil.example", "http://127.0.0.1:5174", "https://vizio.bionicloud.net.evil.example", "http://vizio.bionicloud.net"])
      expect(originAllowed(o, allowed)).toBe(false);
  });

  it("VIZIO_LAB_ORIGINS adds comma-separated origins", () => {
    const allowed = allowedOrigins(" http://192.168.1.5:5173/ ,https://lab.example ,");
    expect(originAllowed("http://192.168.1.5:5173", allowed)).toBe(true);
    expect(originAllowed("https://lab.example", allowed)).toBe(true);
    expect(originAllowed("https://vizio.bionicloud.net", allowed)).toBe(true);
  });
});

// A system that never gets used: these tests stop at hello.
const idle: System = {
  log: () => {},
  prepareUser: async () => {
    throw new Error("unused");
  },
  writeHomeFile: async () => null,
  dev: { i2c: () => () => {}, uart: async () => null },
  serveBridge: async () => null,
  spawnShell: () => {
    throw new Error("unused");
  },
};

describe("the WebSocket server", () => {
  let close: (() => Promise<void>) | null = null;
  afterEach(async () => {
    await close?.();
    close = null;
  });

  const start = async () => {
    const s = await startServer({ host: "127.0.0.1", port: 0, version: "test", arch: "arm64", family: "linux", origins: allowedOrigins(undefined), system: idle });
    close = s.close;
    return `ws://127.0.0.1:${(s.wss.address() as AddressInfo).port}/`;
  };
  const open = (url: string, origin: string) =>
    new Promise<{ ws: WebSocket; next(): Promise<LabOut>; closed: Promise<number> }>((resolve, reject) => {
      const ws = new WebSocket(url, { origin });
      const queue: LabOut[] = [];
      const waiting: ((m: LabOut) => void)[] = [];
      ws.on("message", (d) => {
        const m = JSON.parse(String(d)) as LabOut;
        const w = waiting.shift();
        if (w) w(m);
        else queue.push(m);
      });
      const closed = new Promise<number>((r) => ws.on("close", (code) => r(code)));
      ws.on("open", () =>
        resolve({ ws, closed, next: () => new Promise((r) => (queue.length ? r(queue.shift()!) : waiting.push(r))) }),
      );
      ws.on("unexpected-response", (_req, res) => reject(new Error(`HTTP ${res.statusCode}`)));
      ws.on("error", reject);
    });

  it("refuses a page from another origin with 403", async () => {
    const url = await start();
    await expect(open(url, "https://evil.example")).rejects.toThrow("HTTP 403");
  });

  it("answers hello with its protocol, version and arch", async () => {
    const url = await start();
    const c = await open(url, "http://127.0.0.1:5173");
    c.ws.send(JSON.stringify({ type: "hello", protocol: LAB_PROTOCOL, app: "test" }));
    expect(await c.next()).toEqual({
      type: "hello",
      protocol: LAB_PROTOCOL,
      version: "test",
      arch: "arm64",
      family: "linux",
      boards: ["raspberry-pi-5", "raspberry-pi-4", "rdk-x5", "rdk-x3", "rdk-x3-module", "rdk-s100"],
    });
    c.ws.close();
  });

  it("closes on another protocol or anything but hello first", async () => {
    const url = await start();
    const a = await open(url, "http://localhost:5173");
    a.ws.send(JSON.stringify({ type: "hello", protocol: LAB_PROTOCOL + 1, app: "test" }));
    expect(await a.next()).toMatchObject({ type: "error", code: "protocol" });
    expect(await a.closed).toBe(1008);
    const b = await open(url, "http://localhost:5173");
    b.ws.send(JSON.stringify({ type: "term.in", data: "ls\n" }));
    expect(await b.next()).toMatchObject({ type: "error", code: "protocol" });
    expect(await b.closed).toBe(1008);
  });

  it(`runs at most ${MAX_SESSIONS} sessions`, async () => {
    const url = await start();
    const hello = JSON.stringify({ type: "hello", protocol: LAB_PROTOCOL, app: "test" });
    for (let i = 0; i < MAX_SESSIONS; i++) {
      const c = await open(url, "https://vizio.bionicloud.net");
      c.ws.send(hello);
      expect((await c.next()).type).toBe("hello");
    }
    const extra = await open(url, "https://vizio.bionicloud.net");
    extra.ws.send(hello);
    expect(await extra.next()).toMatchObject({ type: "error", code: "busy" });
  });
});
