// Chinese warnings for the shared words and rules 1–5. Every Chinese message
// is called directly with sample values: it must say something, keep every
// name, label and figure it was given, differ from the English and leave no
// English words. Then the rule fixtures check the wiring end to end: the
// same warnings fire in both languages, and the Chinese keeps every number,
// pin label and part name the English has.

import { afterEach, describe, expect, it } from "vitest";
import { analyzePower } from "../../checks/nets";
import { labelOn, partName } from "../../checks/rules/shared";
import type { RuleId } from "../../checks/types";
import { setTestParts } from "../../parts/catalog";
import { partText, pinLabelText } from "../partText";
import { RULE_FIXTURES } from "./fixtures";
import { checkFixture, checkModule, type Cases } from "./messageTests";
import { missingGroundMessages } from "./missingGround";
import { motorOnPinMessages } from "./motorOnPin";
import { powerWrongPlaceMessages } from "./powerWrongPlace";
import { sharedMessages } from "./shared";
import { driverChannelMessages } from "./driverChannels";
import { motorVoltageMessages } from "./motorVoltage";
import { runningDrawMessages } from "./runningDraw";
import { tooMuchCurrentMessages } from "./tooMuchCurrent";
import type { PullAdvice } from "./pull";
import { voltageMismatchMessages } from "./voltageMismatch";

// ---------------------------------------------------------------------------
// Direct tests of every Chinese message.

const P = sharedMessages.zh.possessive;
/** Pin labels as the rules pass them in, in Chinese. */
const L = (label: string) => pinLabelText("zh", label);
// Names as the checks give them: placed part names and "part 的 pin".
const UNO = "Arduino Uno R3";
const ESP = "ESP32 DevKitC";
const UNO_5V = P(UNO, "5V");
const UNO_D5 = P(UNO, "D5");
const ESP_IO18 = P(ESP, "IO18");
const MOTOR_M1 = P("TT gear motor", "M+");
const LIPO_PLUS = P("2S LiPo battery", "+");
const PACK_PLUS = P("4×AA battery pack", "+");
const SHIFTER = "Logic level shifter (4-channel)";
const MOD = "RDK X3 Module";
const U112 = { label: partText("zh", "rdk-x3-module").setting("u112").label, jumper: true };
const OWN = partText("zh", "rdk-x3-module").setting("supply").label;
const SW6 = partText("zh", "rdk-s100").setting("sw").label;
const CAM_BOARD = "RDK S100 Camera Expansion Board";
const JACK = P(CAM_BOARD, partText("zh", "rdk-s100-camera-board").port("jack"));
const GMSL2 = P(CAM_BOARD, partText("zh", "rdk-s100-camera-board").port("gmsl2"));
const GMSL_NOUN = partText("zh", "rdk-s100-camera-board").socketNoun("gmsl2")!;
const X5_USB = P("RDK X5", partText("zh", "rdk-x5").port("usb"));
const fig = (value: number, estimate = false) => ({ value, estimate });

const sharedCases: Cases<typeof sharedMessages.zh> = {
  aPart: "text",
  possessive: [[UNO, "D5"], ["左电机", "OUT1"]],
  list: [{ args: [["D5"]], same: true }, [["D5", "D6"]], { args: [["D5", "D6", "D7"], "or"], absent: ["or"] }],
  a: [[UNO]],
  the: [[UNO]],
  about: [[true]],
  range: [{ args: [fig(7), fig(12)], same: true }, [fig(7, true), fig(12)], [fig(7, true)], [undefined, fig(5.5)], []],
  v: [{ args: [fig(5)], same: true }, [fig(4.5, true)]],
  mA: [{ args: [fig(2500)], same: true }, [fig(120, true)]],
};

const motorCases: Cases<typeof motorOnPinMessages.zh> = {
  wiredStraight: [[[MOTOR_M1], [UNO_D5]], [[MOTOR_M1, P("TT gear motor", "M−")], [UNO_D5, P(UNO, "D6")]]],
  ioWhy: [["D5", fig(20)], ["D5", fig(40, true)], { args: ["D5"], absent: ["D5"] }],
  ioFix: [["L298N motor driver", "D5", 1, "M+"]],
  supplyWhyFrom: [[P("LM2596 buck converter", "OUT+"), fig(1500, true)], [P("LM2596 buck converter", "OUT+")]],
  supplyWhy: [[fig(1500, true)], []],
  supplyFix: [["L298N"]],
  outputWhat: [[P("L298N motor driver", "OUT1"), [UNO_D5]]],
  outputWhy: [["OUT1", "D5", UNO]],
  outputFixInput: [["D5", "IN1", "OUT1"]],
  outputFix: [["OUT1", P("SG90 micro servo", L("Signal"))]],
        shortWhat: [["L298N motor driver's OUT1", "Arduino Uno R3's GND"]],
        shortWhy: [["OUT1", "L298N motor driver"]],
        shortFix: [["OUT1"]],
};

const groundCases: Cases<typeof missingGroundMessages.zh> = {
  what: [[UNO, ESP]],
  why: "text",
  fix: [[UNO, ESP]],
  powerWhat: [[UNO, "2S LiPo battery"]],
  powerWhy: [[UNO]],
  powerFix: [[P("2S LiPo battery", "−"), P(UNO, "GND")]],
};

const voltageCases: Cases<typeof voltageMismatchMessages.zh> = {
  shifterOne: [[SHIFTER, "Echo", "IO23", 5, 3.3, 1], [SHIFTER, "Echo", "IO23", 5, undefined, 2]],
  shifterNamed: [[SHIFTER, "D1", ["RX (GPIO3)", L("GPIO15 (pin 10)")], 5, 3.3, [1, 2]], [SHIFTER, "D1", ["IO23", "IO22", "IO21"], 5, 3.3, [2, 3, 4]], [SHIFTER, "D1", ["IO23", "IO22"], 5, 3.3, [1, 3]]],
  shifterPerPin: [[SHIFTER, "D1", 5, 3.3]],
  perLevelNamed: [
    [SHIFTER, "Echo", 5, [{ level: 3.3, pins: ["IO23"] }, { level: 1.8, pins: [L("GPIO17 (pin 11)")] }]],
  ],
  perLevel: [[SHIFTER, "D1", 5, [3.3, 1.8]]],
  pinsOnBoards: [
    [[ESP, "Raspberry Pi 5", "RDK X5"]],
    { args: [[ESP, "Raspberry Pi 5", "RDK X5", "RDK X3"]], absent: ["RDK X5", "RDK X3"] },
  ],
  boardWhat: [
    [P(UNO, "D1"), ESP_IO18, fig(5), [ESP]],
    { args: [P(UNO, "D1"), ESP_IO18, fig(5, true), [ESP, MOD]], absent: [ESP, MOD] },
  ],
  boardWhy: [
    [false, [ESP], [], fig(5)],
    [true, [ESP], [MOD], fig(5)],
    [true, [], [MOD], fig(3.3, true)],
    { args: [true, [ESP, "Raspberry Pi 5"], [MOD], fig(5)], absent: [ESP, "Raspberry Pi 5", MOD] },
  ],
  sendsMixed: [[P("HC-SR04 ultrasonic sensor", "Echo"), fig(5), [P(ESP, "IO23")], [P(MOD, L("GPIO17 (pin 11)"))]]],
  sends: [[P("HC-SR04 ultrasonic sensor", "Echo"), fig(5), [P(ESP, "IO23")], false], [P(UNO, "D1"), fig(5, true), [P(ESP, "IO23"), P(ESP, "IO22")], true]],
  why: [[false, "IO23", [ESP]], [true, undefined, [ESP, MOD]]],
  lowWhat: [
    [P(ESP, "IO18"), fig(3.3), "A4988 stepper driver", ["STEP"], fig(3.5), false],
    [ESP, fig(3.3), "A4988 stepper driver", ["STEP", "DIR", "EN"], fig(3.5), false],
    [P(MOD, L("GPIO17 (pin 11)")), fig(1.8, true), "L298N motor driver", ["IN1", "IN2"], fig(2.3, true), true],
    [ESP, fig(3.3), "A4988 stepper driver", 8, fig(3.5), false],
  ],
  lowWhy: [[false, ["A4988 stepper driver"]], [true, ["A4988 stepper driver", "L298N motor driver"]]],
  lowPowerFix: [
    [[P("A4988 stepper driver", "VDD")], P(ESP, "3V3"), fig(3), fig(5.5)],
    [[P("A4988 stepper driver", "VDD"), P("A4988 stepper driver 2", "VDD")], P(ESP, "3V3"), fig(3), fig(5.5)],
  ],
  upOne: [[SHIFTER, L("GPIO17 (pin 11)"), "IN1", 1.8, 5, 1], [SHIFTER, "IO18", "STEP", 3.3, 5, 2]],
  upNamed: [
    [SHIFTER, "IO18", ["IN1", "IN2"], 3.3, 5, [1, 2]],
    [SHIFTER, "IO18", ["IN1", "IN2", "IN3"], 3.3, 5, [1, 2, 3]],
    [SHIFTER, "IO18", ["IN1", "IN2", "IN3"], 3.3, 5, [1, 3, 4]],
  ],
  upPerPin: [[SHIFTER, "IO18", 3.3, 5], [SHIFTER, "IO18", 3.3, undefined]],
  upPairs: [
    [SHIFTER, [{ from: "IO18", to: "STEP", channel: 1 }, { from: "IO19", to: "DIR", channel: 2 }], 3.3, 5],
    [SHIFTER, [{ from: "IO18", to: "STEP", channel: 2 }, { from: "IO19", to: "DIR", channel: 4 }], 3.3, 5],
  ],
  upPerSignal: [[SHIFTER, 3.3, 5], [SHIFTER, 1.8, undefined]],
  switchOver: [
    { args: ["Push button (6x6 mm)", "pressed", "", "", P("Raspberry Pi Pico 2", L("VBUS (pin 40)")), L("GP15 (pin 20)"), fig(5), false], absent: ["pressed"] },
    { args: ["Push button (6x6 mm)", "pressed", "", "", P("Raspberry Pi Pico 2", L("VSYS (pin 39)")), L("GP15 (pin 20)"), fig(5, true), true], absent: ["pressed"] },
    { args: ["5 V relay module (1 channel)", "on", "COM", "NO", LIPO_PLUS, P(UNO, "D2"), fig(8.4), false], absent: ["on", "COM", "NO"] },
    { args: ["5 V relay module (1 channel)", "off", "COM", "NC", UNO_5V, P(ESP, "IO18"), fig(5), false], absent: ["off", "COM", "NC"] },
    { args: ["Limit switch (micro switch)", "released", "COM", "NC", UNO_5V, P(ESP, "IO18"), fig(5), false], absent: ["released", "COM", "NC"] },
  ],
  switchOverFix: [
    { args: [L("VBUS (pin 40)"), L("GP15 (pin 20)"), { up: "Pin.PULL_UP", down: null, rail: null, downMax: 8.2 } as PullAdvice, true], absent: [8.2] },
    { args: [LIPO_PLUS, "D2", { up: "INPUT_PULLUP", down: null, rail: "5V", downMax: null } as PullAdvice, false], absent: ["5V"] },
    { args: [LIPO_PLUS, "D2", { up: "INPUT_PULLUP", down: null, rail: "5V", downMax: null } as PullAdvice, false, true], absent: ["5V"] },
  ],
  downPerSignal: [[SHIFTER, 5, 3.3], [SHIFTER, 5, undefined]],
  downMove: [
    [[{ pins: ["IO18"], from: "HV1", to: "LV1" }], 3.3],
    [[{ pins: ["IO18", "IO19"], from: "HV2", to: "LV2" }], 1.8],
  ],
  upMove: [
    ["A4988 stepper driver", [{ pins: ["STEP"], from: "LV1", to: "HV1" }], 5],
    ["A4988 stepper driver", [{ pins: ["STEP", "DIR"], from: "LV1", to: "HV1" }, { pins: ["EN"], from: "LV2", to: "HV2" }], 5],
  ],
};

const wrongPlaceCases: Cases<typeof powerWrongPlaceMessages.zh> = {
  movePin: [[L("Signal"), "V+", fig(4.8), fig(6)]],
  buck: [["LM2596 buck converter", 5, "+", "IN+", "OUT+", "VCC"]],
  moveTo: [[P(ESP, "5V"), fig(5)]],
  useBatteries: [[["6×AA battery pack", "2S LiPo battery"]]],
  useSupply: [[fig(12), fig(20)]],
  shortWhat: [[LIPO_PLUS, P("2S LiPo battery", "−")]],
  shortWhy: "text",
  shortFix: "text",
  signalWhat: [
    [PACK_PLUS, [P(UNO, "D3")], { reserved: false }],
    [PACK_PLUS, [P(UNO, "D3"), P(UNO, "D4")], { reserved: false }],
    [PACK_PLUS, [P(UNO, "AREF")], { reserved: true }],
    [PACK_PLUS, [P(UNO, "AREF"), P(UNO, "IOREF")], { reserved: true }],
    [PACK_PLUS, [P("RDK S100", L("UART2_TX (pin 8, off)"))], { reserved: false, switched: SW6 }],
  ],
  signalWhy: [[false, false, [UNO]], [true, false, [UNO]], [true, true, [UNO, ESP]]],
  signalFix: [["D3"]],
  highWhat: [
    [LIPO_PLUS, true, fig(8.4), [UNO_5V], fig(5.5)],
    [LIPO_PLUS, false, fig(8.4, true), [P("HC-SR04 ultrasonic sensor", "VCC"), P("HC-SR04 ultrasonic sensor 2", "VCC")]],
  ],
  highWhy: [[false, [UNO]], [true, [UNO, ESP]]],
  highFix: [["VCC", fig(4.5), fig(5.5)]],
  tiedItem: [[UNO_5V, fig(5)]],
  tiedOthers: [[2]],
  tiedWhat: [[false, [`${UNO_5V}（5 V）`, `${PACK_PLUS}（4.8 V）`]], [true, [UNO_5V, PACK_PLUS, "另外 2 个"]]],
  tiedWhy: [[false, [UNO, "4×AA battery pack"]], [true]],
  tiedFix: [
    [[{ cable: false, name: UNO_5V }, { cable: false, name: PACK_PLUS }]],
    [[{ cable: true, name: X5_USB }, { cable: true, name: P("RDK X5 2", partText("zh", "rdk-x5").port("usb")) }]],
    [[{ cable: true, name: X5_USB }, { cable: false, name: PACK_PLUS }]],
  ],
  tiedFixAll: [[false], [true]],
  backWhat: [[P(MOD, L("5V (pin 2)")), P("LM2596 buck converter", "OUT+"), MOD, "DC+"]],
  backWhySetting: [[MOD, L("5V (pin 2)"), "DC+", U112], [MOD, L("5V (pin 2)"), "DC+", { label: OWN, jumper: false }]],
  backWhy: [[UNO, "5V", "VIN", 5]],
  backFix: [[UNO, P(UNO, "VIN"), P("LM2596 buck converter", "OUT+")]],
  ownWhat: [
    { args: [MOD, U112, { own: OWN }], absent: [OWN] },
    { args: [MOD, U112, { pin: "DC+", pinName: P(MOD, "DC+") }], absent: [P(MOD, "DC+")] },
  ],
  ownWhy: [
    [U112, { own: OWN }],
    { args: [U112, { pin: "DC+", pinName: P(MOD, "DC+") }], absent: [P(MOD, "DC+")] },
    [{ label: OWN, jumper: false }, { own: OWN }],
  ],
  waysWhat: [[ESP, true, [P("LM2596 buck converter", "OUT+")]], [ESP, false, [P("LM2596 buck converter", "OUT+"), P("2S LiPo battery", "+")]]],
  waysWhy: [[true, ["5V", "3V3"]], [false, ["5V", "3V3"]]],
  waysFixUsb: [["由 USB 供电"]],
  waysFix: [[P("LM2596 buck converter", "OUT+"), P(ESP, "3V3")]],
  ownFix: [
    { args: [U112, { own: OWN }], absent: [] },
    { args: [U112, { pin: "DC+", pinName: P(MOD, "DC+") }], absent: ["DC+"] },
    [{ label: OWN, jumper: false }, { own: OWN }],
  ],
  lowWhat: [[PACK_PLUS, fig(6), [P(UNO, "VIN")], fig(7)], [P(ESP, "3V3"), fig(3.3), [P("HC-SR04 ultrasonic sensor", "VCC"), P("HC-SR04 ultrasonic sensor 2", "VCC")], fig(4.5, true)]],
  lowWhy: [[[UNO]]],
  lowSplit: "text",
  swapWhat: [[SHIFTER, fig(5), fig(3.3)]],
  swapWhy: [[SHIFTER, fig(3.3)]],
  swapFix: [[UNO_5V, P(ESP, "3V3")]],
};

const currentCases: Cases<typeof tooMuchCurrentMessages.zh> = {
  feedFix: [
    [{ feed: P("Bus Servo Adapter (A)", "DC+"), ground: "DC−", total: fig(5400), parts: ["STS3215 bus servo", "STS3215 bus servo 2"], via: "DC+" }],
    {
      args: [{ feed: P("Bus Servo Adapter (A)", "DC+"), pack: "2S LiPo battery", total: fig(2700), parts: ["STS3215 bus servo"], via: "DC+" }],
      absent: [2700],
    },
    {
      args: [{ feed: P("Bus Servo Adapter (A)", "DC+"), total: fig(8100, true), parts: ["STS3215 bus servo", "STS3215 bus servo 2", "STS3215 bus servo 3"], via: "DC+" }],
      absent: ["STS3215 bus servo", "STS3215 bus servo 2", "STS3215 bus servo 3"],
    },
  ],
  handoverFix: [[12, JACK]],
  plugFix: [[12, fig(1200), JACK]],
  socketWhat: [["Intel RealSense Depth Camera D457", fig(600), GMSL2]],
  socketWhy: [[GMSL_NOUN.kind, fig(550)]],
  socketFix: [[GMSL_NOUN.kind, GMSL_NOUN.takes, fig(550)], [partText("zh", "rdk-s100-camera-board").port("jack"), undefined, fig(550, true)]],
  what: [
    [{ source: UNO_5V, sourceLabel: "5V", loads: [P("SG90 micro servo", "V+")], rails: [], ownRails: true, stalls: true, total: fig(825, true) }],
    [{ source: UNO_5V, sourceLabel: "5V", loads: [P("SG90 micro servo", "V+"), P("SG90 micro servo 2", "V+")], rails: [], ownRails: true, stalls: false, total: fig(1650, true) }],
    {
      args: [{ source: UNO_5V, sourceLabel: "5V", loads: ["a", "b", "c"], rails: ["3.3V"], ownRails: true, stalls: false, total: fig(170, true) }],
      absent: ["a", "b", "c"],
    },
    {
      args: [{ source: P("LM2596 buck converter", "OUT+"), sourceLabel: "OUT+", loads: ["a", "b", "c"], rails: [P(UNO, "3.3V")], ownRails: false, stalls: false, total: fig(170) }],
      absent: ["a", "b", "c"],
    },
    { args: [{ source: LIPO_PLUS, sourceLabel: "+", loads: ["a", "b", "c"], rails: [], ownRails: true, stalls: false, total: fig(8100, true) }], absent: ["a", "b", "c", "+"] },
  ],
  why: [
    [{ source: UNO_5V, budget: fig(400, true), rails: [], ownRails: true, may: true, board: UNO }],
    [{ source: UNO_5V, budget: fig(120, true), rails: ["3.3V"], ownRails: true, may: true, board: UNO }],
    [{ source: P("LM2596 buck converter", "OUT+"), budget: fig(60), rails: [P(UNO, "3.3V"), P(ESP, "3V3")], ownRails: false, may: false, board: "LM2596 buck converter" }],
  ],
  groundOf: [[UNO]],
  ownSupplyFix: [
    [["RDK X3"], fig(2500, true), P("LM2596 buck converter", "OUT−")],
    { args: [["SG90 micro servo", "SG90 micro servo 2", "MG996R servo"], fig(3000, true), P(UNO, "GND")], absent: ["SG90 micro servo", "SG90 micro servo 2", "MG996R servo"] },
  ],
  secondPackFix: [[["SG90 micro servo"], "4×AA battery pack", P("4×AA battery pack", "−")]],
  ownPackFix: [[["SG90 micro servo", "SG90 micro servo 2"], "6×AA battery pack", P(UNO, "GND")]],
};

checkModule("shared", sharedMessages.en, sharedMessages.zh, sharedCases);
checkModule("motor-on-pin", motorOnPinMessages.en, motorOnPinMessages.zh, motorCases);
checkModule("voltage-mismatch", voltageMismatchMessages.en, voltageMismatchMessages.zh, voltageCases);
checkModule("power-wrong-place", powerWrongPlaceMessages.en, powerWrongPlaceMessages.zh, wrongPlaceCases);
checkModule("too-much-current", tooMuchCurrentMessages.en, tooMuchCurrentMessages.zh, currentCases);
const TT = ["TT gear motor", "TT gear motor 2"];
const DRIVER = "L298N motor driver";
const channelCases: Cases<typeof driverChannelMessages.zh> = {
  what: [
    [{ motors: TT, driver: DRIVER, outputs: ["OUT1", "OUT2"], total: fig(3000, true), stalls: true }],
    { args: [{ motors: ["a", "b", "c"], driver: DRIVER, outputs: ["OUT1", "OUT2"], total: fig(4500), stalls: false }], absent: ["a", "b", "c"] },
  ],
  whatEach: [[{ driver: DRIVER, outputs: [["OUT1", "OUT2"], ["OUT3", "OUT4"]], total: fig(3000, true), stalls: true }]],
  why: [[DRIVER, fig(2000)]],
  spareFix: [[["TT gear motor 2"], ["OUT3", "OUT4"], DRIVER]],
  secondFix: [[TT, DRIVER, false, fig(3000, true)], { args: [["a", "b", "c"], DRIVER, true, fig(6000)], absent: ["a", "b", "c"] }],
};
checkModule("too-much-current, a driver's channels", driverChannelMessages.en, driverChannelMessages.zh, channelCases);
const runningCases: Cases<typeof runningDrawMessages.zh> = {
  what: [["LiPo", fig(1182, true), fig(1000, true)], ["LiPo", fig(5200), fig(5000)]],
  why: [[["L298N", "TT gear motor"], true], [["L298N"], false]],
  packFix: [["LiPo", "2S LiPo"]],
  fix: [[fig(1182, true), true], [fig(5200), false]],
};
checkModule("too-much-current, everything a supply feeds", runningDrawMessages.en, runningDrawMessages.zh, runningCases);
const ratedCases: Cases<typeof motorVoltageMessages.zh> = {
  what: [
    [{ motors: TT, driver: DRIVER, volts: fig(12), supply: P("LiPo", "+"), rated: fig(6) }],
    [{ motors: ["TT gear motor"], volts: fig(11.1, true), supply: P("LiPo", "+"), rated: fig(6, true) }],
    { args: [{ motors: ["a", "b", "c"], volts: fig(12), supply: P("LiPo", "+"), rated: fig(6) }], absent: ["a", "b", "c"] },
  ],
  why: "text",
  packFix: [[P(DRIVER, "+12V"), "LiPo", 12]],
  converterFix: [["LM2596", fig(6)]],
  fix: [[fig(6), 12]],
};
checkModule("power-wrong-place, a motor's rating", motorVoltageMessages.en, motorVoltageMessages.zh, ratedCases);
checkModule("missing-ground", missingGroundMessages.en, missingGroundMessages.zh, groundCases);

describe("Chinese hedges and verdicts (fix round 1)", () => {
  const vm = voltageMismatchMessages.zh;
  it("sendsMixed names each group beside its own verdict", () => {
    const a = P(ESP, "IO23");
    const b = P(ESP, "IO22");
    const c = P(MOD, L("GPIO17 (pin 11)"));
    const out = vm.sendsMixed(P("HC-SR04 ultrasonic sensor", "Echo"), fig(5), [a, b], [c]);
    const firm = sharedMessages.zh.list([a, b]);
    expect(out).toContain(`${firm}（承受不了 5 V）`);
    expect(out).toContain(`${c}（可能`);
    expect(out).not.toMatch(/前者|后者/);
    // One 和, inside the firm list: the two groups never run together.
    expect(out.match(/和/g) ?? []).toHaveLength(1);
  });

  it("estimates drop 只能, as the English drops \"only\"", () => {
    expect(motorOnPinMessages.zh.ioWhy("D5", fig(40, true))).toContain("约能提供 40 mA");
    expect(motorOnPinMessages.zh.ioWhy("D5", fig(40, true))).not.toContain("只能");
    expect(motorOnPinMessages.zh.ioWhy("D5", fig(20))).toContain("只能提供 20 mA");
    const why = (estimate: boolean) =>
      tooMuchCurrentMessages.zh.why({ source: UNO_5V, budget: fig(400, estimate), rails: [], ownRails: true, may: estimate, board: UNO });
    expect(why(true)).toContain("大约能提供 400 mA");
    expect(why(true)).not.toContain("只能");
    expect(why(false)).toContain("只能提供 400 mA");
  });

  it("a fed-back regulator can be damaged (可能会), not surely", () => {
    expect(powerWrongPlaceMessages.zh.backWhy(UNO, "5V", "VIN", 5)).toContain("可能会损坏");
  });

  it("instructions read as instructions", () => {
    const pw = powerWrongPlaceMessages.zh;
    expect(pw.tiedFix([{ cable: false, name: UNO_5V }])).toMatch(/^只用一个电源给这些元件供电：/);
    expect(pw.tiedFixAll(true)).toMatch(/^只用一个电源给这些元件供电：/);
    expect(pw.backFix(UNO, P(UNO, "VIN"), P("LM2596 buck converter", "OUT+"))).toMatch(/^只用一种方式给 Arduino Uno R3 供电：/);
    expect(pw.ownWhat(MOD, U112, { own: OWN })).toMatch(/^RDK X3 Module 插着跳线帽（“U112 已插跳线帽”已打开），/);
  });
});

describe("Chinese motor output wording (final review)", () => {
  it("names the driver output first, then says it is a motor output", () => {
    const out = P("L298N motor driver", "OUT1");
    expect(motorOnPinMessages.zh.outputWhat(out, [UNO_D5])).toBe(`${out}（电机输出）连接到了 ${UNO_D5}。`);
  });
});

describe("Chinese naming", () => {
  it("joins with 、 and 和 (或), spaced next to Latin names only", () => {
    const zh = sharedMessages.zh;
    expect(zh.list(["D5", "D6", "D7"])).toBe("D5、D6 和 D7");
    expect(zh.list(["D5", "D6"], "or")).toBe("D5 或 D6");
    expect(zh.list(["左电机", "右电机"])).toBe("左电机和右电机");
    expect(zh.possessive(UNO, "D5")).toBe("Arduino Uno R3 的 D5");
    expect(zh.possessive("左电机", "M+")).toBe("左电机的 M+");
  });

  it("a part that can't be found is 某个元件, and A part in English", () => {
    const design = RULE_FIXTURES[0].build();
    const ctx = { design, nets: [], power: analyzePower(design, []) };
    expect(partName({ ...ctx, lang: "zh" }, "no-such-part")).toBe("某个元件");
    expect(partName({ ...ctx, lang: "en" }, "no-such-part")).toBe("A part");
    expect(labelOn({ ...ctx, lang: "zh" }, "no-such-part", "D5")).toBe("某个元件的 D5");
  });
});

// ---------------------------------------------------------------------------
// The rule fixtures, end to end.

const RULES_1_TO_5: RuleId[] = [
  "motor-on-pin",
  "voltage-mismatch",
  "power-wrong-place",
  "too-much-current",
  "missing-ground",
];

describe("rules 1–5 in Chinese, end to end", () => {
  afterEach(() => setTestParts(null));

  for (const f of RULE_FIXTURES.filter((x) => RULES_1_TO_5.includes(x.rule))) {
    it(f.name, () => checkFixture(f, RULES_1_TO_5));
  }

  it("covers every rule 1–5", () => {
    const covered = new Set(RULE_FIXTURES.map((f) => f.rule));
    for (const r of RULES_1_TO_5) expect(covered.has(r), r).toBe(true);
  });
});
