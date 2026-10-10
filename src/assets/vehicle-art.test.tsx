import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { VehicleArt } from "./VehicleArt";
import type { VehicleAsset } from "../model/types";
import { Scene } from "../canvas/Scene";
import { createProject, makeVehicle } from "../model/projects";

const assets: VehicleAsset[] = [
  "car",
  "suv",
  "van",
  "truck",
  "motorcycle",
  "bicycle",
  "escooter",
  "tricycle",
  "airplane",
  "drone",
];

describe("vehicle illustration exports", () => {
  it("keeps circular side-view detail round at catalog size while allowing intentional resizing", () => {
    for (const asset of assets) {
      const project = createProject();
      project.vehicle = makeVehicle(asset, "side");
      for (const resize of [1, 1.4]) {
        project.vehicle.width = makeVehicle(asset, "side").width * resize;
        const markup = renderToStaticMarkup(
          <svg>
            <Scene project={project} idPrefix="proportions" />
          </svg>,
        );
        const doc = new DOMParser().parseFromString(markup, "image/svg+xml");
        const viewport = doc.querySelector("[data-item-id] > svg")!;
        const [, , width, height] = viewport
          .getAttribute("viewBox")!
          .split(" ")
          .map(Number);
        const xScale = Number(viewport.getAttribute("width")) / width;
        const yScale = Number(viewport.getAttribute("height")) / height;
        expect(xScale / yScale).toBeCloseTo(resize, 8);
        expect(viewport.getAttribute("preserveAspectRatio")).toBe("none");
        for (const circle of viewport.querySelectorAll("circle")) {
          let circleX = xScale;
          let circleY = yScale;
          let node: Element | null = circle;
          while (node && node !== viewport) {
            for (const match of (node.getAttribute("transform") ?? "").matchAll(
              /scale\(([\d.]+) ([\d.]+)\)/g,
            )) {
              circleX *= Number(match[1]);
              circleY *= Number(match[2]);
            }
            node = node.parentElement;
          }
          expect(circleX / circleY).toBeCloseTo(resize, 8);
        }
      }
    }
  });
  it("keeps paint references local and unique in a multi-vehicle SVG export", () => {
    const markup = renderToStaticMarkup(
      <svg>
        {assets.flatMap((asset) =>
          ["top", "side"].map((view) => (
            <VehicleArt
              key={`${asset}-${view}`}
              asset={asset}
              view={view as "top" | "side"}
              color="#4586a5"
            />
          )),
        )}
      </svg>,
    );
    const doc = new DOMParser().parseFromString(markup, "image/svg+xml");
    const ids = [...doc.querySelectorAll("[id]")].map((node) => node.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
    for (const node of doc.querySelectorAll("[fill]")) {
      const ref = node.getAttribute("fill")?.match(/^url\(#(.+)\)$/)?.[1];
      if (ref) expect(doc.getElementById(ref)).not.toBeNull();
    }
    expect(doc.querySelector("parsererror")).toBeNull();
  });

  it("renders CAD without shaded fills and preserves the user's color in stylized artwork", () => {
    for (const asset of assets) {
      const cad = renderToStaticMarkup(
        <svg>
          <VehicleArt asset={asset} view="side" color="#ed274c" style="cad" />
        </svg>,
      );
      const stylized = renderToStaticMarkup(
        <svg>
          <VehicleArt
            asset={asset}
            view="side"
            color="#ed274c"
            style="stylized"
          />
        </svg>,
      );
      expect(cad).not.toContain("url(#");
      expect(stylized).toContain('fill="#ed274c"');
      expect(stylized).not.toEqual(cad);
    }
  });
});
