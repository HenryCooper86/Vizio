import { describe, expect, it } from "vitest";
import { canvasToScreen, fitMargin, fitTo, MAX_ZOOM, MIN_ZOOM, panBy, screenToCanvas, zoomAt, zoomTo, type Viewport } from "./viewport";

const close = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  expect(a.x).toBeCloseTo(b.x, 6);
  expect(a.y).toBeCloseTo(b.y, 6);
};

describe("screenToCanvas", () => {
  it("undoes the pan and zoom", () => {
    const v: Viewport = { x: 40, y: -20, zoom: 2 };
    expect(screenToCanvas(v, { x: 140, y: 80 })).toEqual({ x: 50, y: 50 });
    close(canvasToScreen(v, screenToCanvas(v, { x: 13, y: 77 })), { x: 13, y: 77 });
  });
});

describe("zoomTo", () => {
  it("lands exactly on the level, keeping the point under the cursor fixed", () => {
    let v: Viewport = { x: 30, y: -20, zoom: 1 };
    for (let i = 0; i < 7; i++) v = zoomAt(v, { x: 5, y: 9 }, 1.25); // a zoom that 1 / zoom can't undo exactly
    const cursor = { x: 210, y: 145 };
    const before = screenToCanvas(v, cursor);
    const next = zoomTo(v, cursor, 1);
    expect(next.zoom).toBe(1);
    close(screenToCanvas(next, cursor), before);
    expect(zoomTo(v, cursor, 99).zoom).toBe(MAX_ZOOM);
  });
});

describe("zoomAt", () => {
  it("zoomAt keeps the point under the cursor fixed", () => {
    const v: Viewport = { x: 30, y: -20, zoom: 1.5 };
    const cursor = { x: 210, y: 145 };
    for (const factor of [2, 0.5, 1.1, 0.8]) {
      const before = screenToCanvas(v, cursor);
      const next = zoomAt(v, cursor, factor);
      expect(next.zoom).toBeCloseTo(v.zoom * factor, 6);
      close(screenToCanvas(next, cursor), before);
    }
  });

  it("zoom clamps", () => {
    const v: Viewport = { x: 0, y: 0, zoom: 1 };
    const cursor = { x: 100, y: 50 };
    const big = zoomAt(v, cursor, 1000);
    expect(big.zoom).toBe(MAX_ZOOM);
    expect(MAX_ZOOM).toBe(4);
    close(screenToCanvas(big, cursor), screenToCanvas(v, cursor));
    const small = zoomAt(v, cursor, 0.0001);
    expect(small.zoom).toBe(MIN_ZOOM);
    expect(MIN_ZOOM).toBe(0.25);
    close(screenToCanvas(small, cursor), screenToCanvas(v, cursor));
    // Already at the limit: nothing moves.
    expect(zoomAt(big, cursor, 2)).toEqual(big);
  });

  it("ignores factors that aren't positive finite numbers", () => {
    const v: Viewport = { x: 5, y: 6, zoom: 1 };
    for (const f of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(zoomAt(v, { x: 0, y: 0 }, f)).toEqual(v);
    }
  });
});

describe("panBy", () => {
  it("moves by screen pixels", () => {
    expect(panBy({ x: 1, y: 2, zoom: 3 }, 10, -5)).toEqual({ x: 11, y: -3, zoom: 3 });
  });
});

describe("fitTo", () => {
  it("fitTo centers", () => {
    const bounds = { x: 100, y: 50, w: 2000, h: 1000 };
    const size = { w: 800, h: 600 };
    const v = fitTo(bounds, size, 40);
    expect(v.zoom).toBeCloseTo(720 / 2000, 6); // the width is the tighter fit
    close(canvasToScreen(v, { x: 1100, y: 550 }), { x: 400, y: 300 });
    const topLeft = canvasToScreen(v, { x: 100, y: 50 });
    expect(topLeft.x).toBeCloseTo(40, 6);
    expect(topLeft.y).toBeGreaterThanOrEqual(40);
  });

  it("does not blow small designs up past 100%", () => {
    const v = fitTo({ x: 0, y: 0, w: 100, h: 50 }, { w: 800, h: 600 });
    expect(v.zoom).toBe(1);
    close(canvasToScreen(v, { x: 50, y: 25 }), { x: 400, y: 300 });
  });

  it("clamps to the minimum zoom for huge designs", () => {
    const v = fitTo({ x: 0, y: 0, w: 100000, h: 100 }, { w: 800, h: 600 });
    expect(v.zoom).toBe(MIN_ZOOM);
    close(canvasToScreen(v, { x: 50000, y: 50 }), { x: 400, y: 300 });
  });

  it("falls back to 100% at the origin when there's no room to measure", () => {
    expect(fitTo({ x: 10, y: 10, w: 100, h: 100 }, { w: 0, h: 0 })).toEqual({ x: 0, y: 0, zoom: 1 });
  });

  it("centers an empty area at 100%", () => {
    const v = fitTo({ x: 0, y: 0, w: 0, h: 0 }, { w: 800, h: 600 });
    expect(v.zoom).toBe(1);
    close(canvasToScreen(v, { x: 0, y: 0 }), { x: 400, y: 300 });
  });
});

describe("fitMargin", () => {
  it("leaves 40 px around the drawing in a wide window and 16 px on a phone, so a phone's fit is larger", () => {
    expect(fitMargin({ w: 1176, h: 560 })).toBe(40);
    expect(fitMargin({ w: 390, h: 500 })).toBe(16);
    // Only the width counts: a wide window with a tall bottom panel keeps its 40 px.
    expect(fitMargin({ w: 1176, h: 300 })).toBe(40);
    const car = { x: 0, y: 0, w: 1060, h: 420 };
    const phone = { w: 390, h: 500 };
    expect(fitTo(car, phone, fitMargin(phone)).zoom).toBeGreaterThan(fitTo(car, phone).zoom * 1.1);
  });
});
