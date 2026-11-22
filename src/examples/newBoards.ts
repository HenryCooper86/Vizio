// One project on each of the four boards of rulings R176, so every board in
// the catalog has an example (R178): a rover on the Arduino Mega 2560 that
// uses two of its extra serial ports, a motion camera on the Raspberry Pi 4,
// a sign on the Raspberry Pi Pico W whose 5 V matrix needs a level shifter,
// and a distance gauge on the ESP32-C3-DevKitM-1's one I²C bus.

import { addCable, addPart, addWire, renamePart, setSetting } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { EXAMPLE_TEXT } from "../i18n/examples";
import type { Lang } from "../i18n/lang";

type Ref = [part: string, pin: string];

/** The small builder every example here uses: place, wire, cable, rename, set. */
function start(name: string) {
  let d = newDesign(name);
  return {
    add(type: string, x: number, y: number): string {
      const r = addPart(d, type, { x, y });
      d = r.design;
      return r.partId!;
    },
    wire(a: Ref, b: Ref) {
      d = addWire(d, { part: a[0], pin: a[1] }, { part: b[0], pin: b[1] }).design;
    },
    cable(a: [part: string, port: string], b: [part: string, port: string]) {
      d = addCable(d, { part: a[0], port: a[1] }, { part: b[0], port: b[1] }).design;
    },
    name(part: string, to: string) {
      d = renamePart(d, part, to);
    },
    set(part: string, setting: string, value: boolean | number | string) {
      d = setSetting(d, part, setting, value);
    },
    get design() {
      return d;
    },
  };
}

const ROVER: Record<Lang, { left: string; right: string }> = {
  en: { left: "Left motor", right: "Right motor" },
  zh: { left: "左电机", right: "右电机" },
};

/** An Arduino Mega 2560 drives two motors and talks to a Bluetooth radio and a GPS module, each on a serial port of its own. */
export function megaGpsRover(lang: Lang = "en"): Design {
  const b = start(EXAMPLE_TEXT[lang]["mega-gps-rover"].title);

  // The Mega on the right. Its serial and I²C pins are at the right end of its top edge, so the radio,
  // its level shifter, the GPS module and the display sit above it. Its power pins are on its left
  // side, so the pack, the driver and the motors are left of it, and the driver's four inputs come
  // from D4–D7 on the top edge.
  const left = b.add("tt-gear-motor", 0, 420);
  const right = b.add("tt-gear-motor", 0, 640);
  const driver = b.add("l298n", 300, 520);
  const pack = b.add("aa-pack-6", 300, 760);
  const mega = b.add("arduino-mega-2560-r3", 700, 300);
  const radio = b.add("hc05-bluetooth", 660, 0);
  const shifter = b.add("level-shifter-bss138", 900, 0);
  const gps = b.add("gps-neo6m", 1140, 0);
  const oled = b.add("ssd1306-oled-i2c", 1380, 0);
  b.name(left, ROVER[lang].left);
  b.name(right, ROVER[lang].right);
  b.set(mega, "usb", false);

  // Power: the pack feeds the Mega's VIN and the driver's VS; the Mega's 5V pins feed the radio, the GPS module and the display.
  b.wire([pack, "plus"], [mega, "vin"]);
  b.wire([pack, "plus"], [driver, "vs"]);
  b.wire([pack, "minus"], [mega, "gnd1"]);
  b.wire([pack, "minus"], [driver, "gnd"]);

  // The driver's ENA/ENB jumpers stay on (full speed), so four ordinary pins set each motor's direction.
  b.wire([mega, "d4"], [driver, "in1"]);
  b.wire([mega, "d5"], [driver, "in2"]);
  b.wire([mega, "d6"], [driver, "in3"]);
  b.wire([mega, "d7"], [driver, "in4"]);
  b.wire([driver, "out1"], [left, "m1"]);
  b.wire([driver, "out2"], [left, "m2"]);
  b.wire([driver, "out3"], [right, "m1"]);
  b.wire([driver, "out4"], [right, "m2"]);

  // The radio on Serial1 (RX1 D19, TX1 D18). Its TXD is a 3.3 V signal the Mega reads as it is; the
  // Mega's 5 V TX1 is too much for its RXD, so that line goes through the level shifter.
  b.wire([radio, "vcc"], [mega, "5v"]);
  b.wire([radio, "gnd"], [mega, "gnd2"]);
  b.wire([radio, "txd"], [mega, "d19"]);
  b.wire([mega, "d18"], [shifter, "hv1"]);
  b.wire([shifter, "lv1"], [radio, "rxd"]);
  b.wire([shifter, "hv"], [radio, "vcc"]);
  b.wire([shifter, "gnd1"], [radio, "gnd"]);
  b.wire([shifter, "lv"], [mega, "3v3"]);

  // The GPS module on Serial2 (RX2 D17, TX2 D16), so the USB's Serial stays free for the Serial Monitor.
  b.wire([gps, "vcc"], [mega, "5v-x1"]);
  b.wire([gps, "gnd"], [mega, "gnd3"]);
  b.wire([gps, "txd"], [mega, "d17"]);
  b.wire([mega, "d16"], [gps, "rxd"]);

  // The display on the Mega's I²C pins, D20 (SDA) and D21 (SCL). An OLED takes a few milliamps, so
  // the three modules together stay within what the Mega's regulator gives from a 9 V pack.
  // Its power and ground come from the GPS module's own pins beside it (the same 5 V and ground),
  // which keeps two long wires off the diagram.
  b.wire([oled, "vcc"], [gps, "vcc"]);
  b.wire([oled, "gnd"], [gps, "gnd"]);
  b.wire([oled, "sda"], [mega, "d20"]);
  b.wire([oled, "scl"], [mega, "d21"]);

  return b.design;
}

const CAMERA: Record<Lang, { led: string; button: string; buzzer: string }> = {
  en: { led: "Recording light", button: "Snapshot button", buzzer: "Chime" },
  zh: { led: "录制指示灯", button: "拍照按钮", buzzer: "提示音" },
};

/** A Raspberry Pi 4 takes a picture when its PIR sensor sees movement or its button is pressed. */
export function pi4MotionCamera(lang: Lang = "en"): Design {
  const b = start(EXAMPLE_TEXT[lang]["pi4-motion-camera"].title);

  // The sensor and the button are by the header's odd pins on the left, with the camera under them,
  // level with the Pi's camera socket; the light and the buzzer are by the even pins on the right.
  const pir = b.add("pir-hc-sr501", 0, 40);
  const button = b.add("push-button-6mm", 0, 220);
  const camera = b.add("pi-camera-module-3", 0, 440);
  const pi = b.add("raspberry-pi-4", 400, 0);
  const led = b.add("led-5mm", 780, 120);
  const buzzer = b.add("buzzer-ky006", 780, 320);
  b.name(led, CAMERA[lang].led);
  b.name(button, CAMERA[lang].button);
  b.name(buzzer, CAMERA[lang].buzzer);

  // The camera's ribbon cable carries its power and its picture.
  b.cable([camera, "cam"], [pi, "cam"]);

  // The PIR sensor needs 5 V, and its output is a 3.3 V signal whatever its supply, so it goes straight to a pin.
  b.wire([pir, "vcc"], [pi, "pin2"]);
  b.wire([pir, "gnd"], [pi, "pin9"]);
  b.wire([pir, "out"], [pi, "pin11"]);

  // The button: one side to GPIO27 (pin 13), which has a pull-up, the other to GND.
  b.wire([button, "p1"], [pi, "pin13"]);
  b.wire([button, "p3"], [pi, "pin25"]);

  // The light on GPIO23 (pin 16); the buzzer on GPIO18 (pin 12), a PWM pin, for its tone.
  b.wire([led, "anode"], [pi, "pin16"]);
  b.wire([led, "cathode"], [pi, "pin14"]);
  b.wire([buzzer, "s"], [pi, "pin12"]);
  b.wire([buzzer, "gnd"], [pi, "pin20"]);

  return b.design;
}

const SIGN: Record<Lang, { button: string }> = {
  en: { button: "Next message button" },
  zh: { button: "切换信息按钮" },
};

/** A Raspberry Pi Pico W draws on a MAX7219 LED matrix through a level shifter; the matrix has its own pack. */
export function picoWMatrixSign(lang: Lang = "en"): Design {
  const b = start(EXAMPLE_TEXT[lang]["picow-matrix-sign"].title);

  // Left to right: the button, the Pico W, the level shifter, the matrix; the matrix's pack is above the matrix.
  const button = b.add("push-button-6mm", 0, 180);
  const pico = b.add("pi-pico-w", 300, 0);
  const shifter = b.add("level-shifter-bss138", 660, 220);
  const pack = b.add("aa-pack-4", 960, 0);
  const matrix = b.add("max7219-matrix", 1000, 220);
  b.name(button, SIGN[lang].button);
  // Rechargeable cells: 4.8 V, inside the matrix's 4–5.5 V.
  b.set(pack, "cells", "nimh");

  // The Pico W runs from its USB port (the default setting). The matrix can draw far more than a
  // Pico's pins give, so it has its own pack; the grounds are joined.
  b.wire([pack, "plus"], [matrix, "vcc"]);
  b.wire([pack, "minus"], [matrix, "gnd"]);
  b.wire([pack, "minus"], [pico, "pin38"]);

  // The matrix reads 3.5 V as high and a Pico's pin gives 3.3 V, so DIN, CS and CLK each go through
  // a channel of the level shifter: LV side at the Pico's 3.3 V, HV side at the matrix's supply.
  b.wire([shifter, "lv"], [pico, "pin36"]);
  b.wire([shifter, "gnd2"], [pico, "pin33"]);
  b.wire([shifter, "hv"], [matrix, "vcc"]);
  b.wire([shifter, "gnd1"], [matrix, "gnd"]);
  b.wire([pico, "pin25"], [shifter, "lv1"]);
  b.wire([shifter, "hv1"], [matrix, "din"]);
  b.wire([pico, "pin22"], [shifter, "lv2"]);
  b.wire([shifter, "hv2"], [matrix, "cs"]);
  b.wire([pico, "pin24"], [shifter, "lv3"]);
  b.wire([shifter, "hv3"], [matrix, "clk"]);

  // The button: one side to GP15 (pin 20), which has a pull-up, the other to GND.
  b.wire([button, "p3"], [pico, "pin20"]);
  b.wire([button, "p1"], [pico, "pin18"]);

  return b.design;
}

const GAUGE: Record<Lang, { led: string; buzzer: string }> = {
  en: { led: "Too close light", buzzer: "Too close alarm" },
  zh: { led: "过近指示灯", buzzer: "过近蜂鸣器" },
};

/** An ESP32-C3-DevKitM-1 reads a VL53L0X and shows the distance on an OLED, both on its one I²C bus. */
export function c3DistanceGauge(lang: Lang = "en"): Design {
  const b = start(EXAMPLE_TEXT[lang]["c3-distance-gauge"].title);

  // The light and the buzzer are left of the board, by GPIO3 and GPIO10; the sensor and the display
  // are right of it, by GPIO8 and GPIO9.
  const led = b.add("led-5mm", 0, 140);
  const buzzer = b.add("buzzer-ky006", 0, 320);
  const c3 = b.add("esp32-c3-devkitm-1", 360, 0);
  const sensor = b.add("vl53l0x", 760, 0);
  const oled = b.add("ssd1306-oled-i2c", 760, 300);
  b.name(led, GAUGE[lang].led);
  b.name(buzzer, GAUGE[lang].buzzer);

  // The board runs from its USB port (the default setting); the sensor and the display each take a few milliamps of its 3V3 pin.
  b.wire([sensor, "vin"], [c3, "3v3_1"]);
  b.wire([sensor, "gnd"], [c3, "gnd7"]);
  // The display's power and ground come from the sensor's own pins above it (the same 3.3 V and ground).
  b.wire([oled, "vcc"], [sensor, "vin"]);
  b.wire([oled, "gnd"], [sensor, "gnd"]);

  // One bus for both: GPIO8 (SDA) and GPIO9 (SCL), the board's default I²C pins. The sensor answers at 0x29, the display at 0x3C.
  b.wire([sensor, "sda"], [c3, "gpio8"]);
  b.wire([sensor, "scl"], [c3, "gpio9"]);
  b.wire([oled, "sda"], [c3, "gpio8"]);
  b.wire([oled, "scl"], [c3, "gpio9"]);

  // The light on GPIO3 and the buzzer on GPIO10, which has PWM for its tone.
  b.wire([led, "anode"], [c3, "gpio3"]);
  b.wire([led, "cathode"], [c3, "gnd4"]);
  b.wire([buzzer, "s"], [c3, "gpio10"]);
  b.wire([buzzer, "gnd"], [c3, "gnd5"]);

  return b.design;
}
