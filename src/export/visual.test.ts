import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addCable, addPart, renameDesign, renamePart } from "../design/commands";
import { builder, installTestPorts, removeTestPorts } from "../checks/testing";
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

  // T9: defence in depth for a page written into a window of this origin:
  // nothing may load or run, only its own inline styles and data images.
  it("carries a content security policy that allows only inline styles and data images", () => {
    const html = summaryHtml(sample("Sonar"));
    const doc = new DOMParser().parseFromString(html, "text/html");
    const csp = doc.head.querySelector('meta[http-equiv="Content-Security-Policy"]');
    expect(csp?.getAttribute("content")).toBe("default-src 'none'; style-src 'unsafe-inline'; img-src data:");
    // Before anything that could load, and the page needs nothing else.
    expect(doc.head.firstElementChild?.getAttribute("charset")).toBe("utf-8");
    expect(doc.head.children[1]).toBe(csp);
    expect(doc.querySelector("script, link, iframe, object, embed, image, img:not([src^='data:'])")).toBeNull();
    expect(doc.querySelector("style")?.textContent?.length).toBeGreaterThan(0);
    expect(doc.querySelector(".diagram svg")).not.toBeNull();
  });

  it("says so when there are no problems and no parts", () => {
    const html = summaryHtml(newDesign("Empty"));
    expect(html).toContain("<p>No problems found.</p>");
    expect(html).toContain("No wires yet.");
    expect(html).toContain("No boards in this design.");
    const parts = html.split("<h2>Parts list</h2>")[1];
    expect(parts).not.toMatch(/<td>/);
    expect(parts).toContain("0.00");
  });

  it("escapes names", () => {
    const html = summaryHtml(renameDesign(sample("<script>alert(1)</script>"), "<img src=x onerror=1>"));
    expect(html).not.toContain("<script>alert");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&lt;img");
  });
});

describe("ports in the svg export", () => {
  beforeAll(installTestPorts);
  afterAll(removeTestPorts);

  it("draws a cabled port solid and a free port dashed, with no aria", () => {
    const a = addPart(newDesign("x"), "test-hub", { x: 0, y: 0 });
    const b = addPart(a.design, "test-hub", { x: 400, y: 0 });
    const d = addCable(b.design, { part: a.partId!, port: "a" }, { part: b.partId!, port: "a" }).design;
    const doc = new DOMParser().parseFromString(`<root xmlns:x="x">${diagramSvg(d)}</root>`, "text/html");
    const pill = (port: string) => doc.querySelector(`[data-port="${a.partId}:${port}"] rect`)!;
    expect(pill("a").getAttribute("stroke-dasharray")).toBeNull();
    expect(pill("b").getAttribute("stroke-dasharray")).toBe("3 2");
    expect(diagramSvg(d)).not.toContain("aria-");
  });
});

describe("cables in the exports", () => {
  beforeAll(installTestPorts);
  afterAll(removeTestPorts);

  it("the SVG export draws cables", () => {
    const a = addPart(newDesign("x"), "test-hub", { x: 0, y: 0 });
    const b = addPart(a.design, "test-hub", { x: 400, y: 0 });
    const none = diagramSvg(b.design);
    const d = addCable(b.design, { part: a.partId!, port: "a" }, { part: b.partId!, port: "a" }).design;
    expect(d.cables).toHaveLength(1);
    const svg = diagramSvg(d);
    expect(svg).toContain("data-cable=");
    expect(none).not.toContain("data-cable=");
    expect(svg).not.toContain("aria-");
    expect(svg).not.toContain("tabindex");
  });

  it("export draws cable labels above parts", () => {
    const a = addPart(newDesign("x"), "test-hub", { x: 0, y: 0 });
    const b = addPart(a.design, "test-hub", { x: 400, y: 0 });
    const d = addCable(b.design, { part: a.partId!, port: "a" }, { part: b.partId!, port: "a" }).design;
    const svg = diagramSvg(d);
    const lastPart = svg.lastIndexOf("data-part=");
    const layer = svg.indexOf('data-layer="cable-labels"');
    expect(layer).toBeGreaterThan(lastPart);
    expect(svg.indexOf("data-cable-label=")).toBeGreaterThan(layer);
    expect(svg).not.toContain("aria-");
  });

  it("the exported viewBox holds every cable label's backing", () => {
    // The supply sits below and right of the S100, so the cable sags below
    // both parts and its label lands outside their boxes.
    const s100 = addPart(newDesign("x"), "rdk-s100", { x: 0, y: 0 });
    const psu = addPart(s100.design, "dc-power-supply-12v", { x: 700, y: 592 });
    const d = addCable(psu.design, { part: s100.partId!, port: "jack" }, { part: psu.partId!, port: "dc" }).design;
    expect(d.cables).toHaveLength(1);
    const svg = diagramSvg(d);
    const [vx, vy, vw, vh] = svg.match(/viewBox="([^"]+)"/)![1].split(" ").map(Number);
    const label = svg.match(/data-cable-label="[^"]+"[^>]*><rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"/);
    expect(label).not.toBeNull();
    const [x, y, w, h] = label!.slice(1).map(Number);
    expect(x).toBeGreaterThanOrEqual(vx);
    expect(y).toBeGreaterThanOrEqual(vy);
    expect(x + w).toBeLessThanOrEqual(vx + vw);
    expect(y + h).toBeLessThanOrEqual(vy + vh);
  });

  it("the summary lists cables in the pin table, by name", () => {
    const a = addPart(newDesign("x"), "test-hub", { x: 0, y: 0 });
    const b = addPart(a.design, "test-hub", { x: 400, y: 0 });
    const d = addCable(b.design, { part: a.partId!, port: "a" }, { part: b.partId!, port: "a" }).design;
    // No fixture cable type joins two USB-C ports, so it is just "Cable".
    expect(summaryHtml(d)).toContain("<td>Cable</td>");
    const board = addPart(newDesign("y"), "test-board", { x: 0, y: 0 });
    const cam = addPart(board.design, "test-camera", { x: 400, y: 0 });
    const e = addCable(cam.design, { part: cam.partId!, port: "cam" }, { part: board.partId!, port: "cam1" }).design;
    expect(summaryHtml(e)).toContain("<td>Test csi-15 cable</td>");
  });
});
