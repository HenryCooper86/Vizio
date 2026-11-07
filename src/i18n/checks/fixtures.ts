// Test helper: small designs that raise the warnings' branches, for checking
// the Chinese against the English end to end. Each names the rule it is for
// and a phrase its English must contain, so a fixture that stops reaching
// its branch fails instead of passing quietly. Rules 1–5 are here; rules 6–9
// add theirs to RULE_FIXTURES in the same shape.

import { builder } from "../../checks/testing";
import {
  TEST_12V_SUPPLY_1A,
  TEST_BENCH_SUPPLY,
  TEST_GMSL_CAMERA_600,
  TEST_5V_LOAD,
} from "../../checks/testing";
import type { RuleId } from "../../checks/types";
import type { Design } from "../../design/types";
import type { PartDef } from "../../parts/types";

export type RuleFixture = {
  name: string;
  rule: RuleId;
  /** A phrase one of the rule's English warnings contains (what, why or fix). */
  says: string;
  /** Test parts the design uses, set with setTestParts while it is built and checked. */
  testParts?: PartDef[];
  build(): Design;
};

type B = ReturnType<typeof builder>;
const make = (f: (b: B) => void) => () => {
  const b = builder();
  f(b);
  return b.design;
};

/** An ESP32 and a bus servo adapter with `count` servos chained on it, on `supply`. */
const servoChain = (count: number, supply: string) =>
  make((b) => {
    const esp = b.add("esp32-devkitc");
    const adapter = b.add("bus-servo-adapter");
    const bat = b.add(supply);
    b.wire([esp, "gpio1"], [adapter, "tx"]);
    b.wire([esp, "gpio3"], [adapter, "rx"]);
    b.wire([esp, "gnd1"], [adapter, "gnd"]);
    b.wire([bat, "plus"], [adapter, "dc-plus"]);
    b.wire([bat, "minus"], [adapter, "dc-minus"]);
    let from: [string, string] = [adapter, "servo1"];
    for (let i = 0; i < count; i++) {
      const s = b.add("sts3215");
      const last = i === count - 1 && count > 1;
      b.cable(from, [s, last ? "bus2" : "bus1"]);
      from = [s, "bus2"];
    }
  });

/** The RDK S100 with its camera expansion board mounted, and D457s on GMSL 1… */
const gmsl = (cameras: number, extra?: (b: B, board: string) => void) =>
  make((b) => {
    const s100 = b.add("rdk-s100");
    const board = b.add("rdk-s100-camera-board");
    b.cable([board, "j25"], [s100, "j25"]);
    for (let n = 1; n <= cameras; n++) {
      const cam = b.add("realsense-d457");
      b.cable([cam, "gmsl"], [board, `gmsl${n}`]);
    }
    extra?.(b, board);
  });

export const RULE_FIXTURES: RuleFixture[] = [
  // Rule 1: motor-on-pin.
  {
    name: "a motor on a board io pin",
    rule: "motor-on-pin",
    says: "far too little for a motor",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const motor = b.add("tt-gear-motor");
      b.wire([motor, "m1"], [uno, "d5"]);
    }),
  },
  {
    name: "a motor on a board's own 5V",
    rule: "motor-on-pin",
    says: "far more than the board can supply",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const motor = b.add("tt-gear-motor");
      b.wire([motor, "m1"], [uno, "5v"]);
    }),
  },
  {
    name: "a motor on a board rail fed from outside",
    rule: "motor-on-pin",
    says: "all from LM2596 buck converter's OUT+",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3", { usb: false });
      const buck = b.add("lm2596");
      const pack = b.add("aa-pack-6");
      const motor = b.add("tt-gear-motor");
      b.wire([pack, "plus"], [buck, "in_plus"]);
      b.wire([pack, "minus"], [buck, "in_minus"]);
      b.wire([buck, "out_plus"], [uno, "5v"]);
      b.wire([buck, "out_minus"], [uno, "gnd1"]);
      b.wire([motor, "m1"], [uno, "5v"]);
    }),
  },
  {
    name: "a driver's motor output on a board io pin",
    rule: "motor-on-pin",
    says: "to control the motor",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const drv = b.add("l298n");
      b.wire([drv, "out1"], [uno, "d5"]);
    }),
  },
  {
    name: "a driver's motor output on a servo's signal input",
    rule: "motor-on-pin",
    says: "from a board pin",
    build: make((b) => {
      const drv = b.add("l298n");
      const servo = b.add("sg90");
      b.wire([drv, "out1"], [servo, "signal"]);
    }),
  },

  // Rule 2: voltage-mismatch.
  {
    name: "a 5 V output into one 3.3 V pin",
    rule: "voltage-mismatch",
    says: "→ HV1 and LV1 →",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const hc = b.add("hc-sr04");
      const esp = b.add("esp32-devkitc");
      b.wire([hc, "vcc"], [uno, "5v"]);
      b.wire([hc, "gnd"], [uno, "gnd1"]);
      b.wire([hc, "echo"], [esp, "gpio23"]);
    }),
  },
  {
    name: "a 5 V output into a firm and an estimated victim",
    rule: "voltage-mismatch",
    says: "which may not.",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const hc = b.add("hc-sr04");
      const esp = b.add("esp32-devkitc");
      const mod = b.add("rdk-x3-module", { io: "1.8" });
      b.wire([hc, "vcc"], [uno, "5v"]);
      b.wire([hc, "gnd"], [uno, "gnd1"]);
      b.wire([hc, "echo"], [esp, "gpio23"]);
      b.wire([hc, "echo"], [mod, "pin11"]);
    }),
  },
  {
    name: "a 5 V output into two 3.3 V pins",
    rule: "voltage-mismatch",
    says: "HV1 and HV2",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const hc = b.add("hc-sr04");
      const esp = b.add("esp32-devkitc");
      b.wire([hc, "vcc"], [uno, "5v"]);
      b.wire([hc, "gnd"], [uno, "gnd1"]);
      b.wire([hc, "echo"], [esp, "gpio23"]);
      b.wire([hc, "echo"], [esp, "gpio22"]);
    }),
  },
  {
    name: "board to board: one other board",
    rule: "voltage-mismatch",
    says: "Either pin",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const esp = b.add("esp32-devkitc");
      b.wire([uno, "d1"], [esp, "gpio3"]);
    }),
  },
  {
    name: "board to board: two other boards",
    rule: "voltage-mismatch",
    says: "both boards",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const esp = b.add("esp32-devkitc");
      const pi = b.add("raspberry-pi-5");
      b.wire([uno, "d1"], [esp, "gpio3"]);
      b.wire([uno, "d1"], [pi, "pin10"]);
    }),
  },
  {
    name: "board to board: a firm and an estimated board",
    rule: "voltage-mismatch",
    says: "may not",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const esp = b.add("esp32-devkitc");
      const mod = b.add("rdk-x3-module", { io: "1.8" });
      b.wire([uno, "d1"], [esp, "gpio3"]);
      b.wire([uno, "d1"], [mod, "pin11"]);
    }),
  },
  {
    name: "board to board: three other boards, one channel per pin",
    rule: "voltage-mismatch",
    says: "one channel per pin",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const ids = ["esp32-devkitc", "raspberry-pi-5", "rdk-x5"].map((t) => b.add(t));
      b.wire([uno, "d1"], [ids[0], "gpio3"]);
      b.wire([uno, "d1"], [ids[1], "pin10"]);
      b.wire([uno, "d1"], [ids[2], "pin10"]);
    }),
  },
  {
    name: "board to board: four other boards, two named and a count",
    rule: "voltage-mismatch",
    says: "2 other boards",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const ids = ["esp32-devkitc", "raspberry-pi-5", "rdk-x5", "rdk-x3"].map((t) => b.add(t));
      b.wire([uno, "d1"], [ids[0], "gpio3"]);
      for (const id of ids.slice(1)) b.wire([uno, "d1"], [id, "pin10"]);
    }),
  },
  {
    name: "victims at two levels with long pin names: the short form",
    rule: "voltage-mismatch",
    says: "LV on that level",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const esp = b.add("esp32-devkitc");
      const esp2 = b.add("esp32-devkitc");
      const mod = b.add("rdk-x3-module", { io: "1.8" });
      b.wire([uno, "d1"], [esp, "gpio36"]);
      b.wire([uno, "d1"], [esp2, "gpio39"]);
      b.wire([uno, "d1"], [mod, "pin3"]);
    }),
  },

  // Rule 3: power-wrong-place.
  {
    name: "a LiPo's + on its own −",
    rule: "power-wrong-place",
    says: "short circuit",
    build: make((b) => {
      const lipo = b.add("lipo-2s");
      b.wire([lipo, "plus"], [lipo, "minus"]);
    }),
  },
  {
    name: "a battery on a board signal pin",
    rule: "power-wrong-place",
    says: "a signal pin.",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const pack = b.add("aa-pack-4");
      b.wire([pack, "plus"], [uno, "d3"]);
      b.wire([pack, "minus"], [uno, "gnd1"]);
    }),
  },
  {
    name: "a battery on two board signal pins",
    rule: "power-wrong-place",
    says: "which are signal pins",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const pack = b.add("aa-pack-4");
      b.wire([pack, "plus"], [uno, "d3"]);
      b.wire([pack, "plus"], [uno, "d4"]);
      b.wire([pack, "minus"], [uno, "gnd1"]);
    }),
  },
  {
    name: "a battery on a servo's signal input",
    rule: "power-wrong-place",
    says: "Move this wire from Signal to V+",
    build: make((b) => {
      const servo = b.add("sg90");
      const pack = b.add("aa-pack-4");
      b.wire([pack, "plus"], [servo, "signal"]);
    }),
  },
  {
    name: "a battery on the Uno's AREF",
    rule: "power-wrong-place",
    says: "a pin the board uses itself",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const pack = b.add("aa-pack-6");
      b.wire([pack, "plus"], [uno, "aref"]);
      b.wire([pack, "minus"], [uno, "gnd1"]);
    }),
  },
  {
    name: "a battery on a pin a switch leaves unconnected",
    rule: "power-wrong-place",
    says: "leaves unconnected",
    build: make((b) => {
      const s100 = b.add("rdk-s100");
      const pack = b.add("aa-pack-4");
      b.wire([pack, "plus"], [s100, "pin8"]);
    }),
  },
  {
    name: "a 2S LiPo on the Uno's 5V",
    rule: "power-wrong-place",
    says: "which takes at most",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const lipo = b.add("lipo-2s");
      b.wire([lipo, "plus"], [uno, "5v"]);
      b.wire([lipo, "minus"], [uno, "gnd1"]);
    }),
  },
  {
    name: "a 2S LiPo on a sensor's VCC: the buck fix",
    rule: "power-wrong-place",
    says: "Put the LM2596 buck converter between them",
    build: make((b) => {
      const hc = b.add("hc-sr04");
      const lipo = b.add("lipo-2s");
      b.wire([lipo, "plus"], [hc, "vcc"]);
    }),
  },
  {
    name: "a 2S LiPo on two sensors' VCC",
    rule: "power-wrong-place",
    says: "which can't take that much",
    build: make((b) => {
      const hc = b.add("hc-sr04");
      const hc2 = b.add("hc-sr04");
      const lipo = b.add("lipo-2s");
      b.wire([lipo, "plus"], [hc, "vcc"]);
      b.wire([lipo, "plus"], [hc2, "vcc"]);
    }),
  },
  {
    name: "two different power sources tied together",
    rule: "power-wrong-place",
    says: "Two power sources are tied together",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const pack = b.add("aa-pack-4", { cells: "nimh" });
      b.wire([pack, "plus"], [uno, "5v"]);
      b.wire([pack, "minus"], [uno, "gnd1"]);
    }),
  },
  {
    name: "four tied sources: two named and a count",
    rule: "power-wrong-place",
    says: "2 others",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const pack = b.add("aa-pack-4", { cells: "nimh" });
      const pico = b.add("pi-pico-2");
      const uno2 = b.add("arduino-uno-r3");
      b.wire([pack, "plus"], [uno, "5v"]);
      b.wire([pico, "pin36"], [uno, "5v"]);
      b.wire([uno2, "3v3"], [uno, "5v"]);
    }),
  },
  {
    name: "two sources joined through a cable",
    rule: "power-wrong-place",
    says: "the cable out of",
    build: make((b) => {
      const x5 = b.add("rdk-x5", { usb: false });
      const psu = b.add("rdk-x5-power-adapter");
      const pack = b.add("aa-pack-4", { cells: "nimh" });
      b.cable([psu, "usb"], [x5, "usb"]);
      b.wire([pack, "plus"], [x5, "pin2"]);
      b.wire([pack, "minus"], [x5, "pin6"]);
    }),
  },
  {
    name: "a VIN-fed Uno with an outside supply on its 5V",
    rule: "power-wrong-place",
    says: "pushes current back into its regulator",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3", { usb: false });
      const pack = b.add("aa-pack-6");
      const buck = b.add("lm2596", { outVolts: 5 });
      const lipo = b.add("lipo-2s");
      b.wire([pack, "plus"], [uno, "vin"]);
      b.wire([pack, "minus"], [uno, "gnd1"]);
      b.wire([lipo, "plus"], [buck, "in_plus"]);
      b.wire([lipo, "minus"], [buck, "in_minus"]);
      b.wire([buck, "out_plus"], [uno, "5v"]);
      b.wire([buck, "out_minus"], [uno, "gnd2"]);
    }),
  },
  {
    name: "an X3 Module with U112 fitted on its own supply",
    rule: "power-wrong-place",
    says: "while it runs from its own supply",
    build: make((b) => {
      b.add("rdk-x3-module", { u112: true });
    }),
  },
  {
    name: "an X3 Module with U112 fitted and a supply on DC+",
    rule: "power-wrong-place",
    says: "while it runs from DC+",
    testParts: [TEST_BENCH_SUPPLY],
    build: make((b) => {
      const mod = b.add("rdk-x3-module", { supply: false, u112: true });
      const bench = b.add("test-bench-supply");
      b.wire([bench, "plus"], [mod, "dc-12v"]);
      b.wire([bench, "minus"], [mod, "dc-gnd"]);
    }),
  },
  {
    name: "an X3 Module on DC+ with U112 fitted and a supply on its 5V",
    rule: "power-wrong-place",
    says: "to take the U112 jumper off while DC+ is in use",
    testParts: [TEST_BENCH_SUPPLY],
    build: make((b) => {
      const mod = b.add("rdk-x3-module", { supply: false, u112: true });
      const bench = b.add("test-bench-supply");
      const pack = b.add("aa-pack-6");
      const buck = b.add("lm2596", { outVolts: 5 });
      b.wire([bench, "plus"], [mod, "dc-12v"]);
      b.wire([bench, "minus"], [mod, "dc-gnd"]);
      b.wire([pack, "plus"], [buck, "in_plus"]);
      b.wire([pack, "minus"], [buck, "in_minus"]);
      b.wire([buck, "out_plus"], [mod, "pin2"]);
      b.wire([buck, "out_minus"], [mod, "pin6"]);
    }),
  },
  {
    name: "a 4×AA pack on VIN: may be too low, batteries that fit",
    rule: "power-wrong-place",
    says: "may be too low",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3", { usb: false });
      const pack = b.add("aa-pack-4");
      b.wire([pack, "plus"], [uno, "vin"]);
      b.wire([pack, "minus"], [uno, "gnd1"]);
    }),
  },
  {
    name: "a sensor on 3.3 V: a supply already in the design",
    rule: "power-wrong-place",
    says: "Move this wire to ESP32 DevKitC's 5V",
    build: make((b) => {
      const esp = b.add("esp32-devkitc");
      const hc = b.add("hc-sr04");
      b.wire([hc, "vcc"], [esp, "3v3"]);
    }),
  },
  {
    name: "a level shifter with its rails swapped",
    rule: "power-wrong-place",
    says: "they're swapped",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const esp = b.add("esp32-devkitc");
      const ls = b.add("level-shifter-bss138");
      b.wire([ls, "lv"], [uno, "5v"]);
      b.wire([ls, "hv"], [esp, "3v3"]);
      b.wire([ls, "gnd1"], [uno, "gnd1"]);
      b.wire([esp, "gnd1"], [uno, "gnd2"]);
    }),
  },

  // Rule 4: too-much-current.
  {
    name: "one SG90 on the USB-powered Uno's 5V",
    rule: "too-much-current",
    says: "when it stalls",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const servo = b.add("sg90");
      b.wire([servo, "vplus"], [uno, "5v"]);
      b.wire([servo, "gnd"], [uno, "gnd1"]);
    }),
  },
  {
    name: "two SG90s on a 4×AA pack: a second pack",
    rule: "too-much-current",
    says: "from a second 4×AA battery pack",
    build: make((b) => {
      const pack = b.add("aa-pack-4");
      for (let i = 0; i < 2; i++) b.wire([b.add("sg90"), "vplus"], [pack, "plus"]);
    }),
  },
  {
    name: "three SG90s on the Uno's 5V: a count of parts",
    rule: "too-much-current",
    says: "3 parts on",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      for (let i = 0; i < 3; i++) b.wire([b.add("sg90"), "vplus"], [uno, "5v"]);
    }),
  },
  {
    name: "an RDK X3 on an LM2596: a supply of its own",
    rule: "too-much-current",
    says: "own supply that can give at least",
    build: make((b) => {
      const brd = b.add("rdk-x3", { usb: false });
      const buck = b.add("lm2596");
      const bat = b.add("lipo-2s");
      b.wire([bat, "plus"], [buck, "in_plus"]);
      b.wire([bat, "minus"], [buck, "in_minus"]);
      b.wire([buck, "out_plus"], [brd, "pin2"]);
      b.wire([buck, "out_minus"], [brd, "pin6"]);
    }),
  },
  {
    name: "the Uno's 3.3V loads count against its 5V on VIN",
    rule: "too-much-current",
    says: "including what its 3.3V gives out",
    testParts: [TEST_5V_LOAD],
    build: make((b) => {
      const uno = b.add("arduino-uno-r3", { usb: false });
      const pack = b.add("aa-pack-6");
      b.wire([pack, "plus"], [uno, "vin"]);
      b.wire([pack, "minus"], [uno, "gnd1"]);
      const five = b.add(TEST_5V_LOAD.id);
      b.wire([five, "vcc"], [uno, "5v"]);
      b.wire([five, "gnd"], [uno, "gnd2"]);
      const three = b.add("tcrt5000");
      b.wire([three, "vcc"], [uno, "3v3"]);
      b.wire([three, "gnd"], [uno, "gnd3"]);
    }),
  },
  {
    name: "three bus servos on a 2S LiPo: the feed fix",
    rule: "too-much-current",
    says: "power through DC+",
    build: servoChain(3, "lipo-2s"),
  },
  {
    name: "one bus servo on a 6×AA pack: the feed fix names a battery",
    rule: "too-much-current",
    says: "to a 2S LiPo battery instead",
    build: servoChain(1, "aa-pack-6"),
  },
  {
    name: "GMSL cameras over the camera board's feed: plug in a supply",
    rule: "too-much-current",
    says: "Plug a 12 V supply into",
    build: gmsl(3),
  },
  {
    name: "GMSL cameras over a small supply in the jack: a bigger one",
    rule: "too-much-current",
    says: "that can give at least",
    testParts: [TEST_12V_SUPPLY_1A],
    build: gmsl(4, (b, board) => {
      const psu = b.add(TEST_12V_SUPPLY_1A.id);
      b.cable([psu, "dc"], [board, "jack"]);
    }),
  },
  {
    name: "a camera over one GMSL socket's limit",
    rule: "too-much-current",
    says: "more than one socket can carry",
    testParts: [TEST_GMSL_CAMERA_600],
    build: gmsl(0, (b, board) => {
      const cam = b.add(TEST_GMSL_CAMERA_600.id);
      b.cable([cam, "gmsl"], [board, "gmsl2"]);
    }),
  },

  // Rule 5: missing-ground.
  {
    name: "two boards share a signal wire but no ground",
    rule: "missing-ground",
    says: "share a signal wire but no ground",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const esp = b.add("esp32-devkitc", { usb: false });
      const pack = b.add("aa-pack-6");
      b.wire([pack, "plus"], [uno, "vin"]);
      b.wire([pack, "minus"], [uno, "gnd1"]);
      b.wire([esp, "5v"], [uno, "5v"]);
      b.wire([esp, "gpio18"], [uno, "d7"]);
    }),
  },
];
