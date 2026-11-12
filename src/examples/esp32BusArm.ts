// An ESP32 drives a six-servo arm (the SO-ARM100's layout) through a bus servo adapter, from one 12 V 5 A supply.

import { addCable, addPart, addWire, renamePart, setSetting } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { EXAMPLE_TEXT } from "../i18n/examples";
import type { Lang } from "../i18n/lang";

// The arm's joints from its base up: bus IDs 1 to 6, the order the arm's makers give them.
const JOINTS: Record<Lang, [string, string, string, string, string, string]> = {
  en: ["Shoulder pan servo", "Shoulder lift servo", "Elbow servo", "Wrist flex servo", "Wrist roll servo", "Gripper servo"],
  zh: ["肩部旋转舵机", "肩部抬升舵机", "肘部舵机", "腕部俯仰舵机", "腕部旋转舵机", "夹爪舵机"],
};

export function esp32BusArm(lang: Lang = "en"): Design {
  let d = newDesign(EXAMPLE_TEXT[lang]["esp32-bus-arm"].title);
  const add = (type: string, x: number, y: number): string => {
    const r = addPart(d, type, { x, y });
    d = r.design;
    return r.partId!;
  };
  const wire = (a: [string, string], b: [string, string]) => {
    d = addWire(d, { part: a[0], pin: a[1] }, { part: b[0], pin: b[1] }).design;
  };
  const cable = (a: [string, string], b: [string, string]) => {
    d = addCable(d, { part: a[0], port: a[1] }, { part: b[0], port: b[1] }).design;
  };

  // Left to right: the ESP32, the adapter with the supply below it, then the six servos in two columns.
  const esp = add("esp32-devkitc", 0, 0);
  const bus = add("bus-servo-adapter", 420, 0);
  const supply = add("power-supply-12v-5a", 420, 330);
  const servos = [0, 1, 2, 3, 4, 5].map((n) => add("sts3215", 820 + (n % 2) * 340, Math.floor(n / 2) * 200));
  servos.forEach((id, n) => {
    d = renamePart(d, id, JOINTS[lang][n]);
    // Each servo answers to its own ID on the bus: 1 at the base, 6 at the gripper.
    d = setSetting(d, id, "id", n + 1);
  });

  // The ESP32 runs from its USB port (the default setting). The adapter's
  // jumper stays on A (UART ~ SERVO): the ESP32's second serial port sends on
  // GPIO17 to the adapter's TX and receives on GPIO16 from its RX, which the
  // adapter gives at 3.3 V; grounds joined.
  wire([esp, "gpio17"], [bus, "tx"]);
  wire([esp, "gpio16"], [bus, "rx"]);
  wire([esp, "gnd1"], [bus, "gnd"]);

  // Servo power: the 12 V supply's barrel plug goes in the adapter's DC jack,
  // the same input as DC+ and DC−, and the adapter passes it to its sockets.
  // Six of these servos on one 12 V supply of 5 A or more is what the
  // SO-ARM100's makers specify for the arm (R157).
  wire([supply, "plus"], [bus, "dc-plus"]);
  wire([supply, "minus"], [bus, "dc-minus"]);

  // One chain from the adapter's first socket: each servo's second socket
  // carries power and the bus on to the next.
  cable([bus, "servo1"], [servos[0], "bus1"]);
  for (let n = 1; n < servos.length; n++) cable([servos[n - 1], "bus2"], [servos[n], "bus1"]);

  return d;
}
