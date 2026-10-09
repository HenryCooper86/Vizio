import { expect, it } from "vitest";
import { ASSETS, searchAssets, assetDefinition } from "./catalog";
import { makeComponent, createProject } from "../model/projects";
import { parseProject } from "../model/schema";

it("separates full-size sensors from compact and wearable hardware", () => {
  expect(
    searchAssets("camera", "all", "automotive").map((a) => a.id),
  ).toContain("camera");
  expect(searchAssets("camera", "all", "compact").map((a) => a.id)).toContain(
    "microcamera",
  );
  expect(
    searchAssets("camera", "all", "compact").map((a) => a.id),
  ).not.toContain("camera");
  expect(
    searchAssets("helmet", "all", "compact").length,
  ).toBeGreaterThanOrEqual(2);
  expect(assetDefinition("microcamera").width).toBeLessThan(
    assetDefinition("camera").width,
  );
  expect(assetDefinition("compactlidar").width).toBeLessThan(
    assetDefinition("lidar").width,
  );
});
it("finds the RDK X5 under either name ordering and keeps vendor identity", () => {
  expect(
    searchAssets("x5 rdk", "all", "drobotics").some((a) => a.id === "rdkx5"),
  ).toBe(true);
  expect(
    searchAssets("rdk x5", "all", "drobotics").some((a) => a.id === "rdkx5"),
  ).toBe(true);
  expect(assetDefinition("imx219").manufacturer).toBe("Waveshare");
  expect(assetDefinition("rdkx5").sourceUrl).toMatch(/^https:\/\//);
});
it("round-trips every catalog asset and rejects unknown hardware", () => {
  const p = createProject("Expanded catalog");
  p.items = ASSETS.map((a) => makeComponent(a.id, { x: 0, y: 0 }));
  expect(parseProject(JSON.parse(JSON.stringify(p))).items).toEqual(p.items);
  expect(() =>
    parseProject({
      ...p,
      items: [{ ...p.items[0], asset: "invented-hardware" }],
    }),
  ).toThrow();
  expect(new Set(ASSETS.map((a) => a.id)).size).toBe(ASSETS.length);
});

it("finds Horizon products by Chinese and English aliases while keeping collections distinct", () => {
  expect(
    searchAssets("地平线 征程6P", "compute", "horizon").map((a) => a.id),
  ).toEqual(["horizonjourney6p"]);
  expect(
    searchAssets("journey 6e sip", "all", "horizon").map((a) => a.id),
  ).toEqual(["horizonjourney6esip"]);
  expect(searchAssets("horizon", "all", "drobotics")).toEqual([]);
  const horizon = searchAssets("", "all", "horizon");
  expect(horizon).toHaveLength(11);
  expect(
    horizon.every(
      (asset) =>
        asset.manufacturer === "Horizon Robotics" &&
        asset.sourceUrl?.startsWith("https://www.horizon.auto/") &&
        asset.description.includes("illustrative"),
    ),
  ).toBe(true);
  expect(
    horizon.some(
      (asset) => asset.family === "radar" || asset.family === "lidar",
    ),
  ).toBe(false);
});
