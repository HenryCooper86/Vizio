// DHT22 (AM2302) temperature and humidity sensor on one data wire. The ranges
// are the part's description: "-40 to 80 °C and 0 to 100 % humidity, read no
// more than once every 2 seconds over one data wire".
//
// The wire's protocol is microsecond timing (the board pulls the line low for
// about a millisecond, the sensor answers with 40 timed bits), which pin
// `Drive`s cannot express. So, as the OLED takes `showText` and the strip
// `setPixels`, the shells call `dhtFrame(t)` to take a reading, and get the
// five bytes the sensor would send (dht22Math.ts). The data pin itself idles
// high (the 10 kΩ pull-up the part's description asks for).
//
// "No more than once every 2 seconds": a reading asked for sooner than
// 2 seconds (the device's clock, `t`) after the last one gets the previous
// bytes, as the real sensor sends its last values. The first reading is
// always taken. No noise: the catalog gives no accuracy figure, so a reading
// is the knob's value rounded to a tenth.

import type { DeviceFactory, SceneKnob } from "../types";
import { DHT_MIN_INTERVAL_MS, dhtFrame } from "./dht22Math";

export const DHT22_RANGE = {
  temperature: { min: -40, max: 80, step: 0.5, start: 22 },
  humidity: { min: 0, max: 100, step: 1, start: 45 },
} as const;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export const dht22: DeviceFactory = (ctx) => {
  let temperature: number = DHT22_RANGE.temperature.start;
  let humidity: number = DHT22_RANGE.humidity.start;
  let last: { at: number; frame: number[] } | null = null;
  return {
    type: "dht22",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      const r = DHT22_RANGE;
      return [
        { id: "temperature", kind: "range", min: r.temperature.min, max: r.temperature.max, step: r.temperature.step, value: temperature, unit: "degC" },
        { id: "humidity", kind: "range", min: r.humidity.min, max: r.humidity.max, step: r.humidity.step, value: humidity, unit: "%" },
      ];
    },
    setScene(id, value) {
      if (typeof value !== "number" || !Number.isFinite(value)) return;
      if (id === "temperature") temperature = clamp(value, DHT22_RANGE.temperature.min, DHT22_RANGE.temperature.max);
      else if (id === "humidity") humidity = clamp(value, DHT22_RANGE.humidity.min, DHT22_RANGE.humidity.max);
    },
    write() {},
    read: (pin) => (pin === "data" ? 1 : null),
    dhtFrame(t) {
      if (last && t - last.at < DHT_MIN_INTERVAL_MS) return last.frame.slice();
      last = { at: t, frame: dhtFrame(temperature, humidity) };
      return last.frame.slice();
    },
    tick() {},
    visual: () => ({ kind: "climate", celsius: temperature, humidity, hpa: null }),
  };
};
