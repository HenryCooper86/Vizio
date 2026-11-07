import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { renamePart } from "../design/commands";
import { builder, installTestPorts, removeTestPorts } from "../checks/testing";
import { designJson, importDesignJson } from "./json";
import { partsListCsv, pinTableCsv } from "./csv";
import { setTestCableTypes } from "../parts/ports";
import { obstacleCar } from "../examples/obstacleCar";
import { summaryHtml } from "./summary";
import { partsList } from "../tables/partsList";

function withSonarNamed(name: string) {
  const b = builder();
  const uno = b.add("arduino-uno-r3");
  const sonar = b.add("hc-sr04");
  b.wire([uno, "d5"], [sonar, "trig"]);
  return renamePart(b.design, sonar, name);
}

describe("csv", () => {
  it("neutralizes formulas", () => {
    const csv = pinTableCsv(withSonarNamed('=HYPERLINK("x")'));
    expect(csv).toContain(`"'=HYPERLINK(""x"") · Trig"`);
    for (const lead of ["+", "-", "@"]) {
      const out = pinTableCsv(withSonarNamed(`${lead}cmd`));
      expect(out).toContain(`"'${lead}cmd · Trig"`);
    }
  });

  it("quotes commas and quotes", () => {
    const csv = pinTableCsv(withSonarNamed('Eyes, "left"'));
    expect(csv).toContain('"Eyes, ""left"" · Trig"');
  });

  it("writes headers, CRLF and a total row", () => {
    const d = withSonarNamed("Sonar");
    // Every line break is CRLF: no bare LF in either file.
    expect(pinTableCsv(d)).not.toMatch(/[^\r]\n/);
    expect(partsListCsv(d)).not.toMatch(/[^\r]\n/);
    const pins = pinTableCsv(d).split("\r\n");
    expect(pins[0]).toBe("From,To,Type");
    expect(pins[1].endsWith(",signal")).toBe(true);
    const parts = partsListCsv(d).split("\r\n");
    expect(parts[0]).toBe("Part,Quantity,Unit price (USD approx.),Line total (USD approx.),Buy link");
    expect(parts[parts.length - 1]).toMatch(/^Total,,,\d+\.\d\d,$/);
  });
});

describe("json", () => {
  it("round-trips with a fresh id", () => {
    const d = withSonarNamed("Sonar");
    const back = importDesignJson(designJson(d));
    expect(back.id).not.toBe(d.id);
    expect(back.name).toBe(d.name);
    expect(back.parts).toEqual(d.parts);
  });

  it("accepts a file of exactly 5,000,000 characters", () => {
    const json = designJson(withSonarNamed("Sonar"));
    const padded = json + " ".repeat(5_000_000 - json.length);
    expect(padded).toHaveLength(5_000_000);
    expect(importDesignJson(padded).name).toBe("Untitled robot");
  });

  it("rejects bad json", () => {
    expect(() => importDesignJson("{nope")).toThrow("This file isn't a Vizio design.");
    expect(() => importDesignJson('{"schema":1}')).toThrow(/^This file isn't a Vizio design\. /);
    expect(() => importDesignJson(" ".repeat(5_000_001))).toThrow("This file isn't a Vizio design.");
  });
});

describe("csv with cables", () => {
  beforeAll(installTestPorts);
  afterAll(removeTestPorts);

  it("CSV includes cable rows", () => {
    const b = builder();
    const board = b.add("test-board");
    const cam = b.add("test-camera");
    b.cable([cam, "cam"], [board, "cam1"]);
    expect(pinTableCsv(b.design).split("\r\n")[1]).toBe("Test camera Camera ribbon,Test board CAM 1,Test csi-15 cable");
    expect(partsListCsv(b.design)).toContain("Test csi-15 cable,1,2.50,2.50");
  });

  // partsList reads CATALOG for parts, so the one name a test can set is a
  // cable type's (setTestCableTypes).
  it("neutralizes formulas in the parts list", () => {
    setTestCableTypes([{ id: "test-csi-15", name: "=cmd", ends: ["csi-15", "csi-15"], priceUsd: 2.5, inBoxWith: [], sources: ["https://example.com/test-fixture"] }]);
    try {
      const b = builder();
      const board = b.add("test-board");
      const cam = b.add("test-camera");
      b.cable([cam, "cam"], [board, "cam1"]);
      expect(partsListCsv(b.design)).toContain(`"'=cmd",1,2.50,2.50`);
    } finally {
      // Back to the test cable types, for any test after this one.
      installTestPorts();
    }
  });
});

describe("summary power section", () => {
  it("the summary has a Power section", () => {
    const html = summaryHtml(obstacleCar());
    const parts = html.indexOf("<h2>Parts list</h2>");
    const power = html.indexOf("<h2>Power</h2>");
    const warnings = html.indexOf("<h2>Warnings</h2>");
    expect(parts).toBeGreaterThan(-1);
    expect(power).toBeGreaterThan(parts);
    expect(warnings).toBeGreaterThan(power);
    const section = html.slice(power, warnings);
    expect(section).toContain("6×AA battery pack");
    expect(section).toContain("Runs about");
    expect(section).toContain("Peak (mA)");
  });

  it("power section escapes part names", () => {
    const d = obstacleCar();
    const motor = d.parts.find((p) => p.type === "tt-gear-motor")!;
    const html = summaryHtml(renamePart(d, motor.id, "<b>&</b>"));
    const section = html.slice(html.indexOf("<h2>Power</h2>"), html.indexOf("<h2>Warnings</h2>"));
    expect(section).toContain("&lt;b&gt;&amp;&lt;/b&gt;");
    expect(html).not.toContain("<b>&</b>");
  });
});

describe("summary power estimate marks", () => {
  it("the footnote shows only with a star in the figures", () => {
    const html = summaryHtml(obstacleCar());
    const section = html.slice(html.indexOf("<h2>Power</h2>"), html.indexOf("<h2>Warnings</h2>"));
    const starred = /\d\*<\/t[dh]>/.test(section);
    expect(section.includes("* estimate")).toBe(starred);
  });
});

describe("parts list in either currency", () => {
  const unoSonar = () => withSonarNamed("Sonar");

  it("csv: USD has a Buy link column and no Estimate column", () => {
    const [head, ...rest] = partsListCsv(unoSonar()).split("\r\n");
    expect(head).toBe("Part,Quantity,Unit price (USD approx.),Line total (USD approx.),Buy link");
    expect(rest.some((l) => /https:\/\/\S*jd\.com/.test(l))).toBe(true);
  });

  it("csv: ¥ has an Estimate column with plain-number prices", () => {
    const d = unoSonar();
    const [head, ...rest] = partsListCsv(d, "cny").split("\r\n");
    expect(head).toBe("Part,Quantity,Unit price (¥ RMB approx.),Line total (¥ RMB approx.),Estimate,Buy link");
    const { rows, total } = partsList(d, "cny");
    rows.forEach((r, i) => {
      expect(rest[i]).toContain(`,${r.qty},${r.unit},${r.line},${r.estimate ? "yes" : ""},`);
    });
    expect(rest[rows.length]).toContain(String(total));
    expect(partsListCsv(d, "cny")).not.toContain("¥,");
  });

  it("summary in ¥ shows ¥ amounts, links and the estimate note", () => {
    const d = obstacleCar();
    const html = summaryHtml(d, "cny");
    const { rows, total } = partsList(d, "cny");
    const section = html.slice(html.indexOf("<h2>Parts list</h2>"), html.indexOf("<h2>Power</h2>"));
    expect(section).toContain("¥");
    expect(section).not.toContain("$");
    expect(rows.some((r) => r.estimate)).toBe(true);
    expect(section).toMatch(/¥\d[\d,]*\*/);
    expect(section).toContain("* estimate");
    const star = section.match(/<tfoot>.*<\/tfoot>/)![0];
    expect(star).toMatch(/\*<\/th><\/tr>/);
    expect(star).toContain(new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY", maximumFractionDigits: 0 }).format(total));
    expect(section).toMatch(/<a href="https:\/\/[^"]+" target="_blank" rel="noopener noreferrer">/);
  });

  it("summary in USD has links but no estimate note", () => {
    const html = summaryHtml(obstacleCar());
    expect(html).toContain('rel="noopener noreferrer"');
    const section = html.slice(html.indexOf("<h2>Parts list</h2>"), html.indexOf("<h2>Power</h2>"));
    expect(section).not.toContain("* estimate");
    expect(section).toContain("$");
  });

  it("summary in ¥ escapes a renamed part and keeps the CSP tag", () => {
    const html = summaryHtml(withSonarNamed("<b>&</b>"), "cny");
    expect(html).not.toContain("<b>&</b>");
    expect(html).toContain(
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">`,
    );
  });
});

describe("rmb exports", () => {
  it("writes whole-number yuan cells and unchanged USD cells", () => {
    const d = obstacleCar();
    const cny = partsListCsv(d, "cny").split("\r\n");
    for (const line of cny.slice(1)) {
      const cells = line.split(",");
      expect(cells[2] === "" || /^\d+$/.test(cells[2])).toBe(true);
      expect(cells[3]).toMatch(/^\d+$/);
    }
    expect(partsListCsv(d, "usd").split("\r\n")[1]).toMatch(/,\d+\.\d\d,\d+\.\d\d,/);
  });

  it("summary links open in a new tab without an opener", () => {
    const html = summaryHtml(obstacleCar(), "cny");
    const anchors = html.match(/<a [^>]*>/g) ?? [];
    expect(anchors.length).toBeGreaterThan(0);
    for (const a of anchors) {
      expect(a).toContain('target="_blank"');
      expect(a).toContain('rel="noopener noreferrer"');
    }
  });

  it("summary stars an estimated line total and uses the shared footnote", () => {
    const d = obstacleCar();
    const { rows } = partsList(d, "cny");
    const r = rows.find((x) => x.estimate && x.line > 0)!;
    const html = summaryHtml(d, "cny");
    const row = html.split("<tr>").find((t) => t.includes('class="num"') && (t.includes(`>${r.name.replace(/&/g, "&amp;")}<`) || t.includes(`>${r.name}<`)))!;
    const cells = row.split("</td>");
    expect(cells[3]).toMatch(/\*$/);
  });
});


describe("Chinese CSVs open in Excel as UTF-8", () => {
  // Without a byte order mark, Excel on Windows reads a CSV in the local code
  // page and the Chinese comes out garbled.
  const BOM = "﻿";
  const d = () => withSonarNamed("Sonar");

  it("the parts list and pin table start with a BOM in Chinese", () => {
    for (const currency of ["usd", "cny"] as const) {
      const zh = partsListCsv(d(), currency, "zh");
      expect(zh.startsWith(BOM)).toBe(true);
      expect(zh.slice(1)).not.toContain(BOM);
    }
    const pins = pinTableCsv(d(), "zh");
    expect(pins.startsWith(BOM)).toBe(true);
    expect(pins.slice(1)).not.toContain(BOM);
  });

  it("English has no BOM and is the same with or without the lang argument", () => {
    for (const currency of ["usd", "cny"] as const) {
      const en = partsListCsv(d(), currency, "en");
      expect(en.startsWith(BOM)).toBe(false);
      expect(en).toBe(partsListCsv(d(), currency));
      expect(en.startsWith("Part,Quantity,")).toBe(true);
    }
    const pins = pinTableCsv(d(), "en");
    expect(pins.startsWith(BOM)).toBe(false);
    expect(pins).toBe(pinTableCsv(d()));
    expect(pins.startsWith("From,To,Type")).toBe(true);
  });
});

describe("layering (final review)", () => {
  // Every module `entry` loads at run time (type-only imports are erased),
  // following relative imports through the source tree.
  async function runtimeImports(entry: string): Promise<Set<string>> {
    const { readFileSync, existsSync } = await import("node:fs");
    const { dirname, resolve } = await import("node:path");
    const seen = new Set<string>();
    const walk = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      const src = readFileSync(file, "utf8");
      for (const m of src.matchAll(/^import\s+(?!type\s)[^;]*?from\s+"([^"]+)";/gms)) {
        const spec = m[1];
        if (!spec.startsWith(".")) {
          seen.add(spec);
          continue;
        }
        const base = resolve(dirname(file), spec);
        const hit = [".ts", ".tsx", "/index.ts"].map((x) => base + x).find((f) => existsSync(f));
        if (hit) walk(hit);
      }
    };
    walk(resolve(entry));
    return seen;
  }

  it("the interface messages are plain data: src/i18n/ui.ts loads no React", async () => {
    const mods = [...(await runtimeImports("src/i18n/ui.ts"))];
    expect(mods.filter((m) => m === "react" || m.endsWith(".tsx"))).toEqual([]);
  });

  it("the CSV exports load no React", async () => {
    const mods = [...(await runtimeImports("src/export/csv.ts"))];
    expect(mods.filter((m) => m.startsWith("react") || m.endsWith(".tsx"))).toEqual([]);
  });
});
