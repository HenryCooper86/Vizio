// The WS2812B LED strip. Each LED holds one colour; the count is the part's
// `leds` setting (1..60, default 8). The strip's one-wire bit stream (800 kHz
// timing, 24 bits an LED) cannot be expressed as a pin `Drive`, so, as the
// OLED takes `showText`, the shells hand the colours the code set to
// `setPixels` (the Arduino sketch's strip.show(), neopixel's write()). At
// power-on every LED is off. The device reads nothing back and drives
// nothing: DIN, DOUT and the supply pins carry no level here.

import { defaultSettings } from "../../parts/types";
import type { DeviceFactory, SceneKnob } from "../types";

const MAX_LEDS = 60;
const DEFAULT_LEDS = 8;

/** The part types this device serves: the strip, and the ring, which has a fixed 16 LEDs. */
export const PIXEL_TYPES: readonly string[] = ["ws2812b-strip", "neopixel-ring-16"];
const FIXED_LEDS: Readonly<Record<string, number>> = { "neopixel-ring-16": 16 };

/** The strip's LED count for a part's settings: a whole number, 1..60; a ring always has its 16. */
export function ledCount(settings: Record<string, unknown>, type?: string): number {
  if (type !== undefined && Object.hasOwn(FIXED_LEDS, type)) return FIXED_LEDS[type];
  const n = settings.leds;
  return typeof n === "number" && Number.isFinite(n) ? Math.min(MAX_LEDS, Math.max(1, Math.round(n))) : DEFAULT_LEDS;
}

/** One colour channel as a whole number 0..255; anything that is not a number is 0. */
const channel = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(255, Math.max(0, Math.round(v))) : 0);

export const ws2812b: DeviceFactory = (ctx) => {
  const count = ledCount({ ...defaultSettings(ctx.def), ...ctx.part.settings }, ctx.def.id);
  let colours: [number, number, number][] = Array.from({ length: count }, () => [0, 0, 0]);
  return {
    type: ctx.def.id,
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [];
    },
    setScene() {},
    write() {},
    read: () => null,
    setPixels(list) {
      const given = Array.isArray(list) ? list : [];
      colours = Array.from({ length: count }, (_, i) => {
        const c = given[i];
        return Array.isArray(c) ? [channel(c[0]), channel(c[1]), channel(c[2])] : [0, 0, 0];
      });
    },
    tick() {},
    visual: () => ({ kind: "pixels", colours: colours.map((c) => [...c] as [number, number, number]) }),
  };
};
