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
it.each(VEHICLES)(
  "renders both standalone views of $name in every style",
  ({ id }) => {
    for (const style of ["realistic", "cad", "stylized"] as const) {
      for (const view of ["top", "side"] as const) {
        const markup = renderToStaticMarkup(
          <svg>
            <VehicleArt asset={id} view={view} color="#CCD7E1" style={style} />
          </svg>,
        );
        const doc = new DOMParser().parseFromString(markup, "image/svg+xml");
        expect(doc.querySelector("parsererror")).toBeNull();
        if (style === "realistic" && (id === "car" || id === "suv")) {
          const art = doc.querySelector(
            `[data-rendered-asset="${id}-${view}"]`,
          );
          expect(
            art?.querySelector(":scope > image")?.getAttribute("href"),
          ).toContain(`/${id}-${view}.png`);
          expect(
            art?.querySelector("mask image")?.getAttribute("href"),
          ).toContain(`/${id}-${view}-mask.png`);
          expect(art?.querySelector("image[filter][mask]")).not.toBeNull();
        } else {
          expect(
            doc.querySelector("path, rect, circle, ellipse"),
          ).not.toBeNull();
          expect(doc.querySelector("image")).toBeNull();
        }
      }
    }
  },
);
it.each(ASSETS)("renders standalone $name art in every style", ({ id }) => {
  for (const style of ["realistic", "cad", "stylized"] as const) {
    const markup = renderToStaticMarkup(
      <svg>
        <ComponentArt asset={id} color="#246BCE" style={style} />
      </svg>,
    );
    const doc = new DOMParser().parseFromString(markup, "image/svg+xml");
    expect(doc.querySelector("parsererror")).toBeNull();
    if (
      style === "realistic" &&
      ["motorcyclehelmet", "bicyclehelmet", "rdkx5"].includes(id)
    ) {
      const art = doc.querySelector(`[data-rendered-asset="${id}"]`);
      expect(
        art?.querySelector(":scope > image")?.getAttribute("href"),
      ).toContain(`/${id}.png`);
      expect(art?.querySelector("mask image")?.getAttribute("href")).toContain(
        `/${id}-mask.png`,
      );
      expect(art?.querySelector("image[filter][mask]")).not.toBeNull();
    } else {
      expect(doc.querySelector("path, rect, circle")).not.toBeNull();
      expect(doc.querySelector("image")).toBeNull();
    }
  }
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
