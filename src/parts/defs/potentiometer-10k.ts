import type { Figure, PartDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// SparkFun's tutorial on voltage dividers, its section on potentiometers.
const SPARKFUN = "https://learn.sparkfun.com/tutorials/voltage-dividers/all";

// Estimate. A 10 kΩ potentiometer across a 5 V supply passes
// 5 V / 10 kΩ = 0.5 mA end to end, whatever the knob's position.
const DRAW: Figure = { value: 0.5, source: SPARKFUN, estimate: true };

// "A potentiometer is a variable resistor which can be used to create an
// adjustable voltage divider. … Pins 1 and 3 are the resistor ends. Pin 2
// connects to the wiper. If the outside pins connect to a voltage source
// (one to ground, the other to Vin) the output (Vout at the middle pin will
// mimic a voltage divider. Turn the pot all the way in one direction, and
// the voltage may be zero; turned to the other side the output voltage
// approaches the input" (SparkFun). No voltage limit is given for a plain
// resistor, so none is claimed: wire pin 1 to the board's own logic supply,
// since the wiper can reach whatever pin 1 is at.
export const potentiometer10k: PartDef = {
  id: "potentiometer-10k",
  name: "Potentiometer (10 kΩ)",
  category: "Helpers",
  description:
    "A 10 kΩ rotary potentiometer used as a knob: pin 1 to the board's logic supply, pin 3 to GND, and pin 2, the wiper, to an analog pin. The wiper's voltage runs from 0 V up to the supply as the knob turns, so power it from the board's own 3.3 V or 5 V, never from anything higher.",
  keywords: ["potentiometer", "pot", "knob", "trimmer", "variable resistor", "10k", "dial", "analog"],
  priceUsd: 1,
  priceCny: estimatedCny(1, "10K 电位器"),
  buy: searchBuy("10K 电位器"),
  sources: [SPARKFUN],
  pins: [
    {
      id: "vcc",
      label: "1",
      kind: "power-in",
      group: "legs",
      side: "left",
      drawMa: DRAW,
      typicalMa: DRAW,
      required: true,
    },
    {
      id: "wiper",
      label: "2",
      kind: "output",
      group: "legs",
      side: "left",
      logic: { followsPin: "vcc" },
      analogOut: true,
        required: true,
    },
    {
      id: "gnd",
      label: "3",
      kind: "ground",
      group: "legs",
      side: "left",
      required: true,
    },
  ],
};
