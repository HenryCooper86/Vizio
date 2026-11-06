// @vitest-environment node
// The README's parts list must match the catalog, so it can't go stale again.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CATALOG } from "./catalog";

const readme = readFileSync(
  fileURLToPath(new URL("../../README.md", import.meta.url)),
  "utf8",
);

/** The "- **Category:** a, b, c" lines under "## The parts it knows". */
function readmeParts(): Map<string, string[]> {
  const section = readme.split("## The parts it knows")[1]?.split("\n## ")[0];
  if (!section) throw new Error("README has no parts section");
  const parts = new Map<string, string[]>();
  for (const m of section.matchAll(/^- \*\*(.+?):\*\* (.+)$/gm))
    parts.set(
      m[1],
      m[2].split(", ").map((n) => n.trim()),
    );
  return parts;
}

describe("README parts list", () => {
  it("lists every catalog part under its category, and nothing else", () => {
    const fromCatalog = new Map<string, string[]>();
    for (const p of CATALOG)
      fromCatalog.set(p.category, [
        ...(fromCatalog.get(p.category) ?? []),
        p.name,
      ]);
    const listed = readmeParts();
    expect([...listed.keys()].sort()).toEqual([...fromCatalog.keys()].sort());
    for (const [category, names] of fromCatalog)
      expect([...(listed.get(category) ?? [])].sort(), category).toEqual(
        [...names].sort(),
      );
  });
});
