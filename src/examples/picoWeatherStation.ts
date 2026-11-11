// A Raspberry Pi Pico 2 reads temperature, humidity and pressure from a BME280 over I²C and shows them on an OLED.

import { addPart, addWire } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { EXAMPLE_TEXT } from "../i18n/examples";
import type { Lang } from "../i18n/lang";

export function picoWeatherStation(lang: Lang = "en"): Design {
  let d = newDesign(EXAMPLE_TEXT[lang]["pico-weather-station"].title);
  const add = (type: string, x: number, y: number): string => {
    const r = addPart(d, type, { x, y });
    d = r.design;
    return r.partId!;
  };
  const wire = (a: [string, string], b: [string, string]) => {
    d = addWire(d, { part: a[0], pin: a[1] }, { part: b[0], pin: b[1] }).design;
  };

  // The sensor and the display sit left of the Pico, on the side its I²C pins are.
  const sensor = add("bme280", 0, 0);
  const oled = add("ssd1306-oled-i2c", 0, 260);
  const pico = add("pi-pico-2", 400, 0);

  // The Pico runs from its USB port (the default setting), so no power wiring.

  // Power: both modules take 3.3 V from 3V3(OUT) (pin 36) and GND from the Pico's tied GND
  // pins, one wire per pin. The sensor's Vin at 3.3 V sets its signals to 3.3 V, the Pico's own level.
  wire([sensor, "vin"], [pico, "pin36"]);
  wire([oled, "vcc"], [pico, "pin36"]);
  wire([sensor, "gnd"], [pico, "pin3"]);
  wire([oled, "gnd"], [pico, "pin8"]);

  // I²C bus 0 on its default pins: GP4 (pin 6) is SDA, GP5 (pin 7) is SCL. The two modules
  // share the wires: the sensor answers at address 0x77, the display at 0x3C.
  wire([sensor, "sdi"], [pico, "pin6"]);
  wire([oled, "sda"], [pico, "pin6"]);
  wire([sensor, "sck"], [pico, "pin7"]);
  wire([oled, "scl"], [pico, "pin7"]);

  return d;
}
