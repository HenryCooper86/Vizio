import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import { noiseFor } from "../noise";
import type { DeviceContext, Level } from "../types";
import { bno085 } from "./bno085";
import { anglesOf, orientationReading, parseRotationPacket, quaternionOf, setFeaturePacket } from "./bno085Math";

const ctx = (fixed: Record<string, Level> = {}): DeviceContext => ({
  partId: "i",
  part: { id: "i", type: "bno085", name: "", x: 0, y: 0, settings: {} },
  def: getPart("bno085")!,
  random: noiseFor("d", "i"),
  fixedLevel: (pin) => fixed[pin] ?? null,
  neighbour: () => null,
});
const bus = (d: ReturnType<typeof bno085>, t = 0) => ({
  write: (bytes: number[]) => d.i2c!.write(bytes, t),
  read: (count: number, reg: number | undefined) => d.i2c!.read(count, reg, t),
});

describe("BNO085", () => {
  it("answers at 0x4A; DI to a supply moves it to 0x4B", () => {
    expect(bno085(ctx()).i2c!.address).toBe(0x4a);
    expect(bno085(ctx({ di: 1 })).i2c!.address).toBe(0x4b);
  });

  it("says nothing (a zero-length header) until a report is switched on", () => {
    const d = bno085(ctx());
    expect(d.i2c!.read(4, undefined, 0)).toEqual([0, 0, 0, 0]);
    expect(d.i2c!.read(20, undefined, 5).slice(0, 4)).toEqual([0, 0, 0, 0]);
  });

  it("a Set Feature for the rotation vector is answered with a Get Feature Response on channel 2, then reports on channel 3", () => {
    const d = bno085(ctx());
    d.i2c!.write(setFeaturePacket(), 0);
    const head = d.i2c!.read(4, undefined, 0);
    expect(head[2]).toBe(2); // channel
    const len = head[0] | (head[1] << 8);
    expect(len).toBe(21);
    const pkt = d.i2c!.read(len, undefined, 0);
    expect(pkt[4]).toBe(0xfc);
    expect(pkt[5]).toBe(0x05);
    // a 4-byte read does not take the packet; a full read does
    const h2 = d.i2c!.read(4, undefined, 1);
    const report = d.i2c!.read(h2[0] | (h2[1] << 8), undefined, 1);
    expect(report[2]).toBe(3);
    expect(report[4]).toBe(0xfb); // the base timestamp opens the batch
    expect(report[9]).toBe(0x05);
    expect(report.length).toBe(4 + 5 + 14);
  });

  it("the quaternion is Q14 and unit length; the angles come back from it", () => {
    for (const [yaw, pitch, roll] of [[0, 0, 0], [90, 0, 0], [-120, 30, 45], [170, -80, -170]]) {
      const q = quaternionOf(yaw, pitch, roll);
      expect(Math.hypot(q.i, q.j, q.k, q.real)).toBeCloseTo(1, 10);
      const a = anglesOf(q);
      expect(a.yaw).toBeCloseTo(yaw, 6);
      expect(a.pitch).toBeCloseTo(pitch, 6);
      expect(a.roll).toBeCloseTo(roll, 6);
    }
  });

  it("a host's read gives the knobs' angles to within Q14's resolution, and follows them", () => {
    const d = bno085(ctx());
    const first = orientationReading(bus(d))!;
    expect(Math.abs(first.yaw) + Math.abs(first.pitch) + Math.abs(first.roll)).toBeLessThan(0.01);
    d.setScene("yaw", 45);
    d.setScene("pitch", -20);
    d.setScene("roll", 10);
    const o = orientationReading(bus(d, 10))!;
    expect(o.yaw).toBeCloseTo(45, 1);
    expect(o.pitch).toBeCloseTo(-20, 1);
    expect(o.roll).toBeCloseTo(10, 1);
    expect(d.visual(0)).toEqual({ kind: "head", yaw: 45, pitch: -20, roll: 10 });
  });

  it("the knobs are clamped to their spans and ignore non-numbers", () => {
    const d = bno085(ctx());
    d.setScene("pitch", 500);
    d.setScene("yaw", Number.NaN);
    expect(d.visual(0)).toMatchObject({ yaw: 0, pitch: 90 });
    expect(d.scene.map((k) => k.id)).toEqual(["yaw", "pitch", "roll"]);
  });

  it("ignores another sensor's Set Feature and a packet on another channel", () => {
    const d = bno085(ctx());
    const other = setFeaturePacket(0x01);
    d.i2c!.write(other, 0);
    expect(d.i2c!.read(4, undefined, 0).slice(0, 2)).toEqual([0, 0]);
    d.i2c!.write([21, 0, 3, 0, ...setFeaturePacket().slice(4)], 0);
    expect(d.i2c!.read(4, undefined, 0).slice(0, 2)).toEqual([0, 0]);
  });

  it("parseRotationPacket refuses what is not a rotation vector report", () => {
    expect(parseRotationPacket([4, 0, 3, 0])).toBeNull();
    expect(parseRotationPacket([10, 0, 2, 0, 0xfc, 5, 0, 0, 0, 0])).toBeNull();
  });
});
