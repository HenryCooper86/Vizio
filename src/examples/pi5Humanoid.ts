// A Raspberry Pi 5 drives twenty bus servos, the Robotis OP3's joint layout,
// in four groups: each group has its own bus servo adapter on one of the Pi's
// serial ports and its own 12 V 5 A supply (rulings R163).

import { addCable, addPart, addWire, renamePart, setSetting } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { EXAMPLE_TEXT } from "../i18n/examples";
import type { Lang } from "../i18n/lang";

// The joints by bus ID, 1 to 20, in the order ROBOTIS numbers the OP3's servos.
const JOINTS: Record<Lang, string[]> = {
  en: [
    "Right shoulder pitch", "Left shoulder pitch", "Right shoulder roll", "Left shoulder roll", "Right elbow", "Left elbow",
    "Right hip yaw", "Left hip yaw", "Right hip roll", "Left hip roll", "Right hip pitch", "Left hip pitch",
    "Right knee", "Left knee", "Right ankle pitch", "Left ankle pitch", "Right ankle roll", "Left ankle roll",
    "Head pan", "Head tilt",
  ],
  zh: [
    "右肩俯仰", "左肩俯仰", "右肩侧摆", "左肩侧摆", "右肘", "左肘",
    "右髋旋转", "左髋旋转", "右髋侧摆", "左髋侧摆", "右髋俯仰", "左髋俯仰",
    "右膝", "左膝", "右踝俯仰", "左踝俯仰", "右踝侧摆", "左踝侧摆",
    "头部旋转", "头部俯仰",
  ],
};

const GROUPS: Record<Lang, string[]> = {
  en: ["Arms", "Hips", "Legs", "Head"],
  zh: ["手臂", "髋部", "腿部", "头部"],
};

const NAMES: Record<Lang, { adapter: (group: string) => string; supply: (group: string) => string; servo: (joint: string) => string }> = {
  en: { adapter: (g) => `${g} adapter`, supply: (g) => `${g} supply`, servo: (j) => `${j} servo` },
  zh: { adapter: (g) => `${g}适配板`, supply: (g) => `${g}电源`, servo: (j) => `${j}舵机` },
};

// One serial port per group. RP1's pin table: UART0 on GPIO14 (pin 8, TX) and
// GPIO15 (pin 10, RX); UART2 on GPIO4 (pin 7) and GPIO5 (pin 29); UART3 on
// GPIO8 (pin 24) and GPIO9 (pin 21); UART4 on GPIO12 (pin 32) and GPIO13
// (pin 33). Each group's ground goes to a GND pin of its own.
const PORTS: { tx: string; rx: string; gnd: string }[] = [
  { tx: "pin8", rx: "pin10", gnd: "pin6" },
  { tx: "pin7", rx: "pin29", gnd: "pin9" },
  { tx: "pin24", rx: "pin21", gnd: "pin20" },
  { tx: "pin32", rx: "pin33", gnd: "pin34" },
];

/** The most servos one 12 V 5 A supply feeds: the SO-ARM100 makers' figure (R157). */
const PER_SUPPLY = 6;
const GROUP_HEIGHT = 640;
const BUS_X = 620;
// Where the Pi sits beside the groups: a height at which every wire has a run of its own (routing.examples.test.ts).
const PI_Y = 768;

export function pi5Humanoid(lang: Lang = "en"): Design {
  let d = newDesign(EXAMPLE_TEXT[lang]["pi5-humanoid"].title);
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

  // The Pi on the left, beside the four groups. It runs from its
  // USB-C power supply (the default setting).
  const pi = add("raspberry-pi-5", 0, PI_Y);

  PORTS.forEach((port, g) => {
    const top = g * GROUP_HEIGHT;
    const group = GROUPS[lang][g];
    const bus = add("bus-servo-adapter", BUS_X, top);
    const supply = add("power-supply-12v-5a", BUS_X, top + 330);
    d = renamePart(d, bus, NAMES[lang].adapter(group));
    d = renamePart(d, supply, NAMES[lang].supply(group));

    // The Pi's TX for this port goes to the adapter's TX and its RX to the
    // adapter's RX, which the adapter gives at 3.3 V; grounds joined. The
    // jumper stays on A (UART ~ SERVO).
    wire([pi, port.tx], [bus, "tx"]);
    wire([pi, port.rx], [bus, "rx"]);
    wire([pi, port.gnd], [bus, "gnd"]);

    // This group's own 12 V supply, through the adapter to its sockets. No
    // group has more than six servos, the most the arm's makers put on one
    // 12 V 5 A supply, and the supplies' 12 V sides are never joined.
    wire([supply, "plus"], [bus, "dc-plus"]);
    wire([supply, "minus"], [bus, "dc-minus"]);

    // One chain from the adapter's first socket, in two rows of three.
    const first = g * PER_SUPPLY;
    const ids = JOINTS[lang].slice(first, first + PER_SUPPLY).map((joint, n) => {
      const id = add("sts3215", BUS_X + 400 + (n % 3) * 340, top + Math.floor(n / 3) * 200);
      d = renamePart(d, id, NAMES[lang].servo(joint));
      d = setSetting(d, id, "id", first + n + 1);
      return id;
    });
    cable([bus, "servo1"], [ids[0], "bus1"]);
    for (let n = 1; n < ids.length; n++) cable([ids[n - 1], "bus2"], [ids[n], "bus1"]);
  });

  return d;
}
