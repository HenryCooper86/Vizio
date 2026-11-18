import { describe, expect, it } from "vitest";
import { binaryStl } from "./stl";

describe("binaryStl", () => {
  it("writes the header, the count, and each triangle's normal and corners", () => {
    const buf = binaryStl({ positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] }, "test");
    expect(buf.byteLength).toBe(84 + 50);
    const v = new DataView(buf);
    expect(new TextDecoder().decode(new Uint8Array(buf, 0, 4))).toBe("test");
    expect(v.getUint32(80, true)).toBe(1);
    // Counter-clockwise seen from +z: the normal is +z.
    expect([v.getFloat32(84, true), v.getFloat32(88, true), v.getFloat32(92, true)]).toEqual([0, 0, 1]);
    expect(v.getFloat32(84 + 12 + 12, true)).toBe(1); // the second corner's x
    expect(v.getUint16(84 + 48, true)).toBe(0);
  });
});
