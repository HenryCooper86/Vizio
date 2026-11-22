import type { Figure, PartDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// DFRobot's wiki for the Gravity analog capacitive soil moisture sensor
// (SEN0193), its product page, and its schematic.
const WIKI = "https://wiki.dfrobot.com/Capacitive_Soil_Moisture_Sensor_SKU_SEN0193";
const PRODUCT = "https://www.dfrobot.com/product-1385.html";
// The wiki's calibration page: the reading in air "is the boundary value of dry
// soil", the reading in water the other end, "For example: Value_1 = 520;
// Value_2 = 260". So the output falls as the probe gets wetter.
const CALIBRATION = "https://wiki.dfrobot.com/sen0193/docs/18037";
const SCHEMATIC =
  "https://dfimg.dfrobot.com/wiki/17627/SEN0193_capacitive-soil-moisture-sensor_schematics_1.0.pdf";

// "Operating Voltage 3.3 ~ 5.5 VDC" (wiki and product page). The wiki adds
// "an on-board voltage regulator (3.3~5.5V)".
const VCC_MIN: Figure = { value: 3.3, source: WIKI };
const VCC_MAX: Figure = { value: 5.5, source: WIKI };

// "Operating Current 5mA" (wiki), the only current either page prints, so it
// is also the typical one (rulings R49).
const VCC_DRAW: Figure = { value: 5, source: WIKI };

// "Output Voltage 0 ~ 3.0VDC" (wiki). The schematic shows why: a 3.0 V
// regulator (XC6206P302) runs the oscillator, so the output tops out at 3.0 V
// whatever the supply, and does not follow VCC. The product page prints
// "Output Voltage 1.2 ~ 2.5V", the span a reading normally covers, inside
// this range; the wider wiki figure is the one that bounds the pin.
const OUT_MAX: Figure = { value: 3, source: WIKI };

export const soilMoistureCapacitive: PartDef = {
  id: "soil-moisture-capacitive",
  name: "Capacitive soil moisture sensor",
  category: "Sensors",
  description:
    "DFRobot's Gravity analog capacitive soil moisture sensor (SEN0193), the board the many \"v1.2\" clones copy, on a 3-pin PH2.0 connector. It runs from 3.3–5.5 V (an on-board regulator) and draws about 5 mA. AOUT gives a voltage of 0–3.0 V whatever the supply, lower the wetter the soil around the probe, so it goes to an analog pin. Calibrate it in air and in water, as DFRobot's example does. Keep the electronics above the soil line.",
  keywords: [
    "soil moisture",
    "moisture",
    "capacitive",
    "soil",
    "plant",
    "sen0193",
    "gravity",
    "v1.2",
    "humidity",
    "watering",
  ],
  // An estimate: the clones sell for a few dollars (DFRobot's own page lists
  // the capacitive type at $5.90).
  priceUsd: 3,
  priceCny: estimatedCny(3, "电容式土壤湿度传感器 v1.2"),
  buy: searchBuy("电容式土壤湿度传感器 v1.2"),
  sources: [WIKI, PRODUCT, SCHEMATIC, CALIBRATION],
  // Connector J1 in the schematic: pin 1 GND, pin 2 VCC, pin 3 the signal
  // (taken after the oscillator's diode and RC filter).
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
      label: "VCC",
      kind: "power-in",
      group: "header",
      side: "left",
      minInVolts: VCC_MIN,
      maxInVolts: VCC_MAX,
      drawMa: VCC_DRAW,
      typicalMa: VCC_DRAW,
      required: true,
      powersPart: true,
    },
    {
      id: "aout",
      label: "AOUT",
      kind: "output",
      group: "header",
      side: "left",
      logic: OUT_MAX,
      analogOut: true,
      required: true,
    },
  ],
};
