import { it, expect } from "vitest";
import {
  screenToWorld,
  zoomAt,
  itemBounds,
  contentBounds,
  connectionEndpoints,
  fitViewport,
} from "./geometry";
import { createProject, makeComponent } from "../model/projects";
it("keeps the pointed world position stable when zooming", () => {
  const v = { x: 80, y: -20, zoom: 1.5 },
    p = { x: 320, y: 240 };
  const a = screenToWorld(p, v),
    b = screenToWorld(p, zoomAt(v, p, 2));
  expect(b.x).toBeCloseTo(a.x);
  expect(b.y).toBeCloseTo(a.y);
});
it("rotates bounds around the center", () => {
  const item = {
    ...makeComponent("camera", { x: 0, y: 0 }),
    width: 100,
    height: 40,
    rotation: 90,
  };
  const b = itemBounds(item);
  expect(b.width).toBeCloseTo(40);
  expect(b.height).toBeCloseTo(100);
  expect(b.x).toBeCloseTo(30);
});
it("connects at item edges even with coincident centers", () => {
  const a = {
      ...makeComponent("camera", { x: 0, y: 0 }),
      width: 100,
      height: 40,
    },
    b = { ...a, id: "b", x: 200 };
  expect(connectionEndpoints(a, b)).toEqual({
    start: { x: 100, y: 20 },
    end: { x: 200, y: 20 },
  });
  const same = connectionEndpoints(a, { ...a, id: "c" });
  expect(Object.values(same.start).every(Number.isFinite)).toBe(true);
});
it("bounds cover sensor coverage and handle empty concepts", () => {
  const p = createProject();
  p.vehicle = null;
  expect(contentBounds(p)).toEqual({ x: 0, y: 0, width: 800, height: 600 });
  p.items = [
    {
      ...makeComponent("lidar", { x: 0, y: 0 }),
      coverage: { visible: true, radius: 300, angle: 360 },
    },
  ];
  const b = contentBounds(p);
  expect(b.x).toBeLessThan(-260);
  expect(b.width).toBeGreaterThan(600);
  expect(fitViewport(b, 800, 600).zoom).toBeGreaterThan(0);
});
