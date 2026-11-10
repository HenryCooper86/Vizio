// LD19 packets: what the LiDAR sends on its Tx, byte for byte, built from the
// device model's parsed records (src/sim/devices/ld19.ts). The layout is the
// LD19 development manual's (LDROBOT, "LD19 Development Manual" v2.x,
// "Communication protocol"): 47 bytes, little-endian fields:
//
//   0      header 0x54
//   1      VerLen 0x2C (packet type 1, 12 points)
//   2–3    speed, degrees per second
//   4–5    start angle, 0.01 degree
//   6–41   12 points: distance mm (2 bytes), intensity (1 byte)
//   42–43  end angle, 0.01 degree
//   44–45  timestamp, ms, wrapping at 30000
//   46     CRC-8 of bytes 0–45
//
// The manual prints the CRC as a 256-entry table; it is CRC-8 with the
// polynomial 0x4D, initial value 0, no reflection and no final xor, so the
// table is generated from the polynomial and a test holds its first entries
// to the printed ones. Pace: the model turns at 10 Hz and gives a point per
// degree, so 3600 points a second, 300 packets.

import type { UartRecord } from "../../src/sim/types";

export const LD19_PACKET = 47;
export const LD19_POINTS = 12;
export const LD19_HEADER = 0x54;
export const LD19_VERLEN = 0x2c;
/** 10 Hz × 360°. */
export const LD19_SPEED = 3600;
export const LD19_PACKETS_PER_S = 300;
const TIMESTAMP_WRAP = 30000;

export const CRC_TABLE: readonly number[] = (() => {
  const t: number[] = [];
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 0x80 ? ((c << 1) ^ 0x4d) & 0xff : (c << 1) & 0xff;
    t.push(c);
  }
  return t;
})();

export function crc8(bytes: Uint8Array, length = bytes.length): number {
  let crc = 0;
  for (let i = 0; i < length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff];
  return crc;
}

const angle100 = (deg: number) => ((Math.round(deg * 100) % 36000) + 36000) % 36000;

/** One packet from exactly 12 records; `timestampMs` is the board's clock. */
export function encodePacket(records: UartRecord[], timestampMs: number): Uint8Array {
  if (records.length !== LD19_POINTS) throw new Error(`an LD19 packet holds ${LD19_POINTS} points, not ${records.length}`);
  const p = new Uint8Array(LD19_PACKET);
  const v = new DataView(p.buffer);
  p[0] = LD19_HEADER;
  p[1] = LD19_VERLEN;
  v.setUint16(2, LD19_SPEED, true);
  v.setUint16(4, angle100(records[0].angle), true);
  records.forEach((r, i) => {
    v.setUint16(6 + i * 3, Math.max(0, Math.min(0xffff, Math.round(r.distanceMm))), true);
    p[8 + i * 3] = Math.max(0, Math.min(255, Math.round(r.intensity)));
  });
  v.setUint16(42, angle100(records[LD19_POINTS - 1].angle), true);
  v.setUint16(44, ((Math.floor(timestampMs) % TIMESTAMP_WRAP) + TIMESTAMP_WRAP) % TIMESTAMP_WRAP, true);
  p[46] = crc8(p, 46);
  return p;
}

/** What the paced stream reads from: a device's `uart.records`. */
export type RecordSource = (count: number, t: number) => UartRecord[];

/**
 * The packets due at the real pace. `due(t)` returns every packet owed since
 * the last call (none the first time), at most `maxBacklogMs` worth, so a
 * stalled event loop doesn't burst seconds of scan at once.
 */
export function ld19Stream(source: RecordSource, maxBacklogMs = 200) {
  let last: number | null = null;
  let owed = 0; // fractional packets carried between calls
  return {
    due(t: number): Uint8Array {
      if (last === null) {
        last = t;
        return new Uint8Array(0);
      }
      const dt = Math.min(Math.max(0, t - last), maxBacklogMs);
      last = t;
      owed += (dt * LD19_PACKETS_PER_S) / 1000;
      const n = Math.floor(owed);
      owed -= n;
      const out = new Uint8Array(n * LD19_PACKET);
      for (let i = 0; i < n; i++) {
        // Each packet's timestamp is when its first point was measured.
        const at = t - ((n - i) * 1000) / LD19_PACKETS_PER_S;
        out.set(encodePacket(source(LD19_POINTS, at), at), i * LD19_PACKET);
      }
      return out;
    },
  };
}
