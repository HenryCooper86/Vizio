import { describe, expect, it } from "vitest";
import { CATALOG, getPart } from "../../parts/catalog";
import { noiseFor } from "../noise";
import { depth, pixel } from "../scene";
import fixtures from "../scene.fixtures.json";
import type { CameraFrame, DeviceContext } from "../types";
import { camera } from "./camera";
import { DEVICE_FACTORIES } from "./index";

const ctx = (type: string): DeviceContext => ({
  partId: "c",
  part: { id: "c", type, name: "", x: 0, y: 0, settings: {} },
  def: getPart(type)!,
  random: noiseFor("d", "c"),
  fixedLevel: () => null,
  neighbour: () => null,
});

const CAMERAS = CATALOG.filter((p) => p.camera);

describe("the camera parts", () => {
  it("are the nine with a camera spec, all on the one factory", () => {
    expect(CAMERAS.map((p) => p.id).sort()).toEqual(
      [
        "arducam-mini-2mp-plus",
        "pi-camera-module-3",
        "realsense-d457",
        "rdk-stereo-camera",
        "rdk-x5-camera-rs800w",
        "rdk-x3-camera-rs400w",
        "rdk-x3-camera-rs800w",
        "yahboom-imx219-camera",
        "rdk-s100-camera-board",
      ].sort(),
    );
    // The Arducam (R203) is an SPI camera with its own model; the rest share the one factory.
    for (const p of CAMERAS.filter((x) => x.id !== "arducam-mini-2mp-plus")) expect(DEVICE_FACTORIES[p.id], p.id).toBe(camera);
  });

  it("every camera figure has a source from the part's sources", () => {
    for (const p of CAMERAS)
      for (const f of [p.camera!.width, p.camera!.height, p.camera!.fps]) {
        expect(p.sources, p.id).toContain(f.source);
        expect(f.value, p.id).toBeGreaterThan(0);
      }
  });

  it("the RS400W's frame is the datasheet's 2560×1440 at 60 fps, not an estimate", () => {
    const c = getPart("rdk-x3-camera-rs400w")!.camera!;
    expect([c.width, c.height, c.fps].map((f) => [f.value, f.estimate ?? false])).toEqual([
      [2560, false],
      [1440, false],
      [60, false],
    ]);
  });

  it("frame size, rate and depth come from the def", () => {
    for (const p of CAMERAS) {
      const d = camera(ctx(p.id));
      const f = d.frame!(0);
      expect(f, p.id).toMatchObject({ width: p.camera!.width.value, height: p.camera!.height.value, counter: 0 });
      expect(f.distanceCm === null, p.id).toBe(!p.camera!.depth);
      // One second later the counter is the frame rate.
      expect(d.frame!(1000).counter, p.id).toBe(p.camera!.fps.value);
      expect(d.frame!(500).counter, p.id).toBe(Math.floor(p.camera!.fps.value / 2));
    }
  });
});

describe("camera knobs and visual", () => {
  it("a colour camera has a light knob only; a depth camera adds the object's distance", () => {
    expect(camera(ctx("pi-camera-module-3")).scene).toEqual([
      { id: "light", kind: "range", min: 0, max: 100, step: 1, value: 80, unit: "%" },
    ]);
    expect(camera(ctx("realsense-d457")).scene.map((k) => k.id)).toEqual(["light", "distance"]);
    expect(camera(ctx("rdk-stereo-camera")).scene.map((k) => k.id)).toEqual(["light", "distance"]);
  });

  it("light and distance reach the frame, clamped; a colour camera ignores distance", () => {
    const d = camera(ctx("realsense-d457"));
    d.setScene("light", 35);
    d.setScene("distance", 200);
    expect(d.frame!(0)).toMatchObject({ light: 35, distanceCm: 200 });
    d.setScene("light", 500);
    d.setScene("distance", 1);
    expect(d.frame!(0)).toMatchObject({ light: 100, distanceCm: 10 });
    d.setScene("distance", Number.NaN);
    expect(d.frame!(0).distanceCm).toBe(10);
    const c = camera(ctx("pi-camera-module-3"));
    c.setScene("distance", 50);
    expect(c.frame!(0).distanceCm).toBeNull();
  });

  it("its visual is the frame at that time", () => {
    const d = camera(ctx("pi-camera-module-3"));
    expect(d.visual(500)).toEqual({ kind: "camera", frame: d.frame!(500) });
  });

  it("is deterministic: the same time gives the same frame and pixels", () => {
    const a = camera(ctx("realsense-d457"));
    const b = camera(ctx("realsense-d457"));
    expect(a.frame!(123)).toEqual(b.frame!(123));
    const f = a.frame!(123);
    expect(pixel(f, 100, 100)).toEqual(pixel(b.frame!(123), 100, 100));
  });
});

describe("the scene", () => {
  const frame: CameraFrame = { width: 160, height: 120, light: 100, distanceCm: 42, counter: 0 };
  const mean = (f: CameraFrame) => {
    let sum = 0;
    for (let y = 0; y < f.height; y += 4)
      for (let x = 0; x < f.width; x += 4) sum += pixel(f, x, y).reduce((a, b) => a + b, 0);
    return sum;
  };

  it("light dims every pixel", () => {
    expect(mean({ ...frame, light: 50 })).toBeLessThan(mean(frame) * 0.6);
    expect(pixel({ ...frame, light: 0 }, 10, 10, false)).toEqual([0, 0, 0]);
  });

  it("the object shrinks as it moves away, and the sky is above the ground", () => {
    const red = (f: CameraFrame) => {
      let n = 0;
      for (let y = 0; y < f.height; y++)
        for (let x = 0; x < f.width; x++) {
          const [r, g, b] = pixel(f, x, y, false);
          if (r > 150 && g < 100 && b < 100) n++;
        }
      return n;
    };
    expect(red({ ...frame, distanceCm: 20 })).toBeGreaterThan(red(frame));
    expect(red(frame)).toBeGreaterThan(red({ ...frame, distanceCm: 200 }));
    expect(pixel(frame, 5, 5, false)[2]).toBeGreaterThan(pixel(frame, 5, 110, false)[2]); // blue sky over brown ground
  });

  it("the frame counter moves the marker along the bottom edge", () => {
    const white = (counter: number) => {
      const xs: number[] = [];
      for (let x = 0; x < frame.width; x++)
        if (pixel({ ...frame, counter }, x, frame.height - 1, false)[0] === 255) xs.push(x);
      return xs[0];
    };
    expect(white(0)).toBe(0);
    expect(white(50)).toBe(80);
    expect(white(150)).toBe(80); // the marker wraps every 100 frames
  });

  it("depth: the object at the knob distance in mm, the floor nearer at the bottom, 0 for a colour camera", () => {
    const f = { ...frame, distanceCm: 150 };
    const centre = depth(f, 80, Math.floor(f.height * 0.62));
    expect(Math.abs(centre - 1500)).toBeLessThanOrEqual(8); // ±0.5 % noise
    expect(depth(f, 0, 0)).toBeGreaterThan(3900);
    expect(depth(f, 0, f.height - 1)).toBeLessThan(600);
    expect(depth({ ...frame, distanceCm: null }, 80, 74)).toBe(0);
  });

  it("noise is ±4 levels and differs between pixels, but not between runs", () => {
    const noisy = pixel(frame, 3, 3);
    const clean = pixel(frame, 3, 3, false);
    for (let i = 0; i < 3; i++) expect(Math.abs(noisy[i] - clean[i])).toBeLessThanOrEqual(4);
    expect(pixel(frame, 3, 3)).toEqual(noisy);
    const seen = new Set<number>();
    for (let x = 0; x < 40; x++) seen.add(pixel(frame, x, 3)[0] - pixel(frame, x, 3, false)[0]);
    expect(seen.size).toBeGreaterThan(2);
  });

  it("matches the shared fixture the Python lab must also reproduce", () => {
    expect(fixtures.frames).toHaveLength(3);
    for (const { frame: f, samples } of fixtures.frames) {
      expect(samples).toHaveLength(5);
      for (const s of samples) {
        expect(pixel(f, s.x, s.y), `${f.width}x${f.height} (${s.x},${s.y})`).toEqual(s.rgb);
        expect(depth(f, s.x, s.y)).toBe(s.depth);
      }
    }
  });
});
