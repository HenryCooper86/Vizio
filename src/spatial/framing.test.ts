import { expect, it } from "vitest";
import { fitSceneDistance } from "./framing";
it.each([0.025, 0.35, 4.3])(
  "frames a %sm object at a usable screen size",
  (extent) => {
    const distance = fitSceneDistance(
      { x: extent, y: extent, z: extent },
      40,
      1.4,
    );
    const visibleHeight = 2 * distance * Math.tan((20 * Math.PI) / 180);
    expect(extent / visibleHeight).toBeGreaterThan(0.5);
    expect(extent / visibleHeight).toBeLessThan(0.8);
  },
);
it("fits narrow screens without clipping horizontally", () => {
  const distance = fitSceneDistance({ x: 0.35, y: 0.29, z: 0.27 }, 40, 0.5);
  const visibleWidth = 2 * distance * Math.tan((20 * Math.PI) / 180) * 0.5;
  expect(visibleWidth).toBeGreaterThan(0.35);
});
