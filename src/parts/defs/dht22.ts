import type { Figure, PartDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Adafruit's DHT guide: the overview page with the DHT22's figures.
const OVERVIEW = "https://learn.adafruit.com/dht/overview";
// The same guide's wiring page.
const WIRING = "https://learn.adafruit.com/dht/connecting-to-a-dhtxx-sensor";

// "3 to 5V power and I/O" (overview); "VCC - red wire Connect to 3.3 - 5V
// power. Sometime 3.3V power isn't enough in which case try 5V power."
// (wiring)
const VCC_MIN: Figure = { value: 3, source: OVERVIEW };
const VCC_MAX: Figure = { value: 5, source: OVERVIEW };

// "2.5mA max current use during conversion (while requesting data)" (overview).
const VCC_DRAW: Figure = { value: 2.5, source: OVERVIEW };

export const dht22: PartDef = {
  id: "dht22",
  name: "DHT22 temperature and humidity sensor",
  category: "Sensors",
  description:
    "The DHT22 (AM2302) temperature and humidity sensor in its white four-pin case: −40 to 80 °C and 0 to 100 % humidity, read no more than once every 2 seconds over one data wire. Pin 1 is power (3 to 5 V), pin 2 is data, pin 3 is unused and pin 4 is ground. Put a 10 kΩ resistor between VCC and the data pin, and power it from the board's own logic voltage.",
  keywords: ["dht22", "dht-22", "am2302", "dht11", "temperature", "humidity", "weather", "one wire"],
  priceUsd: 10,
  priceCny: estimatedCny(10, "DHT22 AM2302 温湿度传感器"),
  buy: searchBuy("DHT22 AM2302 温湿度传感器"),
  sources: [OVERVIEW, WIRING],
  // "4 pins with 0.1" spacing" (overview). "Simply ignore pin 3, it's not
  // used." (wiring), so pin 3 is left out.
  pins: [
    {
      id: "vcc",
      label: "VCC",
      kind: "power-in",
      group: "legs",
      side: "left",
      minInVolts: VCC_MIN,
      maxInVolts: VCC_MAX,
      drawMa: VCC_DRAW,
      typicalMa: VCC_DRAW,
      required: true,
    },
    // One wire both ways: the board pulls it low to ask, the sensor answers
    // on it, at VCC's level ("3 to 5V power and I/O"). The board pin must be
    // able to drive as well as read. "place a 10 Kohm resistor between VCC
    // and the data pin" (wiring); the resistor is not a part in Vizio, so the
    // description says it.
    {
      id: "data",
      label: "DATA",
      kind: "output",
      group: "legs",
      side: "left",
      logic: { followsPin: "vcc" },
      needs: ["out"],
      required: true,
    },
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "legs",
      side: "left",
      required: true,
    },
  ],
};
