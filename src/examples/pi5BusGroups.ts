// A Raspberry Pi 5 driving STS3215 bus servos in groups of at most six, each
// group one chain on its own bus servo adapter, its own 12 V 5 A supply and
// its own serial port of the Pi (rulings R163, R172): the wiring the
// twenty-servo humanoid and the robot dog, two-armed and G2 examples share.

import { addCable, addPart, addWire, renamePart, setSetting } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import type { Lang } from "../i18n/lang";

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

/**
 * `joints`: each servo's joint name by bus ID 1 up; `groups`: each group's name (at most four: the Pi 5
 * has four usable serial ports). `piY`: where the Pi sits beside the groups, a height at which every
 * wire has a run of its own (routing.examples.test.ts).
 */
export function pi5BusGroups(title: string, lang: Lang, joints: string[], groups: string[], piY: number): Design {
  if (groups.length > PORTS.length || joints.length > groups.length * PER_SUPPLY) throw new Error("pi5BusGroups: too many servos for the ports");
  let d = newDesign(title);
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
  const pi = add("raspberry-pi-5", 0, piY);

  PORTS.slice(0, groups.length).forEach((port, g) => {
    const top = g * GROUP_HEIGHT;
    const group = groups[g];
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
    const ids = joints.slice(first, first + PER_SUPPLY).map((joint, n) => {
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
