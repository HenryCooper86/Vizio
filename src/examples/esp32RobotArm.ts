// An ESP32 moves a four-servo arm through a PCA9685 servo driver over I²C; the servos run from two packs of rechargeable AAs.

import { addPart, addWire, renamePart, setPartJoint, setSetting } from "../design/commands";
import type { JointId } from "../design/joint";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { EXAMPLE_TEXT } from "../i18n/examples";
import type { Lang } from "../i18n/lang";

const NAMES: Record<Lang, { joints: [string, string, string, string]; packs: [string, string] }> = {
  en: { joints: ["Base servo", "Shoulder servo", "Elbow servo", "Gripper servo"], packs: ["Base and shoulder pack", "Elbow and gripper pack"] },
  zh: { joints: ["底座舵机", "肩部舵机", "肘部舵机", "夹爪舵机"], packs: ["底座和肩部电池盒", "肘部和夹爪电池盒"] },
};

const JOINTS: JointId[] = [1, 2, 3, 6];

export function esp32RobotArm(lang: Lang = "en"): Design {
  let d = newDesign(EXAMPLE_TEXT[lang]["esp32-robot-arm"].title);
  const add = (type: string, x: number, y: number): string => {
    const r = addPart(d, type, { x, y });
    d = r.design;
    return r.partId!;
  };
  const wire = (a: [string, string], b: [string, string]) => {
    d = addWire(d, { part: a[0], pin: a[1] }, { part: b[0], pin: b[1] }).design;
  };

  // Left to right: the ESP32, the servo driver, the four servos; the two packs are below the driver.
  const esp = add("esp32-devkitc", 0, 0);
  const driver = add("pca9685", 380, 0);
  const servos = [0, 1, 2, 3].map((n) => add("sg90", 820, n * 170));
  const packs = [add("aa-pack-4", 380, 520), add("aa-pack-4", 380, 700)];
  servos.forEach((id, n) => (d = renamePart(d, id, NAMES[lang].joints[n])));
  // Which joint of the 3D tab's arm each one stands for (R161): base is the pan, then shoulder, elbow, gripper.
  servos.forEach((id, n) => (d = setPartJoint(d, id, JOINTS[n])));
  packs.forEach((id, n) => {
    d = renamePart(d, id, NAMES[lang].packs[n]);
    // Rechargeable NiMH cells: 4.8 V is the SG90's rated voltage, and they give the current two servos can ask for.
    d = setSetting(d, id, "cells", "nimh");
  });

  // The ESP32 runs from its USB port (the default setting). The driver's logic runs from the
  // ESP32's 3V3, so its I²C lines and its servo signals are at the ESP32's own level.
  wire([driver, "vcc"], [esp, "3v3"]);
  wire([driver, "gnd"], [esp, "gnd1"]);
  // I²C on the ESP32's default pins: GPIO21 is SDA, GPIO22 is SCL.
  wire([driver, "sda"], [esp, "gpio21"]);
  wire([driver, "scl"], [esp, "gpio22"]);

  // One driver output per joint. The ESP32 only sends the angles over I²C; the driver makes the pulses.
  servos.forEach((id, n) => wire([driver, `pwm${n}`], [id, "signal"]));

  // Servo power: four SG90s can stall at about 3.3 A together, more than one pack gives, so
  // each pack feeds two of them directly (the driver's V+ pin is left out). Both packs' −
  // join the driver's ground, so the signals and the servos share one reference.
  servos.forEach((id, n) => {
    const pack = packs[n < 2 ? 0 : 1];
    wire([pack, "plus"], [id, "vplus"]);
    wire([pack, "minus"], [id, "gnd"]);
  });
  wire([packs[0], "minus"], [driver, "gnd"]);
  wire([packs[1], "minus"], [driver, "gnd"]);

  return d;
}
