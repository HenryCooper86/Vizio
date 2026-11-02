import { describe, expect, it } from "vitest";
import { renamePart, renameDesign } from "../design/commands";
import { builder } from "../checks/testing";
import { pinTable } from "../tables/pinTable";
import { partsList } from "../tables/partsList";
import { WARNINGS_FOOTER } from "../ui/WarningsPanel";
import { newDesign } from "../design/schema";
import { KIND_LOOK } from "../ui/partLook";
import { diagramSvg } from "./diagramSvg";
import { summaryHtml } from "./summary";

function sample(name: string) {
  const b = builder();
  const uno = b.add("arduino-uno-r3");
  const sonar = b.add("hc-sr04");
  b.wire([uno, "d5"], [sonar, "trig"]);
  return renamePart(b.design, sonar, name);
}

describe("diagram svg", () => {
  it("escapes names", () => {
    const svg = diagramSvg(sample("<script>alert(1)</script>"));
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&lt;script&gt;");
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
  });

  it("has no selection classes", () => {
    const svg = diagramSvg(sample("Sonar"));
    expect(svg).not.toMatch(/data-selected|data-highlighted|data-warning|tabindex|role=|aria-/i);
  });

  it("draws each part's icon as plain shapes in its kind's colour", () => {
    const svg = diagramSvg(sample("Sonar"));
    expect(svg.match(/data-part-icon/g)).toHaveLength(2);
    expect(svg).toContain(`stroke="${KIND_LOOK.Sensors.color}"`);
    expect(svg).not.toMatch(/<svg[^>]*>[\s\S]*<svg/); // no nested svg elements
  });

  it("says Empty design for an empty design", () => {
    expect(diagramSvg(newDesign("x"))).toContain("Empty design");
  });
});

describe("summary", () => {
  it("contains every pin table row and the total", () => {
    const d = sample("Sonar");
    const html = summaryHtml(d);
    expect(html).toMatch(/^<!doctype html>/i);
    expect(html).toContain("<meta charset");
    for (const r of pinTable(d)) {
      expect(html).toContain(r.from.replace(/&/g, "&amp;"));
      expect(html).toContain(r.to.replace(/&/g, "&amp;"));
    }
    expect(html).toContain(partsList(d).totalUsd.toFixed(2));
    expect(html).toContain("Free pins");
    expect(html).toContain(WARNINGS_FOOTER.replace(/'/g, "&#39;"));
  });

  it("escapes names", () => {
    const html = summaryHtml(renameDesign(sample("<script>alert(1)</script>"), "<img src=x onerror=1>"));
    expect(html).not.toContain("<script>alert");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&lt;img");
  });
});
