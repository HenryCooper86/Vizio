import type { PartDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// SparkFun's tutorial on light-emitting diodes.
const SPARKFUN = "https://learn.sparkfun.com/tutorials/light-emitting-diodes-leds/all";

// An ordinary indicator LED with its series resistor already in line, drawn
// as one part so the resistor can't be forgotten: "it's important to limit
// the amount of current flowing across the LED. For this, we employ
// resistors. … A good resistor value for most LEDs is 330 Ohms" (SparkFun).
// The LED itself takes "20mA or less, and it will shine its brightest at
// 20mA"; with 330 Ω a board pin gives it less than that at 5 V or 3.3 V.
// No voltage or current figure is put on the pins: the tutorial gives none
// for a typical LED's forward voltage, so none is claimed here.
export const led5mm: PartDef = {
  id: "led-5mm",
  name: "LED with resistor",
  category: "Helpers",
  description:
    "An ordinary 5 mm indicator LED with a 330 Ω resistor in series, as one part. The longer leg is + (the anode): wire it to a board pin you set high to light it. The shorter leg is − (the cathode) and goes to GND. Never wire an LED across a supply without its resistor.",
  keywords: ["led", "light", "indicator", "lamp", "diode", "resistor", "blink"],
  priceUsd: 0.2,
  priceCny: estimatedCny(0.2, "5mm LED 发光二极管"),
  buy: searchBuy("5mm LED 发光二极管"),
  sources: [SPARKFUN],
  pins: [
    // "The positive side of the LED is called the "anode" and is marked by
    // having a longer "lead," or leg." (SparkFun)
    {
      id: "anode",
      label: "+",
      kind: "input",
      group: "legs",
      side: "left",
      tolerant5V: true,
      needs: ["out"],
      required: true,
    },
    // "The other, negative side of the LED is called the "cathode."" (SparkFun)
    {
      id: "cathode",
      label: "−",
      kind: "ground",
      group: "legs",
      side: "left",
      required: true,
    },
  ],
};
