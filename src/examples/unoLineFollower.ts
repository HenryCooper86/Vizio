// An Arduino Uno reads two line sensors and steers two motors through a TB6612FNG.

import { addPart, addWire, renamePart, setSetting } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { EXAMPLE_TEXT } from "../i18n/examples";
import type { Lang } from "../i18n/lang";

const NAMES: Record<Lang, { leftMotor: string; rightMotor: string; leftSensor: string; rightSensor: string }> = {
  en: { leftMotor: "Left motor", rightMotor: "Right motor", leftSensor: "Left sensor", rightSensor: "Right sensor" },
  zh: { leftMotor: "左电机", rightMotor: "右电机", leftSensor: "左传感器", rightSensor: "右传感器" },
};

export function unoLineFollower(lang: Lang = "en"): Design {
  let d = newDesign(EXAMPLE_TEXT[lang]["uno-line-follower"].title);
  const add = (type: string, x: number, y: number): string => {
    const r = addPart(d, type, { x, y });
    d = r.design;
    return r.partId!;
  };
  const wire = (a: [string, string], b: [string, string]) => {
    d = addWire(d, { part: a[0], pin: a[1] }, { part: b[0], pin: b[1] }).design;
  };

  // Left to right: battery, Uno, driver, motors. The sensor row is above.
  const pack = add("aa-pack-6", 0, 400);
  const uno = add("arduino-uno-r3", 280, 340);
  const driver = add("tb6612fng", 700, 340);
  const left = add("tt-gear-motor", 1000, 340);
  const right = add("tt-gear-motor", 1000, 600);
  const sensorL = add("tcrt5000", 280, 0);
  const sensorR = add("tcrt5000", 560, 0);

  d = setSetting(d, uno, "usb", false);
  d = renamePart(d, left, NAMES[lang].leftMotor);
  d = renamePart(d, right, NAMES[lang].rightMotor);
  d = renamePart(d, sensorL, NAMES[lang].leftSensor);
  d = renamePart(d, sensorR, NAMES[lang].rightSensor);

  // Power: the pack feeds the Uno's VIN and the driver's VM; the Uno's 5V pin
  // powers the driver's logic.
  wire([pack, "plus"], [uno, "vin"]);
  wire([pack, "plus"], [driver, "vm"]);
  wire([pack, "minus"], [uno, "gnd1"]);
  wire([pack, "minus"], [driver, "gnd1"]);
  wire([uno, "5v"], [driver, "vcc"]);
  wire([uno, "gnd2"], [driver, "gnd3"]);

  // Motor control: STBY goes to a pin the sketch sets HIGH to keep the driver on. PWMA and PWMB are on
  // PWM pins (D5, D6) for speed; the IN pins set direction.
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

  // Line sensors: 5V, GND and the digital output to a pin each.
  wire([sensorL, "vcc"], [uno, "5v"]);
  wire([sensorL, "gnd"], [uno, "gnd3"]);
  wire([sensorL, "do"], [uno, "d2"]);
  wire([sensorR, "vcc"], [uno, "5v"]);
  wire([sensorR, "gnd"], [uno, "gnd3"]);
  wire([sensorR, "do"], [uno, "d3"]);

  return d;
}
