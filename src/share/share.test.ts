import { afterEach, describe, expect, it, vi } from "vitest";
import {
  classifyFragment,
  decodeShare,
  encodeShare,
  LEGACY_LINK_MESSAGE,
  SHARE_PREFIX,
} from "./share";
import { obstacleCar } from "../examples/obstacleCar";
import { addPart } from "../design/commands";
import { newDesign } from "../design/schema";
import { installTestPorts, removeTestPorts } from "../checks/testing";
import { bytesToBase64Url } from "./base64url";

const b64 = (s: string) => bytesToBase64Url(new TextEncoder().encode(s));
const BASE = "https://vizio.example/app";

afterEach(() => vi.unstubAllGlobals());

async function failure(p: string) {
  try {
    await decodeShare(p);
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error("expected decodeShare to reject");
}

describe("share links", () => {
  it("round-trips the example car", async () => {
    const car = obstacleCar();
    const link = await encodeShare(car, BASE);
    expect(link.startsWith(`${BASE}${SHARE_PREFIX}z.`)).toBe(true);
    const payload = link.slice(link.indexOf(SHARE_PREFIX) + 3);
    expect(await decodeShare(payload)).toEqual(car);
  });

  it("round-trips through the plain fallback", async () => {
    vi.stubGlobal("CompressionStream", undefined);
    const car = obstacleCar();
    const link = await encodeShare(car, BASE);
    expect(link.startsWith(`${BASE}${SHARE_PREFIX}p.`)).toBe(true);
    expect(await decodeShare(link.slice(link.indexOf("#d=") + 3))).toEqual(car);
  });

  it("a share link carries cables", async () => {
    installTestPorts();
    try {
      let d = addPart(newDesign("Cabled"), "test-supply", { x: 0, y: 0 }).design;
      const l = addPart(d, "test-load", { x: 9, y: 0 });
      d = { ...l.design, cables: [{ id: "k1", a: { part: d.parts[0].id, port: "usb" }, b: { part: l.partId!, port: "usb" } }] };
      const link = await encodeShare(d, BASE);
      expect(await decodeShare(link.slice(link.indexOf("#d=") + 3))).toEqual(d);
    } finally {
      removeTestPorts();
    }
  });

  it("a version-1 share payload still opens", async () => {
    const car = obstacleCar();
    const { schema: _s, cables: _c, ...rest } = structuredClone(car);
    const out = await decodeShare("p." + b64(JSON.stringify({ schema: 1, ...rest })));
    expect(out).toEqual(car);
  });

  it("keeps the example car link short", async () => {
    const link = await encodeShare(obstacleCar(), BASE);
    expect(link.length).toBeLessThan(8000);
  });

  it("classifies fragments", () => {
    expect(classifyFragment("#c=z.abc")).toEqual({ kind: "legacy" });
    expect(classifyFragment("#d=z.abc")).toEqual({ kind: "design", payload: "z.abc" });
    expect(classifyFragment("#d=")).toEqual({ kind: "none" });
    expect(classifyFragment("")).toEqual({ kind: "none" });
    expect(classifyFragment("#other")).toEqual({ kind: "none" });
    expect(LEGACY_LINK_MESSAGE).toMatch(/older version/);
  });

  it("decodeShare rejects damaged and hostile links", async () => {
    const car = obstacleCar();
    const badPart = structuredClone(car) as any;
    badPart.parts[0].type = "warp-drive";
    const schema3 = { ...structuredClone(car), schema: 3 };
    const cases: string[] = [
      "p.!!!not base64!!!",
      "z.@@@",
      "",
      "x.abcd",
      "p." + b64("{not json"),
      "p." + b64("garbage"),
      "z." + b64("not deflate data"),
      "p." + b64(JSON.stringify(badPart)),
      "p." + b64(JSON.stringify(schema3)),
    ];
    for (const c of cases) {
      const msg = await failure(c);
      expect(msg.startsWith("This link")).toBe(true);
      if (c.length > 8) expect(msg).not.toContain(c);
    }
    expect(await failure("p." + b64(JSON.stringify(badPart)))).toMatch(
      /^This link has a design Vizio can't read: /,
    );
  });

  it("rejects oversized payloads", async () => {
    expect(await failure("p." + "A".repeat(200_001))).toBe(
      "This link is too long to open.",
    );
  });

  it("rejects a zip bomb", async () => {
    const cs = new CompressionStream("deflate-raw");
    const w = cs.writable.getWriter();
    void w.write(new TextEncoder().encode("a".repeat(3_000_000)));
    void w.close();
    const chunks: Uint8Array[] = [];
    const r = cs.readable.getReader();
    for (;;) {
      const { done, value } = await r.read();
      if (done) break;
      chunks.push(value);
    }
    const bytes = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
    let at = 0;
    for (const c of chunks) (bytes.set(c, at), (at += c.length));
    expect(await failure("z." + bytesToBase64Url(bytes))).toBe(
      "This link is too long to open.",
    );
  });

  // A47: a decode error inside the read loop still cancels the stream.
  it("cancels the inflate stream when the text isn't UTF-8", async () => {
    const cs = new CompressionStream("deflate-raw");
    const w = cs.writable.getWriter();
    void w.write(new Uint8Array([0xff, 0xfe, 0xfd, ...new Uint8Array(1000)]));
    void w.close();
    const chunks: Uint8Array[] = [];
    const r = cs.readable.getReader();
    for (;;) {
      const { done, value } = await r.read();
      if (done) break;
      chunks.push(value);
    }
    const bytes = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
    let at = 0;
    for (const c of chunks) (bytes.set(c, at), (at += c.length));
    const cancel = vi.spyOn(ReadableStreamDefaultReader.prototype, "cancel");
    try {
      expect(await failure("z." + bytesToBase64Url(bytes))).toBe("This link is damaged.");
      expect(cancel).toHaveBeenCalled();
    } finally {
      cancel.mockRestore();
    }
  });

  it("explains when decompression is unavailable", async () => {
    const link = await encodeShare(obstacleCar(), BASE);
    vi.stubGlobal("DecompressionStream", undefined);
    expect(await failure(link.slice(link.indexOf("#d=") + 3))).toBe(
      "This link can't be opened in this browser.",
    );
  });
});
