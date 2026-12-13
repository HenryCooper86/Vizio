// The twelve "Find the fault" challenges, as data: one small robot each, wired
// correctly except for one fault that one check finds, and the reference fix,
// a few edits through the design commands. Built the way the examples are
// (src/examples/) and the overview's mistakes are (src/welcome/demo.ts):
// ordinary parts, ordinary edits, and whatever the checks say is what runChecks
// returns. Nothing here writes a warning's words.

import {
  addCable,
  addPart,
  addWire,
  deleteCable,
  deleteWire,
  movePart,
  renamePart,
  setSetting,
} from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design, PinRef } from "../design/types";
import type { RuleId } from "../checks/types";
import type { Lang } from "../i18n/lang";
import { challengeText } from "../i18n/challenges";
import { partBox } from "../ui/layout";
import { CHALLENGE_IDS, type ChallengeId } from "./ids";

export type ChallengeDef = {
  id: ChallengeId;
  /** The check that finds the fault. */
  rule: RuleId;
  /** A fresh copy of the robot, fault and all (new ids each time), named in `lang`. */
  build(lang: Lang): Design;
  /** The reference fix: the edits that mend a copy of the robot. */
  fix(d: Design): Design;
};

type Pair<T> = readonly [en: T, zh: T];
type Setting = Record<string, boolean | number | string>;
type Spec = { key: string; type: string; settings?: Setting; name?: Pair<string> };
/** Pins are named `key.pin`; parts by the key given to them in the columns. */
type Wiring = readonly (readonly [string, string])[];

const COLUMN_GAP = 170; // room for wires between columns
const ROW_GAP = 90;

/**
 * Lays the parts out in columns, left to right, each column top to bottom,
 * and wires them. A part's size is its own box, so nothing overlaps whatever
 * the part.
 */
function robot(lang: Lang, name: string, columns: Spec[][], wires: Wiring): Design {
  let d = newDesign(name);
  const ids = new Map<string, string>();
  columns.forEach((col, c) =>
    col.forEach((s) => {
      const r = addPart(d, s.type, { x: 0, y: 0 });
      d = r.design;
      const id = r.partId!;
      for (const [k, v] of Object.entries(s.settings ?? {})) d = setSetting(d, id, k, v);
      if (s.name) d = renamePart(d, id, s.name[lang === "zh" ? 1 : 0]);
      ids.set(s.key, id);
    }),
  );
  let x = 0;
  columns.forEach((col, c) => {
    let y = 0;
    let widest = 0;
    for (const s of col) {
      const id = ids.get(s.key)!;
      d = movePart(d, id, { x, y });
      const box = partBox(d.parts.find((p) => p.id === id)!);
      y += box.height + ROW_GAP;
      widest = Math.max(widest, box.width);
    }
    x += widest + COLUMN_GAP;
  });
  const at = (s: string): PinRef => {
    const [key, pin] = s.split(".");
    return { part: ids.get(key)!, pin };
  };
  for (const [a, b] of wires) d = addWire(d, at(a), at(b)).design;
  return d;
}

// Editing helpers for the fixes: parts are found by type (and which of its
// kind, in the order placed), so a fix works on any copy of the robot.
const partOf = (d: Design, type: string, n = 0): string => {
  const p = d.parts.filter((x) => x.type === type)[n];
  if (!p) throw new Error(`no ${type} #${n}`);
  return p.id;
};
const pin = (d: Design, type: string, pinId: string, n = 0): PinRef => ({ part: partOf(d, type, n), pin: pinId });
const same = (a: PinRef, b: PinRef) => a.part === b.part && a.pin === b.pin;
const unwire = (d: Design, a: PinRef, b: PinRef): Design => {
  const w = d.wires.find((x) => (same(x.a, a) && same(x.b, b)) || (same(x.a, b) && same(x.b, a)));
  return w ? deleteWire(d, w.id) : d;
};
const wire = (d: Design, a: PinRef, b: PinRef): Design => addWire(d, a, b).design;
const fixPlace = (d: Design, type: string, at: { x: number; y: number }): { d: Design; id: string } => {
  const r = addPart(d, type, at);
  return { d: r.design, id: r.partId! };
};
/** Just right of everything placed, where a part added by a fix can go. */
const freeSpot = (d: Design): { x: number; y: number } => {
  let x = 0;
  for (const p of d.parts) x = Math.max(x, p.x + partBox(p).width);
  return { x: x + COLUMN_GAP, y: 0 };
};

const LEFT: Pair<string> = ["Left motor", "左电机"];
const RIGHT: Pair<string> = ["Right motor", "右电机"];

const named = (lang: Lang, id: ChallengeId) => challengeText(lang).challenges[id].title;

export const CHALLENGES: ChallengeDef[] = [
  // 1. A sensor with one signal wire left out: rule 7, unfinished.
  {
    id: "ping",
    rule: "unfinished",
    build: (lang) =>
      robot(lang, named(lang, "ping"), [
        [{ key: "sensor", type: "hc-sr04" }],
        [{ key: "uno", type: "arduino-uno-r3" }],
      ], [
        ["sensor.vcc", "uno.5v"],
        ["sensor.gnd", "uno.gnd1"],
        ["sensor.trig", "uno.d11"],
      ]),
    fix: (d) => wire(d, pin(d, "hc-sr04", "echo"), pin(d, "arduino-uno-r3", "d12")),
  },

  // 2. Two sensors' echo outputs on one board pin: rule 6, outputs-fighting.
  {
    id: "double-echo",
    rule: "outputs-fighting",
    build: (lang) =>
      robot(lang, named(lang, "double-echo"), [
        [
          { key: "front", type: "hc-sr04", name: ["Front sensor", "前方传感器"] },
          { key: "back", type: "hc-sr04", name: ["Back sensor", "后方传感器"] },
        ],
        [{ key: "uno", type: "arduino-uno-r3" }],
      ], [
        ["front.vcc", "uno.5v"],
        ["front.gnd", "uno.gnd1"],
        ["front.trig", "uno.d9"],
        ["front.echo", "uno.d10"],
        ["back.vcc", "uno.5v"],
        ["back.gnd", "uno.gnd2"],
        ["back.trig", "uno.d11"],
        ["back.echo", "uno.d10"],
      ]),
    fix: (d) => wire(unwire(d, pin(d, "hc-sr04", "echo", 1), pin(d, "arduino-uno-r3", "d10")), pin(d, "hc-sr04", "echo", 1), pin(d, "arduino-uno-r3", "d12")),
  },

  // 3. A motor lead on a board pin instead of the driver's output: rule 1, motor-on-pin.
  {
    id: "two-motors",
    rule: "motor-on-pin",
    build: (lang) =>
      robot(lang, named(lang, "two-motors"), [
        [{ key: "pack", type: "aa-pack-6" }],
        [{ key: "uno", type: "arduino-uno-r3", settings: { usb: false } }],
        [{ key: "driver", type: "l298n" }],
        [
          { key: "left", type: "tt-gear-motor", name: LEFT },
          { key: "right", type: "tt-gear-motor", name: RIGHT },
        ],
      ], [
        ["pack.plus", "driver.vs"],
        ["pack.plus", "uno.vin"],
        ["pack.minus", "driver.gnd"],
        ["pack.minus", "uno.gnd1"],
        ["uno.d4", "driver.in1"],
        ["uno.d5", "driver.in2"],
        ["uno.d6", "driver.in3"],
        ["uno.d7", "driver.in4"],
        ["driver.out1", "left.m1"],
        ["driver.out2", "left.m2"],
        ["driver.out3", "right.m1"],
        ["right.m2", "uno.d9"],
      ]),
    fix: (d) =>
      wire(unwire(d, pin(d, "tt-gear-motor", "m2", 1), pin(d, "arduino-uno-r3", "d9")), pin(d, "tt-gear-motor", "m2", 1), pin(d, "l298n", "out4")),
  },

  // 4. A button with both wires on legs that are joined inside: rule 11, switch-same-side.
  {
    id: "bump-button",
    rule: "switch-same-side",
    build: (lang) =>
      robot(lang, named(lang, "bump-button"), [
        [{ key: "button", type: "push-button-6mm" }, { key: "buzzer", type: "buzzer-ky006" }],
        [{ key: "uno", type: "arduino-uno-r3" }],
      ], [
        ["button.p1", "uno.d2"],
        ["button.p2", "uno.gnd1"],
        ["buzzer.s", "uno.d8"],
        ["buzzer.gnd", "uno.gnd2"],
      ]),
    fix: (d) => wire(unwire(d, pin(d, "push-button-6mm", "p2"), pin(d, "arduino-uno-r3", "gnd1")), pin(d, "push-button-6mm", "p3"), pin(d, "arduino-uno-r3", "gnd1")),
  },

  // 5. Two parts share a signal wire but not a ground: rule 5, missing-ground.
  {
    id: "separate-batteries",
    rule: "missing-ground",
    build: (lang) =>
      robot(lang, named(lang, "separate-batteries"), [
        [{ key: "pack", type: "aa-pack-6" }],
        [
          { key: "driver", type: "l298n" },
          { key: "left", type: "tt-gear-motor", name: LEFT },
          { key: "right", type: "tt-gear-motor", name: RIGHT },
        ],
        [{ key: "uno", type: "arduino-uno-r3" }],
      ], [
        ["pack.plus", "driver.vs"],
        ["pack.minus", "driver.gnd"],
        ["driver.out1", "left.m1"],
        ["driver.out2", "left.m2"],
        ["driver.out3", "right.m1"],
        ["driver.out4", "right.m2"],
        ["uno.d4", "driver.in1"],
        ["uno.d5", "driver.in2"],
        ["uno.d6", "driver.in3"],
        ["uno.d7", "driver.in4"],
      ]),
    fix: (d) => wire(d, pin(d, "aa-pack-6", "minus"), pin(d, "arduino-uno-r3", "gnd1")),
  },

  // 6. A 9 V pack on the 5V pin instead of VIN: rule 3, power-wrong-place.
  {
    id: "nine-volts",
    rule: "power-wrong-place",
    build: (lang) =>
      robot(lang, named(lang, "nine-volts"), [
        [{ key: "pack", type: "aa-pack-6" }],
        [{ key: "uno", type: "arduino-uno-r3", settings: { usb: false } }],
        [{ key: "sensor", type: "hc-sr04" }],
      ], [
        ["pack.plus", "uno.5v"],
        ["pack.minus", "uno.gnd1"],
        ["sensor.vcc", "uno.5v"],
        ["sensor.gnd", "uno.gnd2"],
        ["sensor.trig", "uno.d11"],
        ["sensor.echo", "uno.d12"],
      ]),
    fix: (d) => wire(unwire(d, pin(d, "aa-pack-6", "plus"), pin(d, "arduino-uno-r3", "5v")), pin(d, "aa-pack-6", "plus"), pin(d, "arduino-uno-r3", "vin")),
  },

  // 7. A limit switch whose normally closed leg is on 5V while COM is ground: rule 12, switch-short.
  {
    id: "bumper-switch",
    rule: "switch-short",
    build: (lang) =>
      robot(lang, named(lang, "bumper-switch"), [
        [{ key: "switch", type: "limit-switch" }],
        [{ key: "uno", type: "arduino-uno-r3" }],
      ], [
        ["switch.com", "uno.gnd1"],
        ["switch.no", "uno.d2"],
        ["switch.nc", "uno.5v"],
      ]),
    fix: (d) => unwire(d, pin(d, "limit-switch", "nc"), pin(d, "arduino-uno-r3", "5v")),
  },

  // 8. A small flight battery under a car: rule 10, short-runtime.
  {
    id: "small-flight-battery",
    rule: "short-runtime",
    build: (lang) =>
      robot(lang, named(lang, "small-flight-battery"), [
        [{ key: "lipo", type: "lipo-2s", settings: { capacityMah: 250 } }],
        [{ key: "uno", type: "arduino-uno-r3", settings: { usb: false } }],
        [{ key: "driver", type: "l298n" }],
        [
          { key: "left", type: "tt-gear-motor", name: LEFT },
          { key: "right", type: "tt-gear-motor", name: RIGHT },
        ],
      ], [
        ["lipo.plus", "driver.vs"],
        ["lipo.minus", "driver.gnd"],
        ["lipo.plus", "uno.vin"],
        ["lipo.minus", "uno.gnd1"],
        ["uno.d4", "driver.in1"],
        ["uno.d5", "driver.in2"],
        ["uno.d6", "driver.in3"],
        ["uno.d7", "driver.in4"],
        ["driver.out1", "left.m1"],
        ["driver.out2", "left.m2"],
        ["driver.out3", "right.m1"],
        ["driver.out4", "right.m2"],
      ]),
    fix: (d) => setSetting(d, partOf(d, "lipo-2s"), "capacityMah", 2200),
  },

  // 9. A PWM wire to an enable pin whose jumper is still fitted: rule 8, pin-capability.
  {
    id: "full-speed",
    rule: "pin-capability",
    build: (lang) =>
      robot(lang, named(lang, "full-speed"), [
        [{ key: "pack", type: "aa-pack-6" }],
        [{ key: "uno", type: "arduino-uno-r3", settings: { usb: false } }],
        [{ key: "driver", type: "l298n" }],
        [
          { key: "left", type: "tt-gear-motor", name: LEFT },
          { key: "right", type: "tt-gear-motor", name: RIGHT },
        ],
      ], [
        ["pack.plus", "driver.vs"],
        ["pack.plus", "uno.vin"],
        ["pack.minus", "driver.gnd"],
        ["pack.minus", "uno.gnd1"],
        ["uno.d9", "driver.ena"],
        ["uno.d10", "driver.enb"],
        ["uno.d4", "driver.in1"],
        ["uno.d5", "driver.in2"],
        ["uno.d6", "driver.in3"],
        ["uno.d7", "driver.in4"],
        ["driver.out1", "left.m1"],
        ["driver.out2", "left.m2"],
        ["driver.out3", "right.m1"],
        ["driver.out4", "right.m2"],
      ]),
    fix: (d) => setSetting(d, partOf(d, "l298n"), "enJumpers", false),
  },

  // 10. A 3.3 V board into a driver whose logic runs on 5 V: rule 2, voltage-mismatch.
  {
    id: "esp-motor-driver",
    rule: "voltage-mismatch",
    build: (lang) =>
      robot(lang, named(lang, "esp-motor-driver"), [
        [{ key: "lipo", type: "lipo-2s" }],
        [{ key: "esp", type: "esp32-devkitc" }],
        [{ key: "driver", type: "tb6612fng" }],
        [
          { key: "left", type: "tt-gear-motor", name: LEFT },
          { key: "right", type: "tt-gear-motor", name: RIGHT },
        ],
      ], [
        ["lipo.plus", "driver.vm"],
        ["lipo.minus", "driver.gnd1"],
        ["driver.vcc", "esp.5v"],
        ["driver.gnd2", "esp.gnd1"],
        ["esp.gpio4", "driver.stby"],
        ["esp.gpio18", "driver.ain1"],
        ["esp.gpio19", "driver.ain2"],
        ["esp.gpio21", "driver.pwma"],
        ["esp.gpio22", "driver.bin1"],
        ["esp.gpio23", "driver.bin2"],
        ["esp.gpio25", "driver.pwmb"],
        ["driver.ao1", "left.m1"],
        ["driver.ao2", "left.m2"],
        ["driver.bo1", "right.m1"],
        ["driver.bo2", "right.m2"],
      ]),
    fix: (d) => wire(unwire(d, pin(d, "tb6612fng", "vcc"), pin(d, "esp32-devkitc", "5v")), pin(d, "tb6612fng", "vcc"), pin(d, "esp32-devkitc", "3v3")),
  },

  // 11. A servo on the board's own 5V: rule 4, too-much-current.
  {
    id: "gripper",
    rule: "too-much-current",
    build: (lang) =>
      robot(lang, named(lang, "gripper"), [
        [{ key: "servo", type: "sg90" }],
        [{ key: "uno", type: "arduino-uno-r3" }],
      ], [
        ["servo.vplus", "uno.5v"],
        ["servo.gnd", "uno.gnd1"],
        ["servo.signal", "uno.d9"],
      ]),
    fix: (d) => {
      const spot = freeSpot(d);
      const added = fixPlace(d, "aa-pack-4", spot);
      const servo = pin(added.d, "sg90", "vplus");
      const out = wire(unwire(added.d, servo, pin(added.d, "arduino-uno-r3", "5v")), servo, { part: added.id, pin: "plus" });
      return wire(out, { part: added.id, pin: "minus" }, pin(out, "arduino-uno-r3", "gnd2"));
    },
  },

  // 12. A camera cable to a socket it does not fit: rule 9, plug-fit.
  {
    id: "camera-cable",
    rule: "plug-fit",
    build: (lang) => {
      let d = robot(lang, named(lang, "camera-cable"), [
        [{ key: "cam", type: "pi-camera-module-3" }],
        [{ key: "x3", type: "rdk-x3" }],
      ], []);
      d = addCable(d, { part: partOf(d, "pi-camera-module-3"), port: "cam" }, { part: partOf(d, "rdk-x3"), port: "cam" }).design;
      return d;
    },
    fix: (d) => {
      const cam = partOf(d, "pi-camera-module-3");
      const x3 = partOf(d, "rdk-x3");
      let out = d;
      for (const c of d.cables) out = deleteCable(out, c.id);
      const adapter = fixPlace(out, "rdk-x3-camera-adapter", { ...freeSpot(out), y: 300 });
      out = adapter.d;
      out = addCable(out, { part: cam, port: "cam" }, { part: adapter.id, port: "csi15" }).design;
      return addCable(out, { part: adapter.id, port: "csi24" }, { part: x3, port: "cam" }).design;
    },
  },
];

export function challengeDef(id: ChallengeId): ChallengeDef {
  return CHALLENGES.find((c) => c.id === id)!;
}

export const CHALLENGE_ORDER: readonly ChallengeId[] = CHALLENGE_IDS;
