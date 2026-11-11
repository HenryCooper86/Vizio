// NEO-6M GPS module: a one-way serial sender. "TxD sends position sentences
// once a second at 9600 baud, as a 3.3 V signal" (the part's description), so
// the device has a `serial` whose only pin is the TxD it sends on (RxD takes
// commands that are not modelled, so the device has no receiving pin and
// ignores what the board sends). It is a `serial` device rather than a `uart`
// one because its output is text lines, which the shells already read as bytes
// (the HC-05's way), not parsed records as the LD19's.
//
// Once a second of the board's clock it sends a $GPGGA and a $GPRMC sentence
// (nmeaMath.ts), the first pair at 00:00:00: the time fields come from the
// simulated clock, never the real one, so a run is repeatable. The scene:
// "fix" (off: the sentences are sent with empty position fields, fix quality 0
// and status V, as a receiver indoors does), and latitude and longitude in
// degrees. Satellites, HDOP, altitude, speed, course and date are not
// modelled.

import type { DeviceFactory, SceneKnob } from "../types";
import { GPS_BAUD, GPS_PERIOD_MS, ggaSentence, rmcSentence } from "./nmeaMath";

export const GPS_START = { lat: 51.4779, lon: 0 } as const;
/** The most the output holds if nobody reads it: the oldest bytes go first. */
const OUT_MAX = 2048;
/** Seconds of sentences generated at most per call, so a long jump of the clock costs nothing. */
const CATCH_UP = 10;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export const gpsNeo6m: DeviceFactory = (ctx) => {
  let fix = true;
  let lat: number = GPS_START.lat;
  let lon: number = GPS_START.lon;
  let sent = -1; // the last second whose sentences were queued
  let out: number[] = [];

  /** Queue the sentences of every whole second up to `t`. */
  const catchUp = (t: number) => {
    const now = Math.floor(Math.max(0, t) / GPS_PERIOD_MS);
    if (now <= sent) return;
    for (let k = Math.max(sent + 1, now - CATCH_UP + 1); k <= now; k++) {
      const position = fix ? { lat, lon } : null;
      const text = `${ggaSentence(k, position)}\r\n${rmcSentence(k, position)}\r\n`;
      for (let i = 0; i < text.length; i++) out.push(text.charCodeAt(i));
    }
    sent = now;
    if (out.length > OUT_MAX) out = out.slice(out.length - OUT_MAX);
  };

  return {
    type: "gps-neo6m",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [
        { id: "fix", kind: "toggle", value: fix },
        { id: "latitude", kind: "range", min: -90, max: 90, step: 0.0001, value: lat, unit: "deg" },
        { id: "longitude", kind: "range", min: -180, max: 180, step: 0.0001, value: lon, unit: "deg" },
      ];
    },
    setScene(id, value) {
      if (id === "fix" && typeof value === "boolean") fix = value;
      else if (typeof value === "number" && Number.isFinite(value)) {
        if (id === "latitude") lat = clamp(value, -90, 90);
        else if (id === "longitude") lon = clamp(value, -180, 180);
      }
    },
    write() {},
    read: () => null,
    serial: {
      baud: GPS_BAUD,
      rxPin: null,
      txPin: "txd",
      receive() {},
      transmit(max, t) {
        catchUp(t);
        return out.splice(0, Math.max(0, max));
      },
    },
    tick() {},
    visual: () => ({ kind: "gps", fix, lat, lon }),
  };
};
