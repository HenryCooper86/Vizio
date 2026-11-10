// The Lab client against a fake WebSocket: the deadline, the hello, the
// protocol check and the dispatch of what the companion sends.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { connectLab, labUrl, LAB_DEADLINE_MS, type LabHooks } from "./client";
import { FakeSocket } from "./fakeSocket";
import { LAB_PROTOCOL } from "./protocol";

function hooks() {
  const log: string[] = [];
  const h: LabHooks = {
    onConnected: (v) => log.push(`connected ${v}`),
    onReady: (i) => log.push(`ready ${i.user}@${i.host}`),
    onUpdated: () => log.push("updated"),
    onTerm: (d) => log.push(`term ${d}`),
    onExit: (c) => log.push(`exit ${c}`),
    onVisuals: (v) => log.push(`visuals ${v.size}`),
    onUnavailable: () => log.push("unavailable"),
    onError: (c, m) => log.push(`error ${c} ${m}`),
    onClose: () => log.push("close"),
  };
  return { h, log };
}
const hello = { type: "hello", protocol: LAB_PROTOCOL, version: "1.2.3", arch: "arm64", family: "linux", boards: ["raspberry-pi-5"] };

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.all = [];
  vi.stubGlobal("WebSocket", FakeSocket);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the Lab client", () => {
  it("aims at 127.0.0.1 on the default port, or ?lab=PORT", () => {
    expect(labUrl()).toBe("ws://127.0.0.1:7340/");
    window.history.replaceState(null, "", "/?lab=7400");
    expect(labUrl()).toBe("ws://127.0.0.1:7400/");
    window.history.replaceState(null, "", "/?lab=nope");
    expect(labUrl()).toBe("ws://127.0.0.1:7340/");
    window.history.replaceState(null, "", "/");
  });

  it("aims at the family's own port, and ?lab=PORT wins for every family", () => {
    expect(labUrl("linux")).toBe("ws://127.0.0.1:7340/");
    expect(labUrl("avr")).toBe("ws://127.0.0.1:7341/");
    expect(labUrl("esp32")).toBe("ws://127.0.0.1:7342/");
    expect(labUrl("pico")).toBe("ws://127.0.0.1:7343/");
    window.history.replaceState(null, "", "/?lab=7400");
    expect(labUrl("avr")).toBe("ws://127.0.0.1:7400/");
    window.history.replaceState(null, "", "/");
    const { h } = hooks();
    connectLab(h, "pico");
    expect(FakeSocket.all[0].url).toBe("ws://127.0.0.1:7343/");
  });

  it("passes the hello's family and boards to onConnected, and a wrong-family refusal as an error", () => {
    const seen: unknown[] = [];
    const { h, log } = hooks();
    connectLab({ ...h, onConnected: (v, c) => seen.push([v, c]) }, "linux");
    const s = FakeSocket.all[0];
    s.open();
    s.receive({ ...hello, family: "avr", boards: ["arduino-uno-r3", "arduino-nano"] });
    expect(seen).toEqual([["1.2.3", { family: "avr", boards: ["arduino-uno-r3", "arduino-nano"] }]]);
    const b = hooks();
    connectLab(b.h, "pico");
    const s2 = FakeSocket.all[1];
    s2.open();
    s2.receive({ type: "error", code: "wrong-family", message: "run ghcr.io/henrycooper86/vizio-lab-pico" });
    expect(b.log[0]).toMatch(/^error wrong-family /);
    expect(s2.closed).toBe(true);
    expect(log).toEqual([]);
  });

  it("reports unavailable at the deadline but keeps the socket for a late answer", () => {
    const { h, log } = hooks();
    connectLab(h);
    vi.advanceTimersByTime(LAB_DEADLINE_MS - 1);
    expect(log).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(log).toEqual(["unavailable"]);
    const s = FakeSocket.all[0];
    expect(s.closed).toBe(false);
    // The maker allowed local network access: the socket opens and greets.
    s.open();
    s.receive(hello);
    expect(log).toEqual(["unavailable", "connected 1.2.3"]);
  });

  it("closes a late socket that fails without saying unavailable twice", () => {
    const { h, log } = hooks();
    connectLab(h);
    vi.advanceTimersByTime(LAB_DEADLINE_MS);
    FakeSocket.all[0].onerror?.();
    expect(log).toEqual(["unavailable"]);
    expect(FakeSocket.all[0].closed).toBe(true);
  });

  it("passes on a refusal sent before hello (busy, protocol) as an error", () => {
    const { h, log } = hooks();
    connectLab(h);
    const s = FakeSocket.all[0];
    s.open();
    s.receive({ type: "error", code: "busy", message: "too many sessions" });
    s.onclose?.();
    expect(log).toEqual(["error busy too many sessions"]);
    expect(s.closed).toBe(true);
  });

  it("is unavailable at once when the socket fails or closes before hello", () => {
    const a = hooks();
    connectLab(a.h);
    FakeSocket.all[0].onerror?.();
    FakeSocket.all[0].onclose?.();
    expect(a.log).toEqual(["unavailable"]);
    const b = hooks();
    connectLab(b.h);
    FakeSocket.all[1].onclose?.();
    expect(b.log).toEqual(["unavailable"]);
  });

  it("is unavailable when the browser refuses to make the socket", async () => {
    vi.stubGlobal("WebSocket", function () {
      throw new Error("insecure");
    });
    const { h, log } = hooks();
    connectLab(h);
    await Promise.resolve();
    expect(log).toEqual(["unavailable"]);
  });

  it("says hello on open and connects when the companion answers with the same protocol", () => {
    const { h, log } = hooks();
    const lab = connectLab(h);
    const s = FakeSocket.all[0];
    s.open();
    expect(JSON.parse(s.sent[0])).toEqual({ type: "hello", protocol: LAB_PROTOCOL, app: "vizio" });
    s.receive(hello);
    expect(log).toEqual(["connected 1.2.3"]);
    vi.advanceTimersByTime(LAB_DEADLINE_MS * 2);
    expect(log).toEqual(["connected 1.2.3"]); // the deadline was met
    lab.send({ type: "restart" });
    expect(JSON.parse(s.sent[1])).toEqual({ type: "restart" });
  });

  it("refuses another protocol version with a protocol error and closes", () => {
    const { h, log } = hooks();
    connectLab(h);
    const s = FakeSocket.all[0];
    s.open();
    s.receive({ ...hello, protocol: LAB_PROTOCOL + 1 });
    expect(log).toHaveLength(1);
    expect(log[0]).toMatch(/^error protocol /);
    expect(s.closed).toBe(true);
  });

  it("hands everything received to the hooks as data", () => {
    const { h, log } = hooks();
    connectLab(h);
    const s = FakeSocket.all[0];
    s.open();
    s.receive(hello);
    s.receive({ type: "ready", user: "pi", host: "lidar", uarts: [], setupFile: null });
    s.receive({ type: "term.out", data: "<img src=x onerror=alert(1)>" });
    s.receive({ type: "visuals", entries: [["a", { kind: "led", on: true }]] });
    s.receive({ type: "updated", uarts: [], setupFile: null });
    s.receive({ type: "term.exit", code: 0 });
    s.receive({ type: "error", code: "busy", message: "full" });
    s.onmessage?.({ data: "not json" });
    s.onmessage?.({ data: new ArrayBuffer(2) });
    expect(log.slice(1)).toEqual(["ready pi@lidar", "term <img src=x onerror=alert(1)>", "visuals 1", "updated", "exit 0", "error busy full"]);
    s.onclose?.();
    expect(log.at(-1)).toBe("close");
  });

  it("sends the design with the terminal size, and nothing after close()", () => {
    const { h } = hooks();
    const lab = connectLab(h);
    const s = FakeSocket.all[0];
    s.open();
    s.receive(hello);
    lab.sendDesign({ id: "d" } as never, [], "b1", "en", 100, 30);
    expect(JSON.parse(s.sent[1])).toMatchObject({ type: "design", boardId: "b1", lang: "en", cols: 100, rows: 30 });
    lab.close();
    lab.send({ type: "restart" });
    expect(s.sent).toHaveLength(2);
    expect(s.closed).toBe(true);
  });
});
