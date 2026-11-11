import type { Figure, PartDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Last Minute Engineers' guide to the HC-SR501 PIR sensor.
const LME = "https://lastminuteengineers.com/pir-sensor-arduino-tutorial/";

// "you can power it with any DC voltage between 4.5 and 12 volts" (LME; its
// table says "4.5 – 20V (typically 5V)", and the narrower range is kept).
// So a board's 3.3 V pin is too low for it: use 5 V.
const VCC_MIN: Figure = { value: 4.5, source: LME };
const VCC_MAX: Figure = { value: 12, source: LME };

// "Maximum Current Draw < 2mA" (LME).
const VCC_DRAW: Figure = { value: 2, source: LME };

// "When the sensor detects movement, this pin goes HIGH (3.3 volts). When
// there's no movement detected, the pin stays LOW (0 volts)." (LME) The
// output is 3.3 V whatever VCC is, so every board reads it safely.
const OUT_LOGIC: Figure = { value: 3.3, source: LME };

export const pirHcSr501: PartDef = {
  id: "pir-hc-sr501",
  name: "HC-SR501 PIR motion sensor",
  category: "Sensors",
  description:
    "The HC-SR501 passive infrared motion sensor under its white dome. Power VCC from 5 V (it needs at least 4.5 V); OUT goes high, at 3.3 V, while it sees a warm body move within about 7 m, and stays high for a time you set with one trimmer (1 s to 3 min). The other trimmer sets sensitivity. Give it 30 to 60 s to settle after power-on.",
  keywords: ["pir", "hc-sr501", "hcsr501", "motion", "infrared", "movement", "presence", "detector"],
  priceUsd: 2,
  priceCny: estimatedCny(2, "HC-SR501 人体红外感应模块"),
  buy: searchBuy("HC-SR501 人体红外感应模块"),
  sources: [LME],
  // "VCC is the power supply pin … Output is the 3.3V TTL logic output pin …
  // GND is the ground pin." (LME)
  pins: [
    {
      id: "vcc",
      label: "VCC",
      kind: "power-in",
      group: "header",
      side: "bottom",
      minInVolts: VCC_MIN,
      maxInVolts: VCC_MAX,
      drawMa: VCC_DRAW,
      typicalMa: VCC_DRAW,
      required: true,
    },
    {
      id: "out",
      label: "OUT",
      kind: "output",
      group: "header",
      side: "bottom",
      logic: OUT_LOGIC,
      required: true,
    },
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "header",
      side: "bottom",
      required: true,
    },
  ],
};
