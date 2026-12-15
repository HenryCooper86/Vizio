import type { Figure, PartDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Adafruit's NeoPixel Ring - 16 x 5050 RGB LED with Integrated Drivers
// (product 1463): the product's own supply and size.
const RING = "https://www.adafruit.com/product/1463";
// Worldsemi's WS2812B data sheet, as hosted by Adafruit: the LED's input level.
const WORLDSEMI = "https://cdn-shop.adafruit.com/datasheets/WS2812B.pdf";
// Adafruit's NeoPixel Überguide: the current an LED takes, and the rings.
const ADAFRUIT = "https://learn.adafruit.com/adafruit-neopixel-uberguide/powering-neopixels";
const RINGS = "https://learn.adafruit.com/adafruit-neopixel-uberguide/neopixel-rings";
// Adafruit's board files for the rings (rev C): the pads' silk, "Power 5V DC",
// "Ground", "Data IN" and "Data out", and the LEDs, WS2812B or SK6812.
const BOARD = "https://github.com/adafruit/Adafruit-NeoPixel-Ring";

// "Power: 5VDC … 4-7V DC also works" (the product page). Worldsemi's own range
// for the bare LED is 3.5 V to 5.3 V; the ring's maker states the ring's.
const VDD_MIN: Figure = { value: 4, source: RING };
const VDD_MAX: Figure = { value: 7, source: RING };

// "Each individual NeoPixel draws up to 60 milliamps at maximum brightness
// white" and "1/3 this (20 mA per pixel) as a gross rule of thumb"
// (Adafruit), times the ring's 16 LEDs. (The product page says "about 18 mA
// constant current drive" per LED, which is under the rule of thumb.)
const LEDS = 16;
const PEAK_MA = 60 * LEDS;
const TYPICAL_MA = 20 * LEDS;

// DIN reads a high at "VIH … 0.7VDD" (Worldsemi), as on the strip: on 5 V a
// 3.3 V board's signal goes through a level shifter.
const MIN_HIGH: Figure = { value: 0.7, source: WORLDSEMI };

export const neopixelRing16: PartDef = {
  id: "neopixel-ring-16",
  name: "NeoPixel ring (16 LEDs)",
  category: "Displays",
  description:
    "Adafruit's NeoPixel Ring: sixteen RGB LEDs (WS2812B or SK6812, both read a high from 0.7 of their supply) round a 44.5 mm circle, the helmet or badge light ring. The same wiring as a strip: +5V, GND and one data line into DIN (the board prints Power 5V DC, Ground, Data IN and Data Out, with two pads each for power and ground); DOUT passes the data on to a second ring. Each LED can take up to 60 mA at full white, so a ring can draw 960 mA. On 5 V its data input needs 3.5 V to read a high, so a 3.3 V board's signal goes through a level shifter.",
  keywords: ["neopixel", "ring", "ws2812", "ws2812b", "16 led", "led ring", "rgb", "addressable", "helmet", "light ring", "pixel"],
  priceUsd: 9.95,
  priceCny: estimatedCny(9.95, "NeoPixel 圆环 16位 WS2812"),
  buy: searchBuy("NeoPixel 圆环 16位 WS2812"),
  sources: [RING, WORLDSEMI, ADAFRUIT, RINGS, BOARD],
  pins: [
    {
      id: "5v",
      label: "+5V",
      kind: "power-in",
      group: "ring",
      side: "left",
      minInVolts: VDD_MIN,
      maxInVolts: VDD_MAX,
      drawMa: { value: PEAK_MA, source: ADAFRUIT },
      typicalMa: { value: TYPICAL_MA, source: ADAFRUIT },
      required: true,
    },
    {
      id: "din",
      label: "DIN",
      kind: "input",
      group: "ring",
      side: "left",
      logic: { followsPin: "5v" },
      tolerant5V: true,
      minHigh: { ofLevel: MIN_HIGH },
      needs: ["out"],
      required: true,
    },
    { id: "gnd", label: "GND", kind: "ground", group: "ring", side: "left", required: true },
    // "Rings are chainable: connect the output of one ring to the input of the
    // next" (Adafruit). Optional.
    { id: "dout", label: "DOUT", kind: "output", group: "ring", side: "right", logic: { followsPin: "5v" } },
  ],
};
