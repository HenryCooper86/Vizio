// LDROBOT LD19 LiDAR: one-way UART on Tx at 230400 baud ("Tx sends 3.3 V UART
// data (230400 baud)", the part's description; "LD19 starts sending
// measurement data as soon as the rotation is stabilized, without sending any
// commands", datasheet 3.1, quoted in the def). With PWM grounded "the
// internal speed regulation is available by default, at the speed of 10Hz"
// (the def); a PWM on the pin isn't modelled, it always turns at 10 Hz:
// 3600°/s.
//
// The scene is a synthetic room, 3 m × 4 m with the scanner at its centre:
// angle 0 faces forward to a wall 2000 mm away, angles run clockwise, and the
// side walls are 1500 mm away. Records are parsed points, one per degree
// (the real unit sends 12 per packet), with ±5 mm of distance noise and an
// intensity of 200 ± 10. Made up, not measured.

import type { DeviceFactory, SceneKnob, UartRecord } from "../types";

export const LD19_BAUD = 230400;
const DEG_PER_S = 3600; // 10 Hz
const HALF_WIDTH_MM = 1500; // side walls, x
const HALF_DEPTH_MM = 2000; // front and back walls, y
const DIST_NOISE_MM = 5;
const INTENSITY = 200;
const INTENSITY_NOISE = 10;

/** The distance in mm from the room's centre to its wall along `angle` (degrees, clockwise from forward). */
export function wallDistanceMm(angle: number): number {
  const a = (angle * Math.PI) / 180;
  const x = Math.abs(Math.sin(a));
  const y = Math.abs(Math.cos(a));
  const toSide = x > 1e-9 ? HALF_WIDTH_MM / x : Infinity;
  const toFront = y > 1e-9 ? HALF_DEPTH_MM / y : Infinity;
  return Math.min(toSide, toFront);
}

export const ld19: DeviceFactory = (ctx) => {
  let sweep = 0; // the diagram's sweep angle
  let cursor = 0; // the next record's angle
  const noise = (span: number) => (ctx.random() * 2 - 1) * span;
  return {
    type: "ld19-lidar",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [];
    },
    setScene() {},
    write() {},
    read: () => null,
    uart: {
      baud: LD19_BAUD,
      txPin: "tx",
      records(count) {
        const out: UartRecord[] = [];
        for (let i = 0; i < Math.min(count, 4096); i++) {
          const angle = cursor;
          cursor = (cursor + 1) % 360;
          const distanceMm = Math.max(0, Math.round(wallDistanceMm(angle) + noise(DIST_NOISE_MM)));
          const intensity = Math.min(255, Math.max(0, Math.round(INTENSITY + noise(INTENSITY_NOISE))));
          out.push({ angle, distanceMm, intensity });
        }
        return out;
      },
    },
    tick(dtMs) {
      sweep = (((sweep + (DEG_PER_S * dtMs) / 1000) % 360) + 360) % 360;
    },
    visual: () => ({ kind: "lidar", sweeping: true, angle: sweep }),
  };
};
