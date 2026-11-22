// The community parts registry: what a file must be, and that every file in
// community/parts/ is one.

import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOG } from "./catalog";
import { COMMUNITY_PARTS, COMMUNITY_MARK, communitySlug, parseCommunityPart, readCommunityParts } from "./community";
import { customPartDef } from "./custom";
import { resolvePins } from "./types";
import { sensor, i2c } from "./customTesting";

const file = (over: Record<string, unknown> = {}) => ({
  [COMMUNITY_MARK]: 1,
  part: sensor(),
  by: "a maker",
  sources: ["https://example.com/soil-probe-datasheet.pdf"],
  added: "2026-11-22",
  ...over,
});

describe("a community part file", () => {
  it("is a maker's own part with a credit, its sources and the day it was added", () => {
    const part = parseCommunityPart(file());
    expect(part).toEqual({ part: sensor(), by: "a maker", sources: ["https://example.com/soil-probe-datasheet.pdf"], added: "2026-11-22" });
    // It becomes an ordinary own part: every figure an estimate, no link of its own.
    const def = customPartDef(part!.part);
    const vcc = resolvePins(def, {}).find((p) => p.label === "VCC")!;
    expect(vcc.maxInVolts).toMatchObject({ value: 3.6, estimate: true });
  });

  it.each([
    ["no mark", { [COMMUNITY_MARK]: undefined }],
    ["another version", { [COMMUNITY_MARK]: 2 }],
    ["an extra key", { homepage: "https://example.com" }],
    ["no credit", { by: "" }],
    ["a credit with a line break", { by: "a\nmaker" }],
    ["a credit padded with spaces", { by: " a maker " }],
    ["no source", { sources: [] }],
    ["a source that is not https", { sources: ["http://example.com/datasheet.pdf"] }],
    ["a source that is not a link", { sources: ["the datasheet"] }],
    ["a script link as a source", { sources: ["javascript:alert(1)"] }],
    ["a date in another form", { added: "22 Nov 2026" }],
    ["a part that is not valid", { part: { ...sensor(), pins: [] } }],
    ["a part with an extra key", { part: { ...sensor(), url: "https://example.com" } }],
    ["a part whose id is not an own part's", { part: { ...sensor(), id: "arduino-uno-r3" } }],
  ])("is refused with %s", (_why, over) => {
    expect(parseCommunityPart(file(over))).toBeNull();
  });

  it("is refused when it is not an object at all, without throwing", () => {
    for (const raw of [null, undefined, 3, "part", [], [file()]]) expect(parseCommunityPart(raw)).toBeNull();
  });
});

describe("reading the registry", () => {
  it("keeps the valid files, each id once, sorted by name", () => {
    const parts = readCommunityParts({
      "b.json": file(),
      "a.json": file({ part: i2c() }),
      "c.json": file({ by: "someone else" }), // the same id again
      "d.json": { nonsense: true },
    });
    expect(parts.map((p) => p.part.name)).toEqual(["Light meter", "Soil probe"]);
    expect(parts[1].by).toBe("a maker");
  });

  it("names a file by the part's name", () => {
    expect(communitySlug("BH1750 light sensor (GY-302)")).toBe("bh1750-light-sensor-gy-302");
    expect(communitySlug("  5 V relay  ")).toBe("5-v-relay");
  });
});

describe("every file in community/parts", () => {
  const dir = "community/parts";
  const names = readdirSync(dir).filter((name) => name.endsWith(".json"));

  it("is a valid community part, named by its part's name", () => {
    for (const name of names) {
      const part = parseCommunityPart(JSON.parse(readFileSync(`${dir}/${name}`, "utf8")));
      expect(part, `${name} is a valid community part`).not.toBeNull();
      expect(name, `${name} is named by its part`).toBe(`${communitySlug(part!.part.name)}.json`);
    }
  });

  it("is in the built list, with an id and a name no other part has, the catalog's included", () => {
    expect(COMMUNITY_PARTS).toHaveLength(names.length);
    const ids = COMMUNITY_PARTS.map((p) => p.part.id);
    expect(new Set(ids).size).toBe(ids.length);
    const taken = new Set(CATALOG.map((p) => p.name.toLowerCase()));
    for (const { part } of COMMUNITY_PARTS) {
      expect(taken.has(part.name.toLowerCase()), `${part.name} is not the name of another part`).toBe(false);
      taken.add(part.name.toLowerCase());
    }
  });

  it("has nothing but part files and the README", () => {
    expect(readdirSync(dir).filter((name) => !name.endsWith(".json"))).toEqual(["README.md"]);
  });
});
