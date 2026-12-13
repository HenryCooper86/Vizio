import jsQR from "jsqr";
import { describe, expect, it } from "vitest";
import { obstacleCar } from "../examples/obstacleCar";
import { newDesign } from "../design/schema";
import { decodeShare, encodeShare } from "../share/share";
import { makeCredit, qrModules } from "./credit";
import { QR_MAX_VERSION, QR_MODULE, SITE_ADDRESS, fitText, qrPath, type Credit } from "./creditFooter";
import { LIGHT } from "../ui/palette";
import { diagramSvg } from "./diagramSvg";

/** Paints modules (with a 4-module quiet zone) into RGBA the way a screen shows them, then reads them with jsQR, an independent decoder. */
function decode(qr: boolean[][], scale = 4): string | null {
  const q = 4;
  const side = (qr.length + 2 * q) * scale;
  const px = new Uint8ClampedArray(side * side * 4).fill(255);
  qr.forEach((row, y) =>
    row.forEach((on, x) => {
      if (!on) return;
      for (let dy = 0; dy < scale; dy++)
        for (let dx = 0; dx < scale; dx++) {
          const i = (((y + q) * scale + dy) * side + (x + q) * scale + dx) * 4;
          px[i] = px[i + 1] = px[i + 2] = 0;
        }
    }),
  );
  return jsQR(px, side, side)?.data ?? null;
}

const BASE = `https://${SITE_ADDRESS}/app`;

describe("qrModules", () => {
  it("makes a code a reference decoder reads back exactly", async () => {
    for (const text of ["https://vizio.bionicloud.net/app#d=z.abc", "Vizio", "a".repeat(300)]) {
      const qr = await qrModules(text);
      expect(qr).not.toBeNull();
      expect(decode(qr!)).toBe(text);
    }
  });

  it("keeps the standard's fixed patterns: finders in three corners, none in the fourth", async () => {
    const qr = (await qrModules("Vizio"))!;
    const n = qr.length;
    expect(n).toBe(21); // version 1
    for (const [ox, oy] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
      for (let i = 0; i < 7; i++) {
        expect(qr[oy][ox + i] && qr[oy + 6][ox + i] && qr[oy + i][ox] && qr[oy + i][ox + 6]).toBe(true);
      }
      expect(qr[oy + 3][ox + 3]).toBe(true);
      expect(qr[oy + 1][ox + 1]).toBe(false);
    }
    expect(qr[n - 8][8]).toBe(true); // the always-dark module
  });

  it("fits a link up to the version cap and gives no code past it", async () => {
    // Version 30 at level L holds 1732 bytes; one more byte needs version 31.
    const fits = await qrModules("a".repeat(1732));
    expect(fits).not.toBeNull();
    expect(fits!.length).toBe(17 + 4 * QR_MAX_VERSION);
    expect(decode(fits!)).toBe("a".repeat(1732));
    expect(await qrModules("a".repeat(1733))).toBeNull();
  });
});

describe("makeCredit", () => {
  it("carries the design's name and a code that opens that same design", async () => {
    const d = obstacleCar("en");
    const c = await makeCredit(d, BASE);
    expect(c.name).toBe(d.name);
    expect(c.qr).not.toBeNull();
    const link = decode(c.qr!)!;
    expect(link).toBe(await encodeShare(d, BASE));
    const back = await decodeShare(link.slice(link.indexOf("#d=") + 3));
    expect(back.parts.length).toBe(d.parts.length);
    expect(back.wires.length).toBe(d.wires.length);
  });

  it("has no code when the link is too long, but still names the design", async () => {
    // Notes of noise don't compress, so a few parts make a link past the cap.
    const d = obstacleCar("en");
    let seed = 7;
    const noise = () => Array.from({ length: 60 }, () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff), (seed >> 8).toString(36))).join("");
    const big = { ...d, parts: d.parts.map((p) => ({ ...p, note: noise() })) };
    const link = await encodeShare(big, BASE);
    expect(link.length).toBeGreaterThan(1732);
    expect(await makeCredit(big, BASE)).toEqual({ name: d.name, qr: null });
  });
});

describe("the credit footer", () => {
  const d = obstacleCar("en");
  const noQr: Credit = { name: "Plain", qr: null };

  it("leaves the picture exactly as it was when no credit is asked for", () => {
    expect(diagramSvg(d, "en", undefined)).toBe(diagramSvg(d, "en"));
    expect(diagramSvg(d, "en")).not.toContain('data-layer="credit"');
  });

  it("adds a rule, the name, the site line and the code below the drawing", async () => {
    const credit = await makeCredit(d, BASE);
    const plain = diagramSvg(d, "en");
    const svg = diagramSvg(d, "en", credit);
    expect(svg).toContain('data-layer="credit"');
    expect(svg).toContain('data-layer="qr"');
    expect(svg).toContain(`Made with Vizio · ${SITE_ADDRESS}`);
    expect(svg).toContain(">Scan the code to open this design<");
    const vb = (s: string) => /viewBox="(-?\d+) (-?\d+) (\d+) (\d+)"/.exec(s)!.slice(1).map(Number);
    const [, , w0, h0] = vb(plain);
    const [, , w1, h1] = vb(svg);
    expect(h1).toBeGreaterThan(h0 + (credit.qr!.length + 8) * QR_MODULE);
    expect(w1).toBeGreaterThanOrEqual(w0);
    expect(svg).toContain('fill="#000000"');
  });

  it("has the name and the site line but no code when there is none", () => {
    const svg = diagramSvg(d, "en", noQr);
    expect(svg).toContain(">Plain<");
    expect(svg).toContain(`Made with Vizio · ${SITE_ADDRESS}`);
    expect(svg).not.toContain('data-layer="qr"');
    expect(svg).not.toContain("Scan the code");
  });

  it("shows a name as typed, never as markup", () => {
    const name = `<b onload=x> & "Car"`;
    const svg = diagramSvg(newDesign("x"), "en", { name, qr: null });
    expect(svg).not.toContain("<b ");
    expect(svg).toContain("&lt;b onload=x&gt; &amp; &quot;Car&quot;");
  });

  it("cuts a name too long for the line and keeps Chinese text in its own words", () => {
    const long = "A very long design name ".repeat(12);
    const svg = diagramSvg(newDesign("x"), "en", { name: long, qr: null });
    expect(svg).toContain("…");
    expect(fitText("短", 15, 100)).toBe("短");
    const zh = diagramSvg(newDesign("x"), "zh", { name: "小车", qr: null });
    expect(zh).toContain(`使用 Vizio 制作 · ${SITE_ADDRESS}`);
  });

  it("uses only light colours: black modules on white, the palette's ink for words", async () => {
    const svg = diagramSvg(d, "en", await makeCredit(d, BASE));
    const footer = svg.slice(svg.indexOf('<line x1'));
    const colours = new Set(footer.match(/#[0-9A-Fa-f]{6}/g));
    expect([...colours].sort()).toEqual([LIGHT.partBorder, LIGHT.sub, LIGHT.text, "#000000", "#FFFFFF"].sort());
  });

  it("turns a code into runs of modules", () => {
    expect(qrPath([[true, true, false], [false, false, true]])).toBe("M0 0h2v1h-2zM2 1h1v1h-1z");
  });
});
