// Board lookups the two Python bindings share: which board pin a language
// number reaches, and which simulated devices are wired.

import type { SetupPin } from "../../export/pinSetupModel";
import type { SimBoard, SimDevice } from "../types";

/** The board pin a GP / BCM number reaches, or null when nothing is wired there. */
export function boardPinFor(board: SimBoard, n: number): string | null {
  return board.setup.pins.find((p) => p.number === String(n))?.boardPin ?? null;
}

/** Every wired part of `type` (simulated or not) with the board pins it reaches. */
export function wiredOfType(board: SimBoard, type: string): SimDevice[] {
  return board.devices.filter((d) => d.part.type === type && d.pins.length > 0);
}

export function setupPinOf(d: SimDevice, devicePin: string): SetupPin | undefined {
  return d.pins.find((p) => p.devicePin === devicePin)?.boardPin;
}

export const HCSR04 = "hc-sr04";
export const MPU6050 = "mpu6050-gy521";
export const OLED = "ssd1306-oled-i2c";
export const LD19 = "ld19-lidar";
export const MPU_ADDR = 0x68;

/** Big-endian signed 16-bit values from raw bytes. */
export function int16s(bytes: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const v = (bytes[i] << 8) | bytes[i + 1];
    out.push(v >= 0x8000 ? v - 0x10000 : v);
  }
  return out;
}

/** Python's round-half-to-even for a whole number. */
export function roundHalfEven(x: number): number {
  const f = Math.floor(x);
  const diff = x - f;
  if (diff < 0.5) return f;
  if (diff > 0.5) return f + 1;
  return f % 2 === 0 ? f : f + 1;
}

/**
 * Round to `d` decimals the way Python's round() does. `toFixed` rounds the
 * exact binary value correctly, except that an exact tie goes away from zero;
 * Python sends an exact tie to the even neighbour, so ties are found from the
 * exact decimal expansion and handled here.
 */
export function roundTo(x: number, d: number): number {
  if (!Number.isFinite(x) || d > 15) return x;
  if (d < 0) {
    const scale = 10 ** -d;
    return roundHalfEven(x / scale) * scale;
  }
  const exact = Math.abs(x).toFixed(Math.min(100, d + 60));
  const dot = exact.indexOf(".");
  const tail = exact.slice(dot + 1 + d);
  const nearest = Number(x.toFixed(d));
  if (!/^50*$/.test(tail)) return nearest;
  const kept = exact.slice(0, dot + 1 + d).replace(/\.$/, "");
  const lastDigit = Number(kept[kept.length - 1]);
  if (lastDigit % 2 !== 0) return nearest;
  return x < 0 ? -Number(kept) : Number(kept);
}
