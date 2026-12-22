// Test helper: small designs that raise the warnings' branches, for checking
// the Chinese against the English end to end. Each names the rule it is for
// and a phrase its English must contain, so a fixture that stops reaching
// its branch fails instead of passing quietly.

import { builder } from "../../checks/testing";
import {
  TEST_12V_SUPPLY_1A,
  TEST_BENCH_SUPPLY,
  TEST_BOARD,
  TEST_CAMERA,
  TEST_GMSL_CAMERA_600,
  TEST_LOAD,
  TEST_OTHER_BOARD,
  TEST_5V_LOAD,
} from "../../checks/testing";
import { getPart } from "../../parts/catalog";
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

/** A 2S LiPo of `capacityMah` feeding an Uno on VIN and two motors through an L298N. */
export const shortLipo = (capacityMah: number) =>
  make((b) => {
    const bat = b.add("lipo-2s", { capacityMah });
    const driver = b.add("l298n");
    const left = b.add("tt-gear-motor");
    const right = b.add("tt-gear-motor");
    const uno = b.add("arduino-uno-r3");
    b.wire([bat, "plus"], [driver, "vs"]);
    b.wire([bat, "minus"], [driver, "gnd"]);
    b.wire([bat, "plus"], [uno, "vin"]);
    b.wire([bat, "minus"], [uno, "gnd1"]);
    b.wire([driver, "out1"], [left, "m1"]);
    b.wire([driver, "out2"], [left, "m2"]);
    b.wire([driver, "out3"], [right, "m1"]);
    b.wire([driver, "out4"], [right, "m2"]);
  });

/**
 * A 167 mAh 2S LiPo running two motors through a TB6612FNG (about 25 minutes),
 * beside a USB-powered Uno whose 5V feeds the driver's VCC and three SG90s:
 * too much for the Uno's 5V, an overload on a supply other than the pack.
 */
export const shortLipoBesideOverloadedUsb = make((b) => {
  const bat = b.add("lipo-2s", { capacityMah: 167 });
  const driver = b.add("tb6612fng");
  const left = b.add("tt-gear-motor");
  const right = b.add("tt-gear-motor");
  const uno = b.add("arduino-uno-r3");
  b.wire([bat, "plus"], [driver, "vm"]);
  b.wire([bat, "minus"], [driver, "gnd1"]);
  b.wire([driver, "ao1"], [left, "m1"]);
  b.wire([driver, "ao2"], [left, "m2"]);
  b.wire([driver, "bo1"], [right, "m1"]);
  b.wire([driver, "bo2"], [right, "m2"]);
  b.wire([uno, "5v"], [driver, "vcc"]);
  b.wire([uno, "gnd1"], [driver, "gnd2"]);
  for (let i = 0; i < 3; i++) {
    const servo = b.add("sg90");
    b.wire([uno, "5v"], [servo, "vplus"]);
    b.wire([uno, "gnd1"], [servo, "gnd"]);
  }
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
  {
    name: "a driver's motor output on ground",
    rule: "motor-on-pin",
    says: "that is a short circuit",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const drv = b.add("l298n");
      b.wire([drv, "out1"], [uno, "gnd1"]);
    }),
  },

  // Rule 2: voltage-mismatch.
  {
    name: "a button that puts VBUS on a Pico pin",
    rule: "voltage-mismatch",
    says: "onto GP15 (pin 20), which can't take 5 V",
    build: make((b) => {
      const pico = b.add("pi-pico-2");
      const btn = b.add("push-button-6mm");
      b.wire([pico, "pin20"], [btn, "p1"]);
      b.wire([pico, "pin40"], [btn, "p3"]);
    }),
  },
  {
    name: "a relay at rest that keeps an estimated VSYS on a Pico pin",
    rule: "voltage-mismatch",
    says: "its COM joins NC and keeps about 5 V",
    build: make((b) => {
      const pico = b.add("pi-pico-2");
      const relay = b.add("relay-module-5v-1ch");
      b.wire([pico, "pin20"], [relay, "com"]);
      b.wire([pico, "pin39"], [relay, "nc"]);
    }),
  },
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
  {
    name: "a high too low: ESP32 into an A4988 with VDD on 5V",
    rule: "voltage-mismatch",
    says: "needs at least 3.5 V to read it as high",
    build: make((b) => {
      const esp = b.add("esp32-devkitc");
      const drv = b.add("a4988");
      b.wire([drv, "vdd"], [esp, "5v"]);
      b.wire([drv, "gnd2"], [esp, "gnd1"]);
      b.wire([esp, "gpio18"], [drv, "step"]);
    }),
  },
  {
    name: "a high too low: Pico 2 into an A4988 with VDD on VSYS (an estimated 4.7 V)",
    rule: "voltage-mismatch",
    says: "may need at least about 3.5 V to read it as high",
    build: make((b) => {
      const pico = b.add("pi-pico-2");
      const drv = b.add("a4988");
      b.wire([drv, "vdd"], [pico, "pin39"]);
      b.wire([drv, "gnd2"], [pico, "pin38"]);
      b.wire([pico, "pin1"], [drv, "step"]);
      b.wire([pico, "pin2"], [drv, "dir"]);
      b.wire([drv, "rst"], [drv, "slp"]);
    }),
  },
  {
    name: "a high too low: ESP32 into a TB6612 with VCC on 5V",
    rule: "voltage-mismatch",
    says: "VCC to ESP32 DevKitC's 3V3 instead",
    build: make((b) => {
      const esp = b.add("esp32-devkitc");
      const drv = b.add("tb6612fng");
      b.wire([drv, "vcc"], [esp, "5v"]);
      b.wire([drv, "gnd1"], [esp, "gnd1"]);
      b.wire([esp, "gpio18"], [drv, "ain1"]);
    }),
  },
  {
    name: "a high too high from a lone HV1: the pin moves to LV1",
    rule: "voltage-mismatch",
    says: "Move IO18 from HV1 to LV1",
    build: make((b) => {
      const esp = b.add("esp32-devkitc");
      const ls = b.add("level-shifter-bss138");
      b.wire([ls, "lv"], [esp, "3v3"]);
      b.wire([ls, "hv"], [esp, "5v"]);
      b.wire([ls, "gnd2"], [esp, "gnd2"]);
      b.wire([esp, "gpio18"], [ls, "hv1"]);
    }),
  },
  {
    name: "a high too high with channel 1 wired: the fix names channel 2",
    rule: "voltage-mismatch",
    says: "D3 → HV2",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const esp = b.add("esp32-devkitc");
      const ls = b.add("level-shifter-bss138");
      b.wire([uno, "gnd1"], [esp, "gnd1"]);
      b.wire([ls, "lv"], [esp, "3v3"]);
      b.wire([ls, "hv"], [uno, "5v"]);
      b.wire([ls, "gnd2"], [uno, "gnd2"]);
      b.wire([uno, "d2"], [ls, "hv1"]);
      b.wire([ls, "lv1"], [esp, "gpio18"]);
      b.wire([uno, "d3"], [esp, "gpio19"]);
    }),
  },
  {
    name: "a high too low: RDK X3 Module at 1.8 V into L298N IN1",
    rule: "voltage-mismatch",
    says: "→ LV1 and HV1 → IN1",
    build: make((b) => {
      const mod = b.add("rdk-x3-module", { io: "1.8" });
      const drv = b.add("l298n");
      b.wire([drv, "gnd"], [mod, "pin6"]);
      b.wire([mod, "pin11"], [drv, "in1"]);
    }),
  },
  {
    name: "a high too low on three A4988 inputs: one warning naming them",
    rule: "voltage-mismatch",
    says: "A4988 stepper driver's EN, STEP and DIR, which need",
    build: make((b) => {
      const esp = b.add("esp32-devkitc");
      const drv = b.add("a4988");
      b.wire([drv, "vdd"], [esp, "5v"]);
      b.wire([drv, "gnd2"], [esp, "gnd1"]);
      b.wire([esp, "gpio18"], [drv, "step"]);
      b.wire([esp, "gpio19"], [drv, "dir"]);
      b.wire([esp, "gpio21"], [drv, "en"]);
    }),
  },
  {
    name: "a high too low on eight inputs of a long-named A4988: counted",
    rule: "voltage-mismatch",
    says: "into 8 of Stepper driver for the left rear wheel's inputs",
    build: make((b) => {
      const esp = b.add("esp32-devkitc");
      const drv = b.add("a4988");
      b.rename(drv, "Stepper driver for the left rear wheel");
      b.wire([drv, "vdd"], [esp, "5v"]);
      b.wire([drv, "gnd2"], [esp, "gnd1"]);
      const gpio = ["gpio16", "gpio17", "gpio18", "gpio19", "gpio21", "gpio22", "gpio23", "gpio13"];
      ["en", "ms1", "ms2", "ms3", "rst", "slp", "step", "dir"].forEach((x, i) =>
        b.wire([esp, gpio[i]], [drv, x]),
      );
    }),
  },
  {
    name: "a high too low on L298N IN1 and IN2 from two 1.8 V pins: a channel each",
    rule: "voltage-mismatch",
    says: "→ LV2, HV2 → IN2",
    build: make((b) => {
      const mod = b.add("rdk-x3-module", { io: "1.8" });
      const drv = b.add("l298n");
      b.wire([drv, "gnd"], [mod, "pin6"]);
      b.wire([mod, "pin11"], [drv, "in1"]);
      b.wire([mod, "pin13"], [drv, "in2"]);
    }),
  },
  {
    name: "a high too low through a level shifter's LV1, HV1 free: move the input",
    rule: "voltage-mismatch",
    says: "DIR from LV1 to HV1, with HV on 5 V",
    build: make((b) => {
      const esp = b.add("esp32-devkitc");
      const ir = b.add("tcrt5000");
      const drv = b.add("a4988");
      const ls = b.add("level-shifter-bss138");
      b.wire([ir, "vcc"], [esp, "3v3"]);
      b.wire([ir, "gnd"], [esp, "gnd1"]);
      b.wire([drv, "vdd"], [esp, "5v"]);
      b.wire([drv, "gnd2"], [esp, "gnd2"]);
      b.wire([ls, "lv"], [esp, "3v3"]);
      b.wire([ls, "hv"], [esp, "5v"]);
      b.wire([ls, "gnd2"], [esp, "gnd3"]);
      b.wire([ir, "do"], [ls, "lv1"]);
      b.wire([ls, "lv1"], [drv, "dir"]);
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

  // Rule 4 again, a motor driver's channels (R212).
  ...(
    [
      ["two motors on one L298N channel: move one to the free channel", [0, 0], "the free channel on"],
      ["two motors on each L298N channel: a second driver", [0, 0, 1, 1], "from a second L298N motor driver"],
      ["four motors on one L298N channel: a count of motors", [0, 0, 0, 0], "4 motors share"],
    ] as const
  ).map(
    ([name, on, says]): RuleFixture => ({
      name,
      rule: "too-much-current",
      says,
      build: make((b) => {
        const driver = b.add("l298n");
        for (const ch of on) {
          const motor = b.add("tt-gear-motor");
          b.wire([motor, "m1"], [driver, ch ? "out3" : "out1"]);
          b.wire([motor, "m2"], [driver, ch ? "out4" : "out2"]);
        }
      }),
    }),
  ),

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

  // Rule 4 again, everything a battery feeds in normal running (R220).
  ...([false, true] as const).map((stepper) => ({
    name: `six motors behind three drivers on 6×AA: ${stepper ? "no pack fits" : "a stronger pack"}`,
    rule: "too-much-current" as const,
    says: stepper ? "of the same voltage that can give at least" : "Swap ",
    build: make((b) => {
      const pack = b.add("aa-pack-6");
      const uno = b.add("arduino-uno-r3", { usb: false });
      b.wire([pack, "plus"], [uno, "vin"]);
      b.wire([pack, "minus"], [uno, "gnd1"]);
      if (stepper) {
        // VMOT needs 8 V and the Uno's VIN takes 12 V at most.
        const step = b.add("a4988");
        b.wire([pack, "plus"], [step, "vmot"]);
        b.wire([pack, "minus"], [step, "gnd1"]);
      }
      for (let i = 0; i < 3; i++) {
        const d = b.add("l298n");
        b.wire([pack, "plus"], [d, "vs"]);
        b.wire([pack, "minus"], [d, "gnd"]);
        for (const [x, y] of [["out1", "out2"], ["out3", "out4"]]) {
          const m = b.add("tt-gear-motor");
          b.wire([d, x], [m, "m1"]);
          b.wire([d, y], [m, "m2"]);
        }
      }
    }),
  })),

  // Rule 3 again, a motor far over its rated volts (R219).
  ...(
    [
      ["a pack that suits it", "tb6612fng", "vm", "gnd1", "lipo-3s", {}, "from its own 4×AA battery pack"],
      ["the converter turned down", "tb6612fng", "vm", "gnd1", "lm2596", { outVolts: 12 }, "with its trimmer"],
      ["no driver: the volts to look for", null, "", "", "lipo-3s", {}, "Run the motors from a supply of about 6 V"],
    ] as const
  ).map(([name, driver, plus, minus, supply, settings, says]) => ({
    name: `a 6 V motor on about 12 V: ${name}`,
    rule: "power-wrong-place" as const,
    says,
    build: make((b) => {
      const source = b.add(supply, settings);
      const [out, back] = supply === "lm2596" ? ["out_plus", "out_minus"] : ["plus", "minus"];
      if (supply === "lm2596") {
        const pack = b.add("power-supply-12v-5a");
        b.wire([pack, "plus"], [source, "in_plus"]);
        b.wire([pack, "minus"], [source, "in_minus"]);
      }
      const motor = b.add("tt-gear-motor");
      if (!driver) {
        b.wire([source, out], [motor, "m1"]);
        b.wire([source, back], [motor, "m2"]);
        return;
      }
      const d = b.add(driver);
      b.wire([source, out], [d, plus]);
      b.wire([source, back], [d, minus]);
      b.wire([d, "ao1"], [motor, "m1"]);
      b.wire([d, "ao2"], [motor, "m2"]);
    }),
  })),

  // Rule 6 again, SPI parts on one chip select (R221).
  ...(
    [
      ["two screens on D10", "d10", "share one chip select pin", false],
      ["two screens held at GND", "gnd3", "so they are always selected", false],
      ["two screens on D10, no pin free", "d10", "has too few pins free", true],
    ] as const
  ).map(([name, select, says, full]) => ({
    name: `one chip select: ${name}`,
    rule: "outputs-fighting" as const,
    says,
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      for (let i = 0; i < 2; i++) {
        const lcd = b.add("gc9a01-tft-round");
        b.wire([lcd, "sck"], [uno, "d13"]);
        b.wire([lcd, "mosi"], [uno, "d11"]);
        b.wire([lcd, "cs"], [uno, select]);
      }
      if (full)
        ["d0", "d1", "d2", "d3", "d4", "d5", "d6", "d7", "d8", "d9", "d12", "a0", "a1", "a2", "a3", "a4", "a5"].forEach((pin, i) => {
          if (i % 2 === 0) return b.wire([b.add("push-button-6mm"), "p1"], [uno, pin]);
          b.wire([b.add("limit-switch"), "com"], [uno, pin]);
        });
    }),
  })),

  {
    name: "one chip select: a screen held at GND beside another",
    rule: "outputs-fighting",
    says: "on an SPI bus shared with",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      for (const select of ["gnd3", "d10"]) {
        const lcd = b.add("gc9a01-tft-round");
        b.wire([lcd, "sck"], [uno, "d13"]);
        b.wire([lcd, "mosi"], [uno, "d11"]);
        b.wire([lcd, "cs"], [uno, select]);
      }
    }),
  },

  // Rule 6: outputs-fighting.
  {
    name: "two sensors' outputs on one board pin: move one",
    rule: "outputs-fighting",
    says: "Give each output its own board pin: move",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const one = b.add("hc-sr04");
      const two = b.add("hc-sr04");
      b.wire([one, "echo"], [uno, "d7"]);
      b.wire([two, "echo"], [uno, "d7"]);
    }),
  },
  {
    name: "two outputs wired together with no board",
    rule: "outputs-fighting",
    says: "so only one part drives each wire",
    build: make((b) => {
      const one = b.add("hc-sr04");
      const two = b.add("hc-sr04");
      b.wire([one, "echo"], [two, "echo"]);
    }),
  },
  ...(
    [
      ["mpu6050-gy521", "that moves it to address 0x69"],
      ["pca9685", "Solder the address jumpers"],
      ["ssd1306-oled-i2c", "Use a display that answers at"],
      ["vl53l0x", "wakes these parts one at a time"],
      ["ds3231", "Keep one of them on this bus"],
    ] as const
  ).map(([type, says]) => ({
    name: `two of ${type} at one I²C address`,
    rule: "outputs-fighting" as const,
    says,
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      for (const part of [b.add(type), b.add(type)]) {
        b.wire([part, "sda"], [uno, "a4"]);
        b.wire([part, "scl"], [uno, "a5"]);
      }
    }),
  })),

  // Rule 7: unfinished.
  {
    name: "a battery with only its + wired",
    rule: "unfinished",
    says: "Current has to flow back to",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3", { usb: false });
      const pack = b.add("battery-9v");
      b.wire([pack, "plus"], [uno, "vin"]);
    }),
  },
  {
    name: "a battery's + straight on a motor, its − loose",
    rule: "unfinished",
    says: "the other side of what it powers",
    build: make((b) => {
      const pack = b.add("aa-pack-4");
      const motor = b.add("tt-gear-motor");
      b.wire([pack, "plus"], [motor, "m1"]);
    }),
  },
  {
    name: "a battery whose − goes to another part than its +",
    rule: "missing-ground",
    says: "but they share no ground",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3", { usb: false });
      const drv = b.add("l298n");
      const pack = b.add("lipo-2s");
      b.wire([pack, "plus"], [uno, "vin"]);
      b.wire([pack, "minus"], [drv, "gnd"]);
    }),
  },
  ...(["esp32-devkitc", "esp32-s3-devkitc-1"] as const).map((type): RuleFixture => ({
    name: `${type} on USB and a regulator at once`,
    rule: "power-wrong-place",
    says: type === "esp32-devkitc" ? "can damage the board or the supply" : "exclude one another",
    build: make((b) => {
      const esp = b.add(type);
      const reg = b.add("pololu-s9v11f5");
      const pack = b.add("lipo-2s");
      b.wire([pack, "plus"], [reg, "vin"]);
      b.wire([pack, "minus"], [reg, "gnd"]);
      b.wire([reg, "vout"], [esp, "5v"]);
      b.wire([reg, "gnd"], [esp, "gnd1"]);
    }),
  })),
  {
    name: "an ESP32 off USB with supplies on both its 5V and its 3V3",
    rule: "power-wrong-place",
    says: "Keep one of them",
    build: make((b) => {
      const esp = b.add("esp32-devkitc", { usb: false });
      const pack = b.add("lipo-2s");
      const five = b.add("pololu-s9v11f5");
      const three = b.add("lm2596", { outVolts: 3.3 });
      b.wire([pack, "plus"], [five, "vin"]);
      b.wire([pack, "minus"], [five, "gnd"]);
      b.wire([pack, "plus"], [three, "in_plus"]);
      b.wire([pack, "minus"], [three, "in_minus"]);
      b.wire([five, "vout"], [esp, "5v"]);
      b.wire([three, "out_plus"], [esp, "3v3"]);
      b.wire([five, "gnd"], [esp, "gnd1"]);
    }),
  },
  {
    name: "a shifter channel to STEP with nothing on the other side",
    rule: "unfinished",
    says: "has nothing wired to it",
    build: make((b) => {
      const esp = b.add("esp32-devkitc");
      const ls = b.add("level-shifter-bss138");
      const drv = b.add("a4988");
      b.wire([ls, "lv"], [esp, "3v3"]);
      b.wire([ls, "hv"], [esp, "5v"]);
      b.wire([ls, "gnd1"], [esp, "gnd1"]);
      b.wire([ls, "lv1"], [drv, "step"]);
    }),
  },
  {
    name: "the tutorial's sensor still needs GND",
    rule: "unfinished",
    says: "still needs: GND.",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const hc = b.add("hc-sr04");
      b.wire([hc, "vcc"], [uno, "5v"]);
      b.wire([hc, "trig"], [uno, "d9"]);
      b.wire([hc, "echo"], [uno, "d10"]);
    }),
  },
  {
    name: "a sensor alone needs every pin, in groups",
    rule: "unfinished",
    says: "to a power source, GND to a GND pin and Trig and Echo to board pins",
    build: make((b) => {
      b.add("hc-sr04");
    }),
  },
  {
    name: "a buck converter alone: its output to the parts it powers",
    rule: "unfinished",
    says: "OUT+ to the parts it powers",
    build: make((b) => {
      b.add("lm2596");
    }),
  },
  {
    name: "a motor alone needs a driver's outputs",
    rule: "unfinished",
    says: "to a motor driver's outputs",
    build: make((b) => {
      b.add("tt-gear-motor");
    }),
  },
  {
    name: "a sensor on a board with no power: no power and pins missing",
    rule: "unfinished",
    says: "has no power and still needs: Trig, Echo.",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3", { usb: false });
      const hc = b.add("hc-sr04");
      b.wire([hc, "vcc"], [uno, "5v"]);
      b.wire([hc, "gnd"], [uno, "gnd1"]);
    }),
  },
  {
    name: "a wired sensor on a board with no power: power the board first",
    rule: "unfinished",
    says: "first, since VCC gets its power from it",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3", { usb: false });
      const hc = b.add("hc-sr04");
      b.wire([hc, "vcc"], [uno, "5v"]);
      b.wire([hc, "gnd"], [uno, "gnd1"]);
      b.wire([hc, "trig"], [uno, "d9"]);
      b.wire([hc, "echo"], [uno, "d10"]);
    }),
  },
  {
    name: "an Uno with USB off: its setting, or a battery or regulator",
    rule: "unfinished",
    says: "to a battery or regulator",
    build: make((b) => {
      b.add("arduino-uno-r3", { usb: false });
    }),
  },
  {
    name: "an S100 with no supply: its own supply in its jack",
    rule: "unfinished",
    says: "Plug a 12 V Power Supply into its DC jack",
    build: make((b) => {
      b.add("rdk-s100", { supply: false });
    }),
  },
  {
    name: "a Pi 5 with USB off: a USB-C supply such as one in the catalog",
    rule: "unfinished",
    says: "USB-C power supply such as the",
    build: make((b) => {
      b.add("raspberry-pi-5", { usb: false });
    }),
  },
  {
    name: "a twin of the S100: a supply with that plug",
    rule: "unfinished",
    says: "supply with a 6.0 × 2.5 mm plug",
    testParts: [{ ...getPart("rdk-s100")!, id: "test-s100-twin", name: "Test S100 twin" }],
    build: make((b) => {
      b.add("test-s100-twin", { supply: false });
    }),
  },
  {
    name: "an X3 Module with no supply: the range it needs",
    rule: "unfinished",
    says: "to a supply of about",
    build: make((b) => {
      b.add("rdk-x3-module", { supply: false });
    }),
  },
  {
    name: "an X5 with its PoE module mounted: wire from the module",
    rule: "unfinished",
    says: "wire RDK X5 PoE Module's 5V to",
    build: make((b) => {
      const x5 = b.add("rdk-x5", { usb: false });
      const poe = b.add("rdk-x5-poe-module");
      b.cable([poe, "poe"], [x5, "poe"]);
    }),
  },
  {
    name: "two sensors' VCC wired together: a supply, or a board pin with power",
    rule: "unfinished",
    says: "or to a board pin that has power",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const one = b.add("hc-sr04");
      const two = b.add("hc-sr04");
      b.wire([one, "vcc"], [two, "vcc"]);
      b.wire([one, "gnd"], [uno, "gnd1"]);
      b.wire([two, "gnd"], [uno, "gnd2"]);
      b.wire([one, "trig"], [uno, "d2"]);
      b.wire([one, "echo"], [uno, "d3"]);
      b.wire([two, "trig"], [uno, "d4"]);
      b.wire([two, "echo"], [uno, "d5"]);
    }),
  },
  {
    name: "a PoE module alone: the board it's made for",
    rule: "unfinished",
    says: "Plug PoE into an RDK X5's PoE header.",
    build: make((b) => {
      b.add("rdk-x5-poe-module");
    }),
  },
  {
    name: "a Pi camera alone: the boards whose socket fits",
    rule: "unfinished",
    says: "into a Raspberry Pi 5, an RDK X5, an RDK X3 Module or a Raspberry Pi 4 Model B",
    build: make((b) => {
      b.add("pi-camera-module-3");
    }),
  },
  {
    name: "a camera adapter alone: a camera into its camera side",
    rule: "unfinished",
    says: "Plug a Raspberry Pi Camera Module 3 into 15PIN.",
    build: make((b) => {
      b.add("rdk-x3-camera-adapter");
    }),
  },
  {
    name: "a camera made for a board that isn't there: the socket type",
    rule: "unfinished",
    says: "Plug Camera ribbon into a 15-pin CSI camera connector.",
    testParts: [TEST_CAMERA],
    build: make((b) => {
      b.add("test-camera");
    }),
  },
  {
    name: "a camera on an adapter whose 24PIN is empty: connect that first",
    rule: "unfinished",
    says: "first, since Camera connector gets its power through it",
    build: make((b) => {
      const cam = b.add("pi-camera-module-3");
      const adapter = b.add("rdk-x3-camera-adapter");
      b.cable([cam, "cam"], [adapter, "csi15"]);
    }),
  },
  {
    name: "a camera on a board with no power: power the board first",
    rule: "unfinished",
    says: "first, since Camera connector gets its power from it",
    build: make((b) => {
      const pi = b.add("raspberry-pi-5", { usb: false });
      const cam = b.add("pi-camera-module-3");
      b.cable([cam, "cam"], [pi, "cam0"]);
    }),
  },
  {
    name: "two cameras cabled together: a board's socket",
    rule: "unfinished",
    says: "into a board's 15-pin CSI camera connector",
    build: make((b) => {
      const one = b.add("pi-camera-module-3");
      const two = b.add("pi-camera-module-3");
      b.cable([one, "cam"], [two, "cam"]);
    }),
  },
  {
    name: "a D457 on a Pi 5: the camera board it takes power from",
    rule: "unfinished",
    says: "Plug GMSL (FAKRA) into an RDK S100 Camera Expansion Board.",
    build: make((b) => {
      const pi = b.add("raspberry-pi-5");
      const cam = b.add("realsense-d457");
      b.cable([cam, "gmsl"], [pi, "cam0"]);
    }),
  },
  {
    name: "a bus servo alone: an adapter, or a powered servo's free socket",
    rule: "unfinished",
    says: "or into the free socket of an STS3215 bus servo that has power",
    build: make((b) => {
      b.add("sts3215");
    }),
  },
  {
    name: "a part fed through its port alone: a power supply into the port",
    rule: "unfinished",
    says: "Plug a power supply into USB-C in.",
    testParts: [TEST_LOAD],
    build: make((b) => {
      b.add("test-load");
    }),
  },
  {
    name: "a bus servo adapter alone: its own to-do for DC+ and DC−",
    rule: "unfinished",
    says: "draw the supply and wire it to DC+ and DC−",
    build: make((b) => {
      b.add("bus-servo-adapter");
    }),
  },
  {
    name: "an LD19 alone: ground its PWM",
    rule: "unfinished",
    says: "Ground PWM if you don't drive it",
    build: make((b) => {
      b.add("ld19-lidar");
    }),
  },

  // Rule 8: pin-capability.
  {
    name: "an L298N enable pin wired with its jumper fitted",
    rule: "pin-capability",
    says: "jumper is still fitted",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const drv = b.add("l298n");
      b.wire([uno, "d9"], [drv, "ena"]);
    }),
  },
  {
    name: "a bus servo adapter's serial with its jumper on B",
    rule: "pin-capability",
    says: "move the jumper caps to match",
    build: make((b) => {
      const esp = b.add("esp32-devkitc");
      const adapter = b.add("bus-servo-adapter", { jumper: "b" });
      b.wire([esp, "gpio1"], [adapter, "tx"]);
    }),
  },
  {
    name: "a part on an S100 pin its switch leaves unconnected",
    rule: "pin-capability",
    says: "slide the switch to match",
    build: make((b) => {
      const s100 = b.add("rdk-s100");
      const ld = b.add("ld19-lidar");
      b.wire([ld, "tx"], [s100, "pin10"]);
    }),
  },
  {
    name: "a servo on the ESP32's flash pin: a PWM pin",
    rule: "pin-capability",
    says: "is used by the board itself",
    build: make((b) => {
      const esp = b.add("esp32-devkitc");
      const servo = b.add("sg90");
      b.wire([servo, "signal"], [esp, "gpio6"]);
    }),
  },
  {
    name: "the Uno's RESET wired to GND: remove the wire",
    rule: "pin-capability",
    says: "Remove this wire.",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      b.wire([uno, "reset"], [uno, "gnd1"]);
    }),
  },
  {
    name: "a sensor's VCC on the Uno's AREF: move to the supply pin",
    rule: "pin-capability",
    says: "Move the wire to 5V.",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const hc = b.add("hc-sr04");
      b.wire([hc, "vcc"], [uno, "aref"]);
    }),
  },
  {
    name: "an IMU's SDA on the ESP32's flash pin: the I²C pins",
    rule: "pin-capability",
    says: "the I²C pins on ESP32 DevKitC",
    build: make((b) => {
      const esp = b.add("esp32-devkitc");
      const imu = b.add("mpu6050-gy521");
      b.wire([imu, "sda"], [esp, "gpio6"]);
    }),
  },
  {
    name: "an LD19's Tx on a pin that can't receive serial",
    rule: "pin-capability",
    says: "can't receive it",
    build: make((b) => {
      const x5 = b.add("rdk-x5");
      const ld = b.add("ld19-lidar");
      b.wire([ld, "tx"], [x5, "pin11"]);
    }),
  },
  {
    name: "an adapter's TX on the ESP32's RX: no serial TX",
    rule: "pin-capability",
    says: "which has no serial TX",
    build: make((b) => {
      const esp = b.add("esp32-devkitc");
      const adapter = b.add("bus-servo-adapter");
      b.wire([adapter, "tx"], [esp, "gpio3"]);
    }),
  },
  {
    name: "a sensor's Trig on an input-only pin",
    rule: "pin-capability",
    says: "is input-only, so it can't drive",
    build: make((b) => {
      const esp = b.add("esp32-devkitc");
      const hc = b.add("hc-sr04");
      b.wire([hc, "trig"], [esp, "gpio34"]);
    }),
  },
  {
    name: "a servo and an adapter on one input-only pin",
    rule: "pin-capability",
    says: "pins that can do PWM and serial TX",
    build: make((b) => {
      const esp = b.add("esp32-devkitc");
      const servo = b.add("sg90");
      const adapter = b.add("bus-servo-adapter");
      b.wire([servo, "signal"], [esp, "gpio34"]);
      b.wire([adapter, "tx"], [esp, "gpio34"]);
    }),
  },
  {
    name: "a servo on an input-only pin: a PWM pin",
    rule: "pin-capability",
    says: "to a PWM pin",
    build: make((b) => {
      const esp = b.add("esp32-devkitc");
      const servo = b.add("sg90");
      b.wire([servo, "signal"], [esp, "gpio35"]);
    }),
  },
  {
    name: "two driver inputs on one input-only pin",
    rule: "pin-capability",
    says: "Move the wires to pins that can send signals",
    build: make((b) => {
      const esp = b.add("esp32-devkitc");
      const drv = b.add("l298n");
      b.wire([drv, "in1"], [esp, "gpio34"]);
      b.wire([drv, "in2"], [esp, "gpio34"]);
    }),
  },
  {
    name: "a digital output on the Nano's A6",
    rule: "pin-capability",
    says: "is an analog input only",
    build: make((b) => {
      const nano = b.add("arduino-nano");
      const hc = b.add("hc-sr04");
      b.wire([hc, "echo"], [nano, "a6"]);
    }),
  },
  {
    name: "two digital signals on the Nano's A6",
    rule: "pin-capability",
    says: "Move the wires to digital pins",
    build: make((b) => {
      const nano = b.add("arduino-nano");
      const hc = b.add("hc-sr04");
      const drv = b.add("l298n");
      b.wire([hc, "echo"], [nano, "a6"]);
      b.wire([drv, "in1"], [nano, "a6"]);
    }),
  },
  {
    name: "an IMU's SDA on a pin that isn't I²C",
    rule: "pin-capability",
    says: "which isn't an I²C pin",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const imu = b.add("mpu6050-gy521");
      b.wire([imu, "sda"], [uno, "d2"]);
    }),
  },
  {
    name: "a radio's MOSI on a pin that isn't SPI MOSI",
    rule: "pin-capability",
    says: "SPI only works on the board's SPI pins",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const radio = b.add("nrf24l01");
      b.wire([radio, "mosi"], [uno, "d7"]);
    }),
  },
  {
    name: "a radio's MISO on a pin that isn't SPI MISO",
    rule: "pin-capability",
    says: "Move the wire to an SPI MISO pin: D12.",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const radio = b.add("nrf24l01");
      b.wire([radio, "miso"], [uno, "d7"]);
    }),
  },
  {
    name: "a radio's MOSI and CE on one pin",
    rule: "pin-capability",
    says: "are both on",
    build: make((b) => {
      const s3 = b.add("esp32-s3-devkitc-1");
      const radio = b.add("nrf24l01");
      b.wire([radio, "mosi"], [s3, "gpio11"]);
      b.wire([radio, "ce"], [s3, "gpio11"]);
    }),
  },
  {
    name: "an adapter's TX and RX on two serial ports of the Pi 5",
    rule: "pin-capability",
    says: "has its serial pins on two different serial ports",
    build: make((b) => {
      const pi = b.add("raspberry-pi-5");
      const bus = b.add("bus-servo-adapter");
      b.wire([pi, "pin7"], [bus, "tx"]);
      b.wire([pi, "pin21"], [bus, "rx"]);
      b.wire([pi, "pin6"], [bus, "gnd"]);
    }),
  },
  {
    name: "a GPS sending to a Mega pin a sketch can't receive on",
    rule: "pin-capability",
    says: "where a sketch on Arduino Mega 2560 Rev3 can't receive serial data",
    build: make((b) => {
      const mega = b.add("arduino-mega-2560-r3");
      const gps = b.add("gps-neo6m");
      b.wire([gps, "txd"], [mega, "d22"]);
    }),
  },
  {
    name: "a GPS on the Mega's USB serial pin",
    rule: "pin-capability",
    says: "is the USB port's own serial line",
    build: make((b) => {
      const mega = b.add("arduino-mega-2560-r3");
      const gps = b.add("gps-neo6m");
      b.wire([gps, "txd"], [mega, "d0"]);
    }),
  },
  {
    name: "a Bluetooth module on a Mega port's RX with its other wire off that port's TX",
    rule: "pin-capability",
    says: "which is not Serial1's TX pin (D18)",
    build: make((b) => {
      const mega = b.add("arduino-mega-2560-r3");
      const bt = b.add("hc05-bluetooth");
      b.wire([bt, "txd"], [mega, "d19"]);
      b.wire([bt, "rxd"], [mega, "d5"]);
    }),
  },
  {
    name: "two serial parts on an ESP32-C3, which has one serial port for parts",
    rule: "pin-capability",
    says: "has one serial port for parts, and 2 parts need one each",
    build: make((b) => {
      const c3 = b.add("esp32-c3-devkitm-1");
      const gps = b.add("gps-neo6m");
      const bt = b.add("hc05-bluetooth");
      b.wire([gps, "txd"], [c3, "gpio4"]);
      b.wire([bt, "txd"], [c3, "gpio5"]);
      b.wire([bt, "rxd"], [c3, "gpio6"]);
    }),
  },
  {
    name: "a servo on a pin without PWM",
    rule: "pin-capability",
    says: "which isn't a PWM pin",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const servo = b.add("sg90");
      b.wire([servo, "signal"], [uno, "d4"]);
    }),
  },
  {
    name: "a button from the Uno's D2 to 5V: a to-finish note",
    rule: "pin-capability",
    says: "set D2 to INPUT_PULLUP, or add a 10 kΩ resistor from D2 to GND",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const btn = b.add("push-button-6mm");
      b.wire([uno, "d2"], [btn, "p1"]);
      b.wire([uno, "5v"], [btn, "p3"]);
    }),
  },
  {
    name: "a relay's COM on the Pico 2's GP15 and NO on 3V3: a to-finish note",
    rule: "pin-capability",
    says: "floats while the switch is open",
    build: make((b) => {
      const pico = b.add("pi-pico-2");
      const relay = b.add("relay-module-5v-1ch");
      b.wire([pico, "pin20"], [relay, "com"]);
      b.wire([pico, "pin36"], [relay, "no"]);
    }),
  },

  // Rule 9: plug-fit.
  {
    name: "a Pi camera on an X3: the adapter between them",
    rule: "plug-fit",
    says: "Put the RDK X3 Camera Adapter between them.",
    build: make((b) => {
      const x3 = b.add("rdk-x3");
      const cam = b.add("pi-camera-module-3");
      b.cable([cam, "cam"], [x3, "cam"]);
    }),
  },
  {
    name: "a Pi camera on an X3 with the only adapter in use: another one",
    rule: "plug-fit",
    says: "Put another RDK X3 Camera Adapter between them.",
    build: make((b) => {
      const x3 = b.add("rdk-x3");
      const cam = b.add("pi-camera-module-3");
      b.cable([cam, "cam"], [x3, "cam"]);
      const used = b.add("rdk-x3-camera-adapter");
      const other = b.add("rdk-x3");
      b.cable([used, "csi24"], [other, "cam"]);
    }),
  },
  {
    name: "a Pi camera on an X3 with a renamed adapter free: by its name",
    rule: "plug-fit",
    says: "Put Left adapter between them.",
    build: make((b) => {
      const x3 = b.add("rdk-x3");
      const cam = b.add("pi-camera-module-3");
      const adapter = b.add("rdk-x3-camera-adapter");
      b.rename(adapter, "Left adapter");
      b.cable([cam, "cam"], [x3, "cam"]);
    }),
  },
  {
    name: "an X3 camera on the X3 Module's 15-pin socket: its free 24-pin one",
    rule: "plug-fit",
    says: "instead, like RDK X3 Module's CAM1",
    build: make((b) => {
      const mod = b.add("rdk-x3-module");
      const cam = b.add("rdk-x3-camera-rs800w");
      b.cable([cam, "cam"], [mod, "cam0"]);
    }),
  },
  {
    name: "a D457 on a Pi 5: a GMSL socket the catalog has",
    rule: "plug-fit",
    says: "can't connect to a",
    build: make((b) => {
      const pi = b.add("raspberry-pi-5");
      const cam = b.add("realsense-d457");
      b.cable([cam, "gmsl"], [pi, "cam0"]);
    }),
  },
  {
    name: "two D457s cabled together",
    rule: "plug-fit",
    says: "No cable joins two FAKRA connectors",
    build: make((b) => {
      const one = b.add("realsense-d457");
      const two = b.add("realsense-d457");
      b.cable([one, "gmsl"], [two, "gmsl"]);
    }),
  },
  {
    name: "an S100's DC jack on a Pi 5's USB-C: a supply into the jack",
    rule: "plug-fit",
    says: "Plug a power supply, such as the 12 V Power Supply, into RDK S100's DC jack instead.",
    build: make((b) => {
      const s100 = b.add("rdk-s100");
      const pi = b.add("raspberry-pi-5");
      b.cable([s100, "jack"], [pi, "usb"]);
    }),
  },
  {
    name: "a Pi 5's camera socket on an S100's DC jack: the one on the camera",
    rule: "plug-fit",
    says: "the one on the Raspberry Pi Camera Module 3",
    build: make((b) => {
      const pi = b.add("raspberry-pi-5");
      const s100 = b.add("rdk-s100");
      b.cable([pi, "cam0"], [s100, "jack"]);
    }),
  },
  {
    name: "two boards' power sockets cabled together",
    rule: "plug-fit",
    says: "are both power inputs",
    build: make((b) => {
      const pi = b.add("raspberry-pi-5");
      const x5 = b.add("rdk-x5");
      b.cable([pi, "usb"], [x5, "usb"]);
    }),
  },
  {
    name: "an adapter on the X3 Module: the camera straight into its socket",
    rule: "plug-fit",
    says: "straight into RDK X3 Module's CAM0",
    build: make((b) => {
      const mod = b.add("rdk-x3-module");
      const cam = b.add("pi-camera-module-3");
      const adapter = b.add("rdk-x3-camera-adapter");
      b.cable([cam, "cam"], [adapter, "csi15"]);
      b.cable([adapter, "csi24"], [mod, "cam1"]);
    }),
  },
  {
    name: "a camera on a board it isn't made for: pick one that is",
    rule: "plug-fit",
    says: "pick a camera made for Other board",
    testParts: [TEST_BOARD, TEST_CAMERA, TEST_OTHER_BOARD],
    build: make((b) => {
      const other = b.add("test-other-board");
      const cam = b.add("test-camera");
      b.cable([cam, "cam"], [other, "cam"]);
    }),
  },
  // Rule 10: short-runtime.
  {
    name: "a small LiPo running an Uno and two motors: under 30 minutes",
    rule: "short-runtime",
    says: "lasts about 25 minutes at typical draw",
    build: shortLipo(250),
  },
  // Rule 11: switch-same-side.
  {
    name: "a push button with both wires on the same side",
    rule: "switch-same-side",
    says: "go to legs that are always joined",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const btn = b.add("push-button-6mm");
      b.wire([uno, "d2"], [btn, "p1"]);
      b.wire([uno, "gnd1"], [btn, "p2"]);
    }),
  },
  {
    name: "a button from ESP32 GPIO34 to GND",
    rule: "pin-capability",
    says: "has no internal pull-up or pull-down",
    build: make((b) => {
      const esp = b.add("esp32-devkitc");
      const btn = b.add("push-button-6mm");
      b.wire([esp, "gpio34"], [btn, "p1"]);
      b.wire([esp, "gnd1"], [btn, "p3"]);
    }),
  },
  {
    name: "a button from ESP32 GPIO35 to 3V3",
    rule: "pin-capability",
    says: "INPUT_PULLDOWN",
    build: make((b) => {
      const esp = b.add("esp32-devkitc");
      const btn = b.add("push-button-6mm");
      b.wire([esp, "gpio35"], [btn, "p1"]);
      b.wire([esp, "3v3"], [btn, "p3"]);
    }),
  },
  // Rule 12: switch-short.
  {
    name: "a push button across 5V and GND",
    rule: "switch-short",
    says: "joins Arduino Uno R3's 5V to GND: a short",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const btn = b.add("push-button-6mm");
      b.wire([uno, "5v"], [btn, "p1"]);
      b.wire([uno, "gnd1"], [btn, "p3"]);
    }),
  },
  {
    name: "a push button with D2 and GND on one side and 5V on the other",
    rule: "switch-short",
    says: "Then set D2 to INPUT_PULLUP",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const btn = b.add("push-button-6mm");
      b.wire([uno, "d2"], [btn, "p1"]);
      b.wire([uno, "gnd1"], [btn, "p2"]);
      b.wire([uno, "5v"], [btn, "p3"]);
    }),
  },
  {
    name: "a relay's COM on 5V and NO on GND",
    rule: "switch-short",
    says: "switches on, its COM joins NO",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const relay = b.add("relay-module-5v-1ch");
      b.wire([relay, "in"], [uno, "d7"]);
      b.wire([relay, "vcc"], [uno, "5v"]);
      b.wire([relay, "gnd"], [uno, "gnd1"]);
      b.wire([relay, "com"], [uno, "5v"]);
      b.wire([relay, "no"], [uno, "gnd2"]);
    }),
  },
  {
    name: "a relay's COM on 5V and NC on GND, shorted at rest",
    rule: "switch-short",
    says: "is off, COM is joined to NC",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const relay = b.add("relay-module-5v-1ch");
      b.wire([relay, "in"], [uno, "d7"]);
      b.wire([relay, "vcc"], [uno, "5v"]);
      b.wire([relay, "gnd"], [uno, "gnd1"]);
      b.wire([relay, "com"], [uno, "5v"]);
      b.wire([relay, "nc"], [uno, "gnd2"]);
    }),
  },
  {
    name: "a limit switch's COM on 5V and NC on GND, shorted while released",
    rule: "switch-short",
    says: "isn't pressed, COM is joined to NC",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const sw = b.add("limit-switch");
      b.wire([sw, "com"], [uno, "5v"]);
      b.wire([sw, "nc"], [uno, "gnd1"]);
    }),
  },
  {
    name: "a limit switch's COM on 5V and NO on GND, shorted when pressed",
    rule: "switch-short",
    says: "Wire one side of the switch to a board pin",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const sw = b.add("limit-switch");
      b.wire([sw, "com"], [uno, "5v"]);
      b.wire([sw, "no"], [uno, "gnd1"]);
    }),
  },
  {
    name: "a push button across 5V and 3.3V",
    rule: "switch-short",
    says: "two supplies tied together",
    build: make((b) => {
      const uno = b.add("arduino-uno-r3");
      const btn = b.add("push-button-6mm");
      b.wire([uno, "5v"], [btn, "p1"]);
      b.wire([uno, "3v3"], [btn, "p3"]);
    }),
  },
];
