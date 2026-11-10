// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { UartRecord } from "../../src/sim/types";
import { CRC_TABLE, LD19_PACKET, crc8, encodePacket, ld19Stream } from "./ld19Frames";
import { lidarExample } from "./fixtures";

const records = (from: number): UartRecord[] =>
  Array.from({ length: 12 }, (_, i) => ({ angle: from + i, distanceMm: 2000 + i, intensity: 200 }));

describe("LD19 CRC", () => {
  it("the table's head is the manual's printed one", () => {
    expect(CRC_TABLE.slice(0, 8)).toEqual([0x00, 0x4d, 0x9a, 0xd7, 0x79, 0x34, 0xe3, 0xae]);
    expect(CRC_TABLE).toHaveLength(256);
  });

  it("is CRC-8 poly 0x4D, init 0, unreflected: checked bit by bit", () => {
    const bitwise = (bytes: number[]) => {
      let c = 0;
      for (const b of bytes) {
        c ^= b;
        for (let k = 0; k < 8; k++) c = c & 0x80 ? ((c << 1) ^ 0x4d) & 0xff : (c << 1) & 0xff;
      }
      return c;
    };
    const data = [0x54, 0x2c, 0x10, 0x0e, 0x00, 0x00];
    expect(crc8(Uint8Array.from(data))).toBe(bitwise(data));
    expect(crc8(Uint8Array.from([0x01]))).toBe(0x4d);
    expect(crc8(Uint8Array.from([0x01, 0x00]))).toBe(CRC_TABLE[0x4d]);
  });
});

describe("encodePacket", () => {
  it("lays out 47 bytes: header, VerLen, speed, angles, points, timestamp, CRC", () => {
    const p = encodePacket(records(10), 31234);
    const v = new DataView(p.buffer);
    expect(p).toHaveLength(LD19_PACKET);
    expect([p[0], p[1]]).toEqual([0x54, 0x2c]);
    expect(v.getUint16(2, true)).toBe(3600);
    expect(v.getUint16(4, true)).toBe(1000); // 10.00°
    expect(v.getUint16(6, true)).toBe(2000);
    expect(p[8]).toBe(200);
    expect(v.getUint16(6 + 11 * 3, true)).toBe(2011);
    expect(v.getUint16(42, true)).toBe(2100); // 21.00°
    expect(v.getUint16(44, true)).toBe(1234); // wraps at 30000
    expect(p[46]).toBe(crc8(p, 46));
  });

  it("refuses anything but 12 points", () => {
    expect(() => encodePacket(records(0).slice(1), 0)).toThrow();
  });
});

describe("ld19Stream", () => {
  it("paces 300 packets a second from the model's records, angles increasing", () => {
    const { sim } = lidarExample();
    const dev = sim.uartInto("pin10")!;
    const stream = ld19Stream((n, t) => dev.uart!.records(n, t));
    expect(stream.due(0)).toHaveLength(0);
    const bytes = stream.due(100); // 30 packets
    expect(bytes.length).toBe(30 * LD19_PACKET);
    let prevEnd = -1;
    for (let i = 0; i < 30; i++) {
      const p = bytes.subarray(i * LD19_PACKET, (i + 1) * LD19_PACKET);
      const v = new DataView(p.buffer, p.byteOffset, p.byteLength);
      expect(p[0]).toBe(0x54);
      expect(p[46]).toBe(crc8(p, 46));
      const start = v.getUint16(4, true);
      const end = v.getUint16(42, true);
      expect(end - start).toBe(1100);
      expect(start).toBeGreaterThan(prevEnd);
      prevEnd = end;
    }
    // 30 × 12 = 360 points: one turn, the room's front wall at 0° about 2000 mm away.
    expect(Math.abs(new DataView(bytes.buffer).getUint16(6, true) - 2000)).toBeLessThanOrEqual(5);
    // Fractions carry over: 3.3 ms owes one packet, 16.7 ms five more.
    expect(stream.due(103.4).length).toBe(LD19_PACKET);
    expect(stream.due(120).length).toBe(5 * LD19_PACKET);
  });

  it("a stalled loop is owed at most the backlog cap", () => {
    const stream = ld19Stream(() => records(0));
    stream.due(0);
    expect(stream.due(10_000).length).toBe(60 * LD19_PACKET);
  });
});
