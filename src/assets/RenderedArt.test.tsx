import { render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { RenderedArt } from "./RenderedArt";

const views = [
  "car-top",
  "car-side",
  "suv-top",
  "suv-side",
  "motorcyclehelmet",
  "bicyclehelmet",
  "rdkx5",
];

it.each(views)(
  "recolors %s through its paint mask while preserving the unfiltered base artwork",
  (assetKey) => {
    const view = render(
      <svg>
        <RenderedArt assetKey={assetKey} color="#ff0000" />
      </svg>,
    );
    const art = view.container.querySelector(
      `[data-rendered-asset="${assetKey}"]`,
    )!;
    const base = art.querySelector(":scope > image:not([filter])")!;
    const overlay = art.querySelector("image[filter][mask]")!;
    const mask = art.querySelector("mask")!;
    const filter = art.querySelector("filter")!;
    const baseMarkup = base.outerHTML;
    const maskMarkup = mask.outerHTML;
    const originalMatrix = filter
      .querySelector("feColorMatrix")!
      .getAttribute("values")!
      .split(/\s+/)
      .map(Number);
    expect(base.getAttribute("href")).toContain(`/${assetKey}.png`);
    expect(base.hasAttribute("mask")).toBe(false);
    expect(overlay.getAttribute("href")).toBe(base.getAttribute("href"));
    expect(mask.querySelector("image")!.getAttribute("href")).toContain(
      `/${assetKey}-mask.png`,
    );
    expect(overlay.getAttribute("mask")).toBe(`url(#${mask.id})`);
    expect(overlay.getAttribute("filter")).toBe(`url(#${filter.id})`);
    expect(originalMatrix).toEqual([
      0.3, 0.59, 0.11, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0,
    ]);
    view.rerender(
      <svg>
        <RenderedArt assetKey={assetKey} color="#0000ff" />
      </svg>,
    );
    expect(base.outerHTML).toBe(baseMarkup);
    expect(mask.outerHTML).toBe(maskMarkup);
    const recoloredMatrix = filter
      .querySelector("feColorMatrix")!
      .getAttribute("values")!
      .split(/\s+/)
      .map(Number);
    expect(recoloredMatrix).toEqual([
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.3, 0.59, 0.11, 0, 0, 0, 0, 0, 1, 0,
    ]);
  },
);

it("gives repeated rendered assets unique, locally resolvable paint masks and filters", () => {
  const markup = renderToStaticMarkup(
    <svg>
      {[...views, ...views].map((assetKey, index) => (
        <RenderedArt key={index} assetKey={assetKey} color="#ed274c" />
      ))}
    </svg>,
  );
  const doc = new DOMParser().parseFromString(markup, "image/svg+xml");
  expect(doc.querySelector("parsererror")).toBeNull();
  const ids = [...doc.querySelectorAll("[id]")].map((node) => node.id);
  expect(new Set(ids).size).toBe(ids.length);
  const overlays = [...doc.querySelectorAll("image[filter][mask]")];
  expect(overlays).toHaveLength(views.length * 2);
  for (const overlay of overlays) {
    for (const attribute of ["mask", "filter"]) {
      const ref = overlay
        .getAttribute(attribute)!
        .match(/^url\(#([^\)]+)\)$/)?.[1];
      expect(ref).toBeTruthy();
      const target = doc.getElementById(ref!);
      expect(target?.tagName).toBe(attribute);
      expect(target?.parentElement?.parentElement).toBe(overlay.parentElement);
    }
  }
});
