// @vitest-environment node
import { describe, expect, it } from "vitest";
import { WIRING } from "../i18n/wiring";
import { strayEnglish } from "../i18n/testing";
import { CATALOG, getPart } from "../parts/catalog";
import { pairPath, pairSlug, wiringOf, wiringPairs } from "./pairs";
import { renderIndexPage, renderPairPage } from "./pages";
import { parseTested, readTested, TESTED, TESTED_FILES, testedFor, type TestedRecord } from "./tested";

const good = { vizioTestedGuide: 1, board: "arduino-uno-r3", part: "sg90", by: "Ada", date: "2026-12-01", vizio: "1.0.6", result: "worked", evidence: ["https://example.com/photo"] };
const withChanges = { ...good, result: "worked-with-changes", changes: "Used D10 instead of D9." };

describe("the tested records reader", () => {
  it("takes valid records", () => {
    expect(parseTested(good)).toMatchObject({ board: "arduino-uno-r3", part: "sg90", by: "Ada", result: "worked" });
    expect(parseTested(withChanges)?.changes).toBe("Used D10 instead of D9.");
  });

  it("refuses what is not valid, never throwing", () => {
    const bad: unknown[] = [
      null,
      "x",
      {},
      { ...good, vizioTestedGuide: 2 },
      { ...good, extra: 1 },
      { ...good, by: "" },
      { ...good, by: " Ada" },
      { ...good, by: "x".repeat(61) },
      { ...good, date: "2026-13-01" },
      { ...good, date: "1 Dec 2026" },
      { ...good, result: "great" },
      { ...good, evidence: [] },
      { ...good, evidence: ["http://example.com/a"] },
      { ...good, evidence: ["javascript:alert(1)"] },
      { ...good, evidence: ["not a link"] },
      { ...withChanges, changes: undefined },
      { ...good, changes: "but it worked as written" },
      { ...withChanges, changes: "x".repeat(601) },
      { ...good, board: "Arduino Uno" },
    ];
    for (const b of bad) expect(parseTested(b), JSON.stringify(b)).toBeNull();
  });

  it("reads the valid files among many, in path order", () => {
    const recs = readTested({ "b.json": withChanges, "a.json": good, "c.json": { nope: 1 } });
    expect(recs.map((r) => r.result)).toEqual(["worked", "worked-with-changes"]);
  });

  it("finds a guide's records, newest first", () => {
    const recs = readTested({ a: good, b: { ...good, date: "2026-12-05" }, c: { ...good, part: "mg996r" } });
    expect(testedFor(recs, "sg90", "arduino-uno-r3").map((r) => r.date)).toEqual(["2026-12-05", "2026-12-01"]);
  });
});

describe("the records in the repository", () => {
  it("are all valid and each names a guide that exists", () => {
    const slugs = new Set(wiringPairs().map((p) => p.slug));
    for (const [path, raw] of Object.entries(TESTED_FILES)) {
      const rec = parseTested(raw);
      expect(rec, path).not.toBeNull();
      expect(slugs.has(pairSlug(rec!.part, rec!.board)), path).toBe(true);
    }
    expect(TESTED).toHaveLength(Object.keys(TESTED_FILES).length);
  });
});

describe("the pages", () => {
  const result = wiringOf(getPart("sg90")!, getPart("arduino-uno-r3")!)!;
  const all = wiringPairs();
  const tested = (recs: TestedRecord[]) => ({ stylesheets: [], tested: recs });
  const rec = parseTested(withChanges)!;

  it("say not yet tested, and link the form, when there is no record", () => {
    const html = renderPairPage(result, "en", tested([]), all);
    expect(html).toContain('data-wiring-tested="no"');
    expect(html).toContain("Not yet tested on a real board");
    expect(html).not.toContain("Built and tested");
    const href = html.match(/href="([^"]+)" data-tested-report/)![1].replace(/&amp;/g, "&");
    const u = new URL(href);
    expect(u.searchParams.get("template")).toBe("tested-guide.yml");
    expect(u.searchParams.get("guide")).toBe("https://vizio.bionicloud.net" + pairPath(result.pair.slug, "en"));
  });

  it("show each record, no more than it says, with the evidence as plain links", () => {
    const html = renderPairPage(result, "en", tested([rec, { ...rec, by: "<b>Bob</b>", changes: undefined, result: "worked" }]), all);
    expect(html).toContain('data-wiring-tested="yes"');
    expect(html).toContain("Built and tested on a real board");
    expect(html).not.toContain("Not yet tested");
    expect(html).toContain("Ada, 2026-12-01, Vizio 1.0.6: worked, with changes.");
    expect(html).toContain("Used D10 instead of D9.");
    expect(html).toContain('href="https://example.com/photo"');
    expect(html).toContain("&lt;b&gt;Bob&lt;/b&gt;");
    expect(html).not.toContain("<b>Bob");
    expect(html.match(/<script/g)?.length).toBe(renderPairPage(result, "en", tested([]), all).match(/<script/g)?.length);
  });

  it("do not show another guide's record", () => {
    const html = renderPairPage(result, "en", tested([{ ...rec, part: "mg996r" }]), all);
    expect(html).toContain('data-wiring-tested="no"');
  });

  it("mark tested pairs on the index and count them", () => {
    const none = renderIndexPage(all, new Set(), "en", tested([]));
    expect(none).toContain("No page has been tested on a real board yet.");
    expect(none).not.toContain("(tested)");
    const one = renderIndexPage(all, new Set(), "en", tested([rec, { ...rec, by: "Bo" }]));
    expect(one).toContain(`1 of ${all.length} pages have been built and tested`);
    expect(one.match(/\(tested\)/g)).toHaveLength(1);
    expect(one).toMatch(/sg90-on-arduino-uno-r3\.html">Arduino Uno R3<\/a> \(tested\)|sg90-on-arduino-uno-r3\.html">Arduino Uno R3<\/a>\*? ?\(tested\)/);
  });

  it("are in Chinese too, with no English left over", () => {
    const html = renderPairPage(result, "zh", tested([rec]), all);
    expect(html).toContain(WIRING.zh.tested.yes);
    const no = renderPairPage(result, "zh", tested([]), all);
    expect(no).toContain(WIRING.zh.tested.no);
    for (const text of [WIRING.zh.tested.yes, WIRING.zh.tested.no, WIRING.zh.tested.noNote, WIRING.zh.tested.changes, WIRING.zh.tested.evidence, WIRING.zh.tested.none, WIRING.zh.tested.count(1, 2)]) expect(strayEnglish(text, ["Vizio"]), text).toEqual([]);
  });

  it("ship with no records yet", () => {
    expect(CATALOG.length).toBeGreaterThan(0);
    expect(TESTED).toEqual([]);
  });
});
