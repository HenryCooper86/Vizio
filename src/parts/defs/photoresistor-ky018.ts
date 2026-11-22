import type { Figure, PartDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Joy-IT's sensor kit page for the KY-018, and the module's page on
// arduinomodules.info.
const JOYIT = "https://sensorkit.joy-it.net/en/sensors/ky-018";
const AMI = "https://arduinomodules.info/ky-018-photoresistor-module/";

// "3,3 V - 5 V" (Joy-IT operating voltage); "3.3 V – 5 V" (arduinomodules.info).
// The two agree.
const VCC_MIN: Figure = { value: 3.3, source: JOYIT };
const VCC_MAX: Figure = { value: 5, source: JOYIT };

// Neither page prints a current. The 10 kΩ fixed resistor (both pages) is in
// series with the light-dependent resistor across the supply, so at most
// 5 V / 10 kΩ = 0.5 mA flows (the LDR's resistance only adds to it). Derived,
// not read, so an estimate.
const VCC_DRAW: Figure = { value: 0.5, source: AMI, estimate: true };

export const photoresistorKy018: PartDef = {
  id: "photoresistor-ky018",
  name: "Photoresistor module",
  category: "Sensors",
  description:
    "The KY-018 photoresistor module: a light-dependent resistor and a 10 kΩ fixed resistor as a voltage divider, for 3.3–5 V. S gives a voltage between ground and the supply that rises with brightness, so it goes to an analog pin. The middle pin is the supply and − is ground.",
  keywords: ["photoresistor", "ky-018", "ky018", "ldr", "light sensor", "light dependent resistor", "brightness", "hw-486"],
  priceUsd: 1,
  priceCny: estimatedCny(1, "KY-018 光敏电阻模块"),
  buy: searchBuy("KY-018 光敏电阻模块"),
  sources: [JOYIT, AMI],
  // "KY-018 Pinout: S Analog signal output; middle Power (VCC, 3.3–5 V); −
  // Ground (GND). The middle pin is VCC and is safe to 5 V." (arduinomodules.info).
  // Joy-IT's wiring table calls them signal, +V and GND.
  pins: [
    // "A fixed 10 kΩ resistor is already built into the module, converting
    // that changing resistance into a varying analog voltage"; "you get an
    // analog reading that rises with brightness" (arduinomodules.info).
    {
      id: "s",
      label: "S",
      kind: "output",
      group: "header",
      side: "left",
      logic: { followsPin: "vcc" },
      analogOut: true,
      required: true,
    },
    {
      id: "vcc",
      label: "+",
      kind: "power-in",
      group: "header",
      side: "left",
      minInVolts: VCC_MIN,
      maxInVolts: VCC_MAX,
      drawMa: VCC_DRAW,
      typicalMa: VCC_DRAW,
      required: true,
    },
    {
      id: "gnd",
      label: "−",
      kind: "ground",
      group: "header",
      side: "left",
      required: true,
    },
  ],
};
