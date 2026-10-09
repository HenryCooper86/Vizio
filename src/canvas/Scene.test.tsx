import { it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Scene, wrapText } from "./Scene";
import { VehicleArt } from "../assets/VehicleArt";
import { ComponentArt } from "../assets/ComponentArt";
import { VEHICLES, ASSETS } from "../assets/catalog";
import {
  createProject,
  createStarterProject,
  makeNote,
} from "../model/projects";
it("renders untrusted note content as plain SVG text", () => {
  const p = createProject();
  p.items = [
    { ...makeNote({ x: 0, y: 0 }), text: "<script>alert(1)</script>" },
  ];
  const markup = renderToStaticMarkup(
    <svg>
      <Scene project={p} idPrefix="test" />
    </svg>,
  );
  expect(markup).not.toContain("<script>");
  expect(markup).toContain("&lt;script&gt;");
  expect(markup).not.toContain("foreignObject");
});
it("wraps long words and preserves line breaks", () => {
  expect(wrapText("a".repeat(100), 25)).toHaveLength(4);
  expect(wrapText("One\n\nTwo", 25)).toEqual(["One", "", "Two"]);
});
it.each(VEHICLES)("renders both standalone views of $name", ({ id }) => {
  for (const view of ["top", "side"] as const) {
    const s = renderToStaticMarkup(
      <svg>
        <VehicleArt asset={id} view={view} color="#CCD7E1" />
      </svg>,
    );
    expect(s).toMatch(/<path|<rect|<circle|<ellipse/);
    expect(s).not.toMatch(/<image|href=/);
  }
});
it.each(ASSETS)("renders standalone $name art", ({ id }) => {
  const s = renderToStaticMarkup(
    <svg>
      <ComponentArt asset={id} color="#246BCE" />
    </svg>,
  );
  expect(s).toMatch(/<path|<rect|<circle/);
  expect(s).not.toMatch(/<image|href=/);
});
it("uses unique SVG IDs and excludes editor chrome", () => {
  const s = renderToStaticMarkup(
    <svg>
      <Scene project={createStarterProject()} idPrefix="test" />
    </svg>,
  );
  const ids = [...s.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  expect(new Set(ids).size).toBe(ids.length);
  expect(s).not.toContain("data-selection");
});
