// An ESP32 sweeps an HC-SR04 on a servo and draws the range on an OLED.

import { addPart, addWire, renamePart } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { EXAMPLE_TEXT } from "../i18n/examples";
import type { Lang } from "../i18n/lang";

const NAMES: Record<Lang, { servo: string; sensor: string; shifter: string; display: string }> = {
  en: { servo: "Sweep servo", sensor: "Distance sensor", shifter: "Echo level shifter", display: "Range display" },
  zh: { servo: "扫描舵机", sensor: "距离传感器", shifter: "Echo 电平转换器", display: "距离显示屏" },
};

export function esp32Radar(lang: Lang = "en"): Design {
  let d = newDesign(EXAMPLE_TEXT[lang]["esp32-radar"].title);
  const add = (type: string, x: number, y: number): string => {
    const r = addPart(d, type, { x, y });
    d = r.design;
    return r.partId!;
  };
  const wire = (a: [string, string], b: [string, string]) => {
    d = addWire(d, { part: a[0], pin: a[1] }, { part: b[0], pin: b[1] }).design;
  };

  // Left to right: the ESP32 (on USB), then the shifter, then the parts it feeds.
  const esp = add("esp32-devkitc", 0, 200);
  const servoPack = add("aa-pack-4", 520, 0);
  const servo = add("sg90", 860, 0);
  const sensor = add("hc-sr04", 1200, 0);
  const shifter = add("level-shifter-bss138", 520, 420);
  const oled = add("ssd1306-oled-i2c", 1200, 420);

  d = renamePart(d, servo, NAMES[lang].servo);
  d = renamePart(d, sensor, NAMES[lang].sensor);
  d = renamePart(d, shifter, NAMES[lang].shifter);
  d = renamePart(d, oled, NAMES[lang].display);

  // Servo: an SG90 can draw about 825 mA stalled, far more than the ESP32's 5V
  // pin can give on USB, so it has its own 4×AA pack. The pack's minus joins
  // the ESP32's GND so the signal has a common reference. Signal comes from a
  // PWM-capable GPIO.
  wire([servoPack, "plus"], [servo, "vplus"]);
  wire([servoPack, "minus"], [servo, "gnd"]);
  wire([servoPack, "minus"], [esp, "gnd2"]);
  wire([servo, "signal"], [esp, "gpio18"]);

  // HC-SR04: powered from 5V. Trig is TTL, so 3.3 V from a GPIO triggers it.
  wire([sensor, "vcc"], [esp, "5v"]);
  wire([sensor, "gnd"], [esp, "gnd3"]);
  wire([sensor, "trig"], [esp, "gpio17"]);

  // Echo swings to 5 V, so it goes through the level shifter: Echo to HV1,
  // LV1 to a GPIO. HV sits on 5V and LV on 3V3, with a shared GND.
  wire([sensor, "echo"], [shifter, "hv1"]);
  wire([shifter, "lv1"], [esp, "gpio16"]);
  wire([shifter, "hv"], [esp, "5v"]);
  wire([shifter, "lv"], [esp, "3v3"]);
  wire([shifter, "gnd1"], [esp, "gnd1"]);

  // OLED on the ESP32's I²C pins (GPIO21 SDA, GPIO22 SCL), at 3.3 V.
  wire([oled, "vcc"], [esp, "3v3"]);
  wire([oled, "gnd"], [esp, "gnd1"]);
  wire([oled, "sda"], [esp, "gpio21"]);
  wire([oled, "scl"], [esp, "gpio22"]);

  return d;
}
