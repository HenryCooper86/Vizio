import type { Figure, PartDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// The KY-032 page on arduinomodules.info, and Joy-IT's sensor kit page.
const AMI = "https://arduinomodules.info/ky-032-infrared-obstacle-avoidance-sensor-module/";
const JOYIT = "https://sensorkit.joy-it.net/en/sensors/ky-032";

// "Operating voltage: 3.3 V – 5 V DC" (arduinomodules.info). Joy-IT's page
// prints no voltage rating, only the supply connections (5 V on an Arduino,
// 3.3 V on a Raspberry Pi and Pico), which fall inside this range.
const VCC_MIN: Figure = { value: 3.3, source: AMI };
const VCC_MAX: Figure = { value: 5, source: AMI };

// "Operating current ≥ 20 mA" in the page's table, and in its text "draws
// around 20 mA" (arduinomodules.info); Joy-IT prints none. It is the only
// current figure, so it is the typical one too (rulings R49), and an estimate:
// the page gives a floor and an "around", not a maximum.
const VCC_DRAW: Figure = { value: 20, source: AMI, estimate: true };

export const irObstacleKy032: PartDef = {
  id: "ir-obstacle-ky032",
  name: "IR obstacle sensor",
  category: "Sensors",
  description:
    "The KY-032 infrared obstacle avoidance module (GND, +, S, EN), for 3.3–5 V. S goes low while an obstacle is within range (about 2 to 40 cm, set with a trimmer) and high otherwise. EN enables detection: a jumper on it ships in place, so leave EN alone, or remove the jumper and drive EN from a board pin (high on, low off).",
  keywords: ["ir", "ky-032", "ky032", "obstacle", "infrared", "avoidance", "proximity", "distance", "sensor"],
  priceUsd: 2,
  priceCny: estimatedCny(2, "KY-032 红外避障传感器模块"),
  buy: searchBuy("KY-032 红外避障传感器模块"),
  sources: [AMI, JOYIT],
  // The four pins by their printed labels: "Pins 4 (GND, +, S, EN)" and
  // "Connect GND (leftmost pin)" (arduinomodules.info). Joy-IT's wiring table
  // lists the same four as Enable, +V, GND and Signal. Wire by the labels on
  // the board.
  pins: [
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "header",
      side: "left",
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
    // "the S pin goes LOW when an obstacle is within range and HIGH when the
    // path is clear" (arduinomodules.info); Joy-IT: "Detector has detected
    // obstacle [LED on module: On] [Sensor Signal= Digital Off]". Neither
    // gives an output voltage, so the level follows the supply as on the
    // TCRT5000.
    {
      id: "s",
      label: "S",
      kind: "output",
      group: "header",
      side: "left",
      logic: { followsPin: "vcc" },
      required: true,
    },
    // "EN Enable input — HIGH enables detection, LOW disables it. By default
    // a jumper bridges the EN pin so the module is always enabled"
    // (arduinomodules.info); "the jumper EN ... must be removed and a
    // corresponding control signal must be applied to the enable pin"
    // (Joy-IT). Not required: with the jumper fitted EN is left unwired. No
    // page gives its level, so it is taken as the supply's, and no 5 V
    // tolerance is claimed.
    {
      id: "en",
      label: "EN",
      kind: "input",
      group: "header",
      side: "left",
      logic: { followsPin: "vcc" },
      needs: ["out"],
    },
  ],
};
