import type { Figure, PartDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Adafruit's "12V 5A switching power supply" (product 352): "It can supply
// 12V DC up to 5 Amps, running from 110V or 220V power"; Technical Details:
// "12V up to 5A output", "110V-220V input", "5.5mm/2.1mm plug with approx
// 40-inch-long cable". $24.95.
const ADAFRUIT = "https://www.adafruit.com/product/352";
// The plug is the one Waveshare's Bus Servo Adapter (A) takes: "Power supply
// interface: 5.5*2.1mm DC", "Input voltage: 9~12.6V (should match servo
// voltage)" (its wiki).
const ADAPTER = "https://www.waveshare.com/wiki/Bus_Servo_Adapter_(A)";

const VOLTS: Figure = { value: 12, source: ADAFRUIT };
const MAX_CURRENT: Figure = { value: 5000, source: ADAFRUIT };

// The lead ends in a 5.5 × 2.1 mm barrel plug. No catalog part models that
// jack as a socket (the Bus Servo Adapter's jack and its DC+/DC− screw
// terminal are one input, and the adapter's own to-finish note says to draw
// the supply and wire it there), so the plug's two contacts are this part's
// two pins: + is the plug's centre and − its sleeve, as the adapter's jack
// takes them.
export const powerSupply12v5a: PartDef = {
  id: "power-supply-12v-5a",
  name: "12 V 5 A Power Supply",
  category: "Power",
  description:
    "12 V DC plug-in supply, up to 5 A (60 W), with a 5.5 × 2.1 mm barrel plug on its lead, such as Adafruit's 12 V 5 A supply (product 352). Its plug fits the Bus Servo Adapter (A)'s DC jack; in Vizio, wire + and − to the adapter's DC+ and DC−, which are the same input.",
  keywords: [
    "power supply",
    "power adapter",
    "psu",
    "adapter",
    "wall adapter",
    "12v",
    "12 v",
    "5a",
    "60w",
    "dc",
    "barrel",
    "barrel jack",
    "5.5 2.1",
    "5521",
    "so-arm100",
    "so-100",
    "so-101",
  ],
  priceUsd: 25, // Adafruit, $24.95
  priceCny: estimatedCny(25, "12V 5A 电源适配器 DC 5.5*2.1"),
  buy: searchBuy("12V 5A 电源适配器 DC 5.5*2.1"),
  sources: [ADAFRUIT, ADAPTER],
  pins: [
    {
      id: "plus",
      label: "+",
      kind: "power-out",
      group: "plug",
      side: "right",
      volts: VOLTS,
      maxCurrentMa: MAX_CURRENT,
    },
    { id: "minus", label: "−", kind: "ground", group: "plug", side: "right" },
  ],
  alwaysPowered: true,
  mains: true,
};
