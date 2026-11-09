// A Pico 2 reads an MPU-6050 and shows the tilt on an OLED; a button zeroes it.

import { addPart, addWire } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import type { Lang } from "../i18n/lang";
import { EXAMPLE_TEXT } from "../i18n/examples";

export function picoTiltDisplay(lang: Lang = "en"): Design {
  let d = newDesign(EXAMPLE_TEXT[lang]["pico-tilt-display"].title);
  const add = (type: string, x: number, y: number): string => {
    const r = addPart(d, type, { x, y });
    d = r.design;
    return r.partId!;
  };
  const wire = (a: [string, string], b: [string, string]) => {
    d = addWire(d, { part: a[0], pin: a[1] }, { part: b[0], pin: b[1] }).design;
  };

  // The two I²C modules and the button sit left of the Pico, whose I²C and
  // button pins are on its left edge.
  const imu = add("mpu6050-gy521", 0, 0);
  const oled = add("ssd1306-oled-i2c", 0, 300);
  const button = add("push-button-6mm", 0, 600);
  const pico = add("pi-pico-2", 400, 0);

  // The Pico runs from its USB port (the default setting), so no power wiring.

  // Power: both modules take 3.3 V from 3V3(OUT) (pin 36) and GND from the
  // Pico's tied GND pins, one wire per pin.
  wire([imu, "vcc"], [pico, "pin36"]);
  wire([oled, "vcc"], [pico, "pin36"]);
  wire([imu, "gnd"], [pico, "pin3"]);
  wire([oled, "gnd"], [pico, "pin8"]);

  // I²C bus 0 on its default pins: GP4 (pin 6) is SDA, GP5 (pin 7) is SCL.
  // Both modules share the two wires; each has its own pull-ups and address.
  wire([imu, "sda"], [pico, "pin6"]);
  wire([oled, "sda"], [pico, "pin6"]);
  wire([imu, "scl"], [pico, "pin7"]);
  wire([oled, "scl"], [pico, "pin7"]);

  // Zero button: GP10 (pin 14) to GND (pin 13); enable the internal pull-up
  // in code. Legs 1 and 3 are on opposite sides of the switch.
  wire([button, "p1"], [pico, "pin14"]);
  wire([button, "p3"], [pico, "pin13"]);

  return d;
}
