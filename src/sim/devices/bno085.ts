// BNO085 (Adafruit's breakout) on I²C, speaking SHTP: see bno085Math.ts for
// the documents and for what is left out. A write is one SHTP packet: on the
// control channel (2), a Set Feature command (0xFD) for the rotation vector
// (0x05) or the game rotation vector (0x08) switches that report on, and the
// chip answers with a Get Feature Response (0xFC); anything else is ignored.
// A read returns the next packet queued, SHTP header first: the host reads the
// 4-byte header, learns the length, and reads again with that many bytes. A
// read shorter than the packet leaves it queued ("the host could read the
// first 4 bytes … and then repeat the read"); a read of its whole length takes
// it. With nothing to say the chip sends a header of length 0 (the BNO086's
// way: "the host should read the length field and ignore zero length packets").
// While a report is on, one fresh report is queued per moment of simulated
// time (a burst of reads in one moment sees one).
//
// The world: three knobs, the yaw, pitch and roll of the head the sensor
// rides on. Their spans are the simulation's own.
// The address: 0x4A, or 0x4B with the DI pin tied to a supply (the breakout's
// SA0).

import { busAddress } from "./busAddress";
import type { DeviceFactory, SceneKnob } from "../types";
import {
  BNO085_ADDRESS, BNO085_ADDRESS_HIGH, BNO085_SIM, REPORT, SHTP_CHANNEL,
  quaternionOf, rotationReportBody, shtpPacket,
} from "./bno085Math";

export { BNO085_ADDRESS, BNO085_ADDRESS_HIGH };

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const QUEUE_MAX = 8;

export const bno085: DeviceFactory = (ctx) => {
  const at = busAddress(ctx);
  let yaw = 0;
  let pitch = 0;
  let roll = 0;
  const enabled = new Set<number>();
  const queue: number[][] = [];
  const seq: Record<number, number> = {}; // the chip's own sequence number, one for each channel
  let reportSeq = 0;
  let queuedAt: number | null = null;
  const next = (channel: number) => {
    seq[channel] = ((seq[channel] ?? -1) + 1) & 0xff;
    return seq[channel];
  };

  const push = (channel: number, body: number[]) => {
    if (queue.length < QUEUE_MAX) queue.push(shtpPacket(channel, next(channel), body));
  };

  /** One report for each report that is on, from the knobs as they stand. */
  const sample = (t: number) => {
    if (!enabled.size || queuedAt === t || queue.length) return;
    queuedAt = t;
    const q = quaternionOf(yaw, pitch, roll);
    for (const id of enabled) {
      push(SHTP_CHANNEL.reports, rotationReportBody(id, reportSeq, q));
      reportSeq = (reportSeq + 1) & 0xff;
    }
  };

  const receive = (bytes: number[]) => {
    if (bytes.length < 5 || (bytes[2] & 0xff) !== SHTP_CHANNEL.control || bytes[4] !== REPORT.setFeature || bytes.length < 21) return;
    const id = bytes[5];
    if (id !== REPORT.rotationVector && id !== REPORT.gameRotationVector) return; // no other sensor is simulated
    const interval = (bytes[9] | (bytes[10] << 8) | (bytes[11] << 16) | (bytes[12] << 24)) >>> 0;
    if (interval === 0) enabled.delete(id);
    else enabled.add(id);
    queuedAt = null;
    // "A Get Feature Response is also issued … whenever the sensor's operating mode changes."
    push(SHTP_CHANNEL.control, [REPORT.getFeatureResponse, ...bytes.slice(5, 21)]);
  };

  return {
    type: "bno085",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      const s = BNO085_SIM;
      return [
        { id: "yaw", kind: "range", min: s.yaw.min, max: s.yaw.max, step: s.step, value: yaw, unit: "deg" },
        { id: "pitch", kind: "range", min: s.pitch.min, max: s.pitch.max, step: s.step, value: pitch, unit: "deg" },
        { id: "roll", kind: "range", min: s.roll.min, max: s.roll.max, step: s.step, value: roll, unit: "deg" },
      ];
    },
    setScene(id, value) {
      if (typeof value !== "number" || !Number.isFinite(value)) return;
      const s = BNO085_SIM;
      queuedAt = null;
      if (id === "yaw") yaw = clamp(value, s.yaw.min, s.yaw.max);
      else if (id === "pitch") pitch = clamp(value, s.pitch.min, s.pitch.max);
      else if (id === "roll") roll = clamp(value, s.roll.min, s.roll.max);
    },
    write: at.write,
    read: () => null,
    i2c: {
      get address() {
        return at.now();
      },
      write(bytes) {
        receive(bytes);
      },
      read(count, _register, t) {
        sample(t);
        const pkt = queue[0];
        if (!pkt) return Array.from({ length: Math.min(count, 4096) }, (_, i) => (i < 4 ? 0 : 0xff));
        const out = Array.from({ length: Math.min(count, 4096) }, (_, i) => pkt[i] ?? 0xff);
        if (count >= pkt.length) queue.shift();
        return out;
      },
    },
    tick() {},
    // The yaw, pitch and roll the head is at; the SimLayer badge shows them.
    visual: () => ({ kind: "head", yaw, pitch, roll }),
  };
};
