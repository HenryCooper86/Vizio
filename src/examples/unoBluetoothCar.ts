// An Arduino Uno takes drive commands from a phone through an HC-05 and steers two motors through a TB6612FNG.

import { addPart, addWire, renamePart, setSetting } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { EXAMPLE_TEXT } from "../i18n/examples";
import type { Lang } from "../i18n/lang";

const NAMES: Record<Lang, { leftMotor: string; rightMotor: string }> = {
  en: { leftMotor: "Left motor", rightMotor: "Right motor" },
  zh: { leftMotor: "左电机", rightMotor: "右电机" },
};

export function unoBluetoothCar(lang: Lang = "en"): Design {
  let d = newDesign(EXAMPLE_TEXT[lang]["uno-bluetooth-car"].title);
  const add = (type: string, x: number, y: number): string => {
    const r = addPart(d, type, { x, y });
    d = r.design;
    return r.partId!;
  };
  const wire = (a: [string, string], b: [string, string]) => {
    d = addWire(d, { part: a[0], pin: a[1] }, { part: b[0], pin: b[1] }).design;
  };

  // Left to right: battery, Uno, driver, motors. The radio and its level shifter are below the
  // Uno, by the analog pins they use, so the digital pins' wires to the driver have the top to themselves.
  const pack = add("aa-pack-6", 0, 60);
  const uno = add("arduino-uno-r3", 280, 0);
  const driver = add("tb6612fng", 720, 0);
  const left = add("tt-gear-motor", 1020, 0);
  const right = add("tt-gear-motor", 1020, 260);
  const radio = add("hc05-bluetooth", 120, 320);
  const shifter = add("level-shifter-bss138", 420, 320);

  d = setSetting(d, uno, "usb", false);
  d = renamePart(d, left, NAMES[lang].leftMotor);
  d = renamePart(d, right, NAMES[lang].rightMotor);

  // Power: the pack feeds the Uno's VIN and the driver's VM; the Uno's 5V pin
  // powers the driver's logic and the radio.
  wire([pack, "plus"], [uno, "vin"]);
  wire([pack, "plus"], [driver, "vm"]);
  wire([pack, "minus"], [uno, "gnd1"]);
  wire([pack, "minus"], [driver, "gnd1"]);
  wire([uno, "5v"], [driver, "vcc"]);
  wire([uno, "gnd2"], [driver, "gnd3"]);
  wire([radio, "vcc"], [uno, "5v"]);
  wire([radio, "gnd"], [uno, "gnd3"]);

  // Serial, on A0 and A1 used as ordinary digital pins (SoftwareSerial), so the USB serial stays free for uploads.
  // The radio's TXD is a 3.3 V signal the Uno reads as it is. The Uno's 5 V TX is too much for
  // the radio's RXD, so it goes through the level shifter: HV side at 5 V, LV side at 3.3 V.
  wire([radio, "txd"], [uno, "a0"]);
  wire([uno, "a1"], [shifter, "hv1"]);
  wire([shifter, "lv1"], [radio, "rxd"]);
  // The shifter's HV and ground come from the radio's own VCC and GND beside it (the same 5 V
  // and ground as the Uno's), which keeps two long wires off the diagram.
  wire([shifter, "hv"], [radio, "vcc"]);
  wire([shifter, "gnd1"], [radio, "gnd"]);
  wire([shifter, "lv"], [uno, "3v3"]);

  // Motor control, as in the line follower: STBY held high by a pin, PWM pins for speed.
  wire([driver, "stby"], [uno, "d4"]);
  wire([uno, "d5"], [driver, "pwma"]);
  wire([uno, "d7"], [driver, "ain1"]);
  wire([uno, "d8"], [driver, "ain2"]);
  wire([uno, "d6"], [driver, "pwmb"]);
  wire([uno, "d9"], [driver, "bin1"]);
  wire([uno, "d10"], [driver, "bin2"]);
  wire([driver, "ao1"], [left, "m1"]);
  wire([driver, "ao2"], [left, "m2"]);
  wire([driver, "bo1"], [right, "m1"]);
  wire([driver, "bo2"], [right, "m2"]);

  return d;
}
