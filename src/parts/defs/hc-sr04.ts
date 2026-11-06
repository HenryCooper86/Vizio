import type { Figure, PartDef } from "../types";
import { SEARCH_SHOP, estimatedCny, searchUrl } from "../shops";

// Elecfreaks' HC-SR04 datasheet, as hosted by SparkFun.
const DATASHEET =
  "https://cdn.sparkfun.com/datasheets/Sensors/Proximity/HCSR04.pdf";

// Estimate. The datasheet gives only "Working Voltage DC 5 V". The classic
// HC-SR04 doesn't range reliably much below 5 V, so we accept 5 V ± 10 %.
const VCC_MIN: Figure = { value: 4.5, source: DATASHEET, estimate: true };
const VCC_MAX: Figure = { value: 5.5, source: DATASHEET, estimate: true };
// "Working Current 15mA" (datasheet).
const VCC_DRAW: Figure = { value: 15, source: DATASHEET };
// The same "Working Current 15mA" is the only operating figure printed, so it
// is also the typical one (rulings R49).
const VCC_TYPICAL: Figure = { value: 15, source: DATASHEET };

export const hcSr04: PartDef = {
  id: "hc-sr04",
  name: "HC-SR04 ultrasonic sensor",
  category: "Sensors",
  description:
    "The classic 5 V HC-SR04 ultrasonic distance sensor (2–400 cm). Not the 3.3 V-capable HC-SR04P: this one's Echo output is 5 V, too high for a 3.3 V board pin.",
  keywords: [
    "hc-sr04",
    "hcsr04",
    "sr04",
    "ultrasonic",
    "distance",
    "sonar",
    "range",
  ],
  priceUsd: 3,
  priceCny: estimatedCny(3, "HC-SR04 超声波测距模块"),
  buy: { url: searchUrl("HC-SR04 超声波测距模块"), shop: SEARCH_SHOP },
  sources: [DATASHEET],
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
      typicalMa: VCC_TYPICAL,
      required: true,
    },
    // "Trigger Input Signal 10uS TTL pulse" (datasheet). TTL reads 2 V and up
    // as high, so 3.3 V boards trigger it too.
    {
      id: "trig",
      label: "Trig",
      kind: "input",
      group: "header",
      side: "bottom",
      logic: { followsPin: "vcc" },
      tolerant5V: true,
      required: true,
    },
    // "Echo Pulse Output", a TTL-level signal at the module's 5 V supply.
    {
      id: "echo",
      label: "Echo",
      kind: "output",
      group: "header",
      side: "bottom",
      logic: { followsPin: "vcc" },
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
