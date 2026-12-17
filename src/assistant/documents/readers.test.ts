// @vitest-environment node
// The readers' real parsers on small fixtures: pdf.js (without a worker, in
// node) through the same text routine the browser path uses, and the .docx
// worker's own module run with a stand-in `self`. Fixtures are synthetic,
// from Schematica (MIT).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { pdfOptions, pdfText } from "./readers";
import { LIMITS } from "./limits";

const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));
const cmaps = fileURLToPath(new URL("../../../node_modules/pdfjs-dist/cmaps/", import.meta.url));

async function open(name: string) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const bytes = fixture(name);
  const { data: _data, ...options } = pdfOptions(bytes.buffer as ArrayBuffer);
  return pdfjs.getDocument({ ...options, data: bytes, cMapUrl: cmaps, standardFontDataUrl: undefined, useWorkerFetch: false } as never).promise;
}

describe("pdf", () => {
  it("serves its CMaps from a versioned folder", async () => {
    const { pdfCMapUrl } = await import("./readers");
    expect(pdfCMapUrl()).toMatch(/\/assets\/pdfjs-cmaps-\d+\.\d+\.\d+\/$/);
  });

  it("reads selectable English text", async () => {
    const out = await pdfText((await open("requirements.pdf")) as never);
    expect(out.text).toContain("SCHEMATICA_PDF_SENSOR_42 needs 5V power page 1");
    expect(out.warnings).toEqual([]);
  });

  it("reads Chinese text that needs a predefined CMap", async () => {
    const out = await pdfText((await open("chinese.pdf")) as never);
    expect(out.text).toContain("电源");
  });

  it("says a PDF with no text is image-only", async () => {
    await expect(pdfText((await open("image-only.pdf")) as never)).rejects.toMatchObject({ code: "image-only-pdf" });
  });

  it("reads at most LIMITS.pdfPages pages and says so", async () => {
    const page = { getTextContent: async () => ({ items: [{ str: "word", hasEOL: true }] }), cleanup() {} };
    const pdf = { numPages: LIMITS.pdfPages + 5, getPage: async () => page };
    const out = await pdfText(pdf);
    expect(out.warnings).toEqual([{ code: "partial-pages" }]);
    expect(out.text.split("word").length - 1).toBe(LIMITS.pdfPages);
  });

  it("stops at the text limit with a code", async () => {
    const page = { getTextContent: async () => ({ items: [{ str: "x".repeat(60_000) }] }), cleanup() {} };
    const out = await pdfText({ numPages: 5, getPage: async () => page });
    expect(out.text.length).toBe(LIMITS.textChars);
    expect(out.warnings).toEqual([{ code: "partial-chars-pdf" }]);
  });

  it("calls a damaged file invalid", async () => {
    await expect(open("corrupt.pdf")).rejects.toMatchObject({ name: "InvalidPDFException" });
  });
});

describe("docx worker", () => {
  type Scope = { self: { postMessage(m: unknown): void; onmessage?: (e: unknown) => Promise<void> } };
  async function run(name: string, maxChars = LIMITS.textChars) {
    const replies: unknown[] = [];
    const scope = globalThis as unknown as Scope;
    // The worker module sets self.onmessage once, when first imported.
    if (!scope.self?.onmessage) {
      scope.self = { postMessage: (m) => replies.push(m) };
      await import("./docxWorker");
    } else scope.self.postMessage = (m) => replies.push(m);
    const bytes = fixture(name);
    const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    await scope.self.onmessage!({ data: { data, maxChars } });
    return replies[0] as Record<string, unknown>;
  }

  it("extracts English and Chinese text", async () => {
    const r = await run("requirements.docx");
    expect(r.text).toContain("SCHEMATICA_DOCX_CAMERA_73 电源 5V");
    expect(r.text).toContain("Connect camera to compute module.");
    expect(r.truncated).toBe(false);
  });

  it("cuts long text and says so", async () => {
    const r = await run("requirements.docx", 10);
    expect((r.text as string).length).toBe(10);
    expect(r.truncated).toBe(true);
  });

  it("reports a damaged file as a code", async () => {
    expect(await run("corrupt.docx")).toEqual({ error: "unreadable" });
  });
});
