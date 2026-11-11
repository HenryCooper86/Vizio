import type { Figure, PartDef, SettingValues } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Worldsemi's WS2812B data sheet, as hosted by Adafruit.
const WORLDSEMI = "https://cdn-shop.adafruit.com/datasheets/WS2812B.pdf";
// Adafruit's NeoPixel Überguide, the page on powering NeoPixels.
const ADAFRUIT = "https://learn.adafruit.com/adafruit-neopixel-uberguide/powering-neopixels";

// "Power supply voltage VDD +3.5~+5.3 V" (Worldsemi). "When in doubt, aim
// for 5 Volts. … Excessive voltage, however, will definitely kill your LEDs"
// (Adafruit).
const VDD_MIN: Figure = { value: 3.5, source: WORLDSEMI };
const VDD_MAX: Figure = { value: 5.3, source: WORLDSEMI };

// "Each individual NeoPixel draws up to 60 milliamps at maximum brightness
// white (red + green + blue)" (Adafruit): the worst case, per LED.
const PEAK_MA_PER_LED = 60;
// "we've been using 1/3 this (20 mA per pixel) as a gross rule of thumb with
// no ill effects" (Adafruit): the working figure, per LED.
const TYPICAL_MA_PER_LED = 20;

// DIN reads a high at "VIH … 0.7VDD" (Worldsemi; Adafruit: "The manufacturer
// recommends a minimum signal voltage of 70% of the NeoPixel voltage"). On
// 5 V that is 3.5 V, more than a 3.3 V board sends: "Use a logic level
// shifter to step up the signal from the microcontroller to the first pixel"
// (Adafruit).
const MIN_HIGH: Figure = { value: 0.7, source: WORLDSEMI };

const leds = (s: SettingValues): number => (typeof s.leds === "number" ? s.leds : 8);

export const ws2812bStrip: PartDef = {
  id: "ws2812b-strip",
  name: "WS2812B LED strip",
  category: "Helpers",
  description:
    "A strip (or stick or ring) of WS2812B addressable RGB LEDs, the kind sold as NeoPixels: three wires, +5V, GND and one data line into DIN. Each LED can take up to 60 mA at full white, so set how many LEDs the strip has. On 5 V its data input needs 3.5 V to read a high, so a 3.3 V board's signal goes through a level shifter. Put a 500–1000 µF capacitor across +5V and GND.",
  keywords: [
    "ws2812b",
    "ws2812",
    "neopixel",
    "led strip",
    "rgb",
    "addressable",
    "pixel",
    "light",
  ],
  priceUsd: 5,
  priceCny: estimatedCny(5, "WS2812B 灯带"),
  buy: searchBuy("WS2812B 灯带"),
  sources: [WORLDSEMI, ADAFRUIT],
  settings: [
    {
      id: "leds",
      label: "Number of LEDs",
      type: "number",
      default: 8,
      min: 1,
      max: 60,
      step: 1,
      unit: "LEDs",
      help: "How many LEDs the strip has. Each can draw up to 60 mA at full white, about 20 mA in ordinary use.",
    },
  ],
  pins: (s: SettingValues) => [
    {
      id: "5v",
      label: "+5V",
      kind: "power-in",
      group: "strip",
      side: "left",
      minInVolts: VDD_MIN,
      maxInVolts: VDD_MAX,
      drawMa: { value: PEAK_MA_PER_LED * leds(s), source: ADAFRUIT },
      typicalMa: { value: TYPICAL_MA_PER_LED * leds(s), source: ADAFRUIT },
      required: true,
    },
    // "Input voltage VI −0.5～VDD+0.5 V" (Worldsemi): a 5 V signal is right
    // for a strip on 5 V.
    {
      id: "din",
      label: "DIN",
      kind: "input",
      group: "strip",
      side: "left",
      logic: { followsPin: "5v" },
      tolerant5V: true,
      minHigh: { ofLevel: MIN_HIGH },
      needs: ["out"],
      required: true,
    },
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "strip",
      side: "left",
      required: true,
    },
    // DOUT passes the data on to the next strip's DIN ("Cascading port
    // transmission signal by single line", Worldsemi). Optional.
    {
      id: "dout",
      label: "DOUT",
      kind: "output",
      group: "strip",
      side: "right",
      logic: { followsPin: "5v" },
    },
  ],
};
