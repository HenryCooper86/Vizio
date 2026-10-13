import { expect, it } from "vitest";
import { snapPanelRect } from "./panelSnapping";

const bounds = { width: 1200, height: 900 };
const target = { x: 400, y: 300, width: 280, height: 240 };
const panel = { x: 116, y: 304, width: 280, height: 240 };

it("snaps into a stack beside a tall panel using both neighboring edges", () => {
  const library = { x: 12, y: 12, width: 254, height: 700 };
  const properties = { x: 276, y: 12, width: 280, height: 160 };
  const moving = { x: 280, y: 188, width: 280, height: 160 };
  expect(snapPanelRect(moving, bounds, [library, properties]).rect).toEqual({
    x: 276,
    y: 182,
    width: 280,
    height: 160,
  });
});

it.each([
  ["left", { x: 116, y: 304 }, { x: 110, y: 300 }],
  ["right", { x: 684, y: 304 }, { x: 690, y: 300 }],
  ["above", { x: 404, y: 56 }, { x: 400, y: 50 }],
  ["below", { x: 404, y: 544 }, { x: 400, y: 550 }],
])(
  "snaps %s of a neighbor and aligns nearby parallel edges",
  (_, from, want) => {
    const result = snapPanelRect({ ...panel, ...from }, bounds, [target]);
    expect(result.rect).toEqual({ ...panel, ...want });
    expect(result.guides).toHaveLength(2);
  },
);

it("aligns bottom and right edges for panels of different sizes", () => {
  expect(
    snapPanelRect({ ...panel, y: 374, height: 160 }, bounds, [target]).rect,
  ).toEqual({ ...panel, x: 110, y: 380, height: 160 });
  expect(
    snapPanelRect({ ...panel, x: 434, y: 56, width: 240 }, bounds, [target])
      .rect,
  ).toEqual({ ...panel, x: 440, y: 50, width: 240 });
});

it("releases once the raw pointer position leaves the snap range", () => {
  const near = snapPanelRect(panel, bounds, [target]);
  expect(near.rect.x).toBe(110);
  const away = { ...panel, x: 80, y: 360 };
  expect(snapPanelRect(away, bounds, [target])).toEqual({
    rect: away,
    guides: [],
  });
});

it("does not attract distant panels sharing an edge coordinate", () => {
  const distant = { ...panel, y: 20, height: 160 };
  expect(snapPanelRect(distant, bounds, [target])).toEqual({
    rect: distant,
    guides: [],
  });
});

it("chooses the closest eligible neighbor without depending on target order", () => {
  const farther = { ...target, x: 420, y: 320 };
  for (const targets of [
    [farther, target],
    [target, farther],
  ]) {
    expect(snapPanelRect(panel, bounds, targets).rect).toEqual({
      ...panel,
      x: 110,
      y: 300,
    });
  }
});

it("does not snap beyond workspace bounds or invent guides for a clamped edge", () => {
  const edge = { ...panel, x: 12, y: 100 };
  expect(snapPanelRect(edge, bounds, [{ ...target, x: 295, y: 100 }])).toEqual({
    rect: edge,
    guides: [],
  });
});

it("uses a collapsed neighbor's visible header as its bottom edge", () => {
  expect(
    snapPanelRect({ ...panel, x: 404, y: 354 }, bounds, [
      { ...target, height: 48 },
    ]).rect,
  ).toEqual({ ...panel, x: 400, y: 358 });
});

it("snaps a collapsed panel by its header while preserving its expanded size", () => {
  expect(
    snapPanelRect({ ...panel, x: 404, y: 248 }, bounds, [target], true).rect,
  ).toEqual({ ...panel, x: 400, y: 242 });
});
