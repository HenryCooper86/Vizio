// Chinese warnings for rules 6–9 (outputs fighting, unfinished, pin
// capability, plug fit). As for rules 1–5: every Chinese message is called
// directly with sample values, then the rule fixtures check the wiring end to
// end in both languages. The end-to-end pass runs over every fixture and
// every rule, since a rule 1–5 fixture can raise a rule 6–9 warning too.

import { afterEach, describe, expect, it } from "vitest";
import type { RuleId } from "../../checks/types";
import { CATALOG, setTestParts } from "../../parts/catalog";
import { partText, pinLabelText, portTypeLabel } from "../partText";
import { RULE_FIXTURES } from "./fixtures";
import { checkFixture, checkModule, type Cases } from "./messageTests";
import { outputsFightingMessages } from "./outputsFighting";
import { pinCapabilityMessages } from "./pinCapability";
import { plugFitMessages } from "./plugFit";
import type { PullAdvice } from "./pull";
import { sharedMessages } from "./shared";
import { unfinishedMessages } from "./unfinished";

const P = sharedMessages.zh.possessive;
/** Pin labels as the rules pass them in, in Chinese. */
const L = (label: string) => pinLabelText("zh", label);
const UNO = "Arduino Uno R3";
const ESP = "ESP32 DevKitC";
const MEGA = "Arduino Mega 2560 Rev3";
const HC = "HC-SR04 ultrasonic sensor";
const HC2 = "HC-SR04 ultrasonic sensor 2";
const LD19 = "LD19 LiDAR";
const ADAPTER = "Bus Servo Adapter (A)";
const MOD = "RDK X3 Module";
const S100 = "RDK S100";
const fig = (value: number, estimate = false) => ({ value, estimate });
/** Pull advice as rule 8 passes it in (src/checks/pullPhrase.ts). */
const ESP_PULL: PullAdvice = { up: "INPUT_PULLUP", down: "INPUT_PULLDOWN", rail: "3V3", downMax: null };
const UNO_PULL: PullAdvice = { up: "INPUT_PULLUP", down: null, rail: "5V", downMax: null };
const PICO_PULL: PullAdvice = { up: "Pin.PULL_UP", down: null, rail: L("3V3(OUT) (pin 36)"), downMax: 8.2 };
const RDK_PULL: PullAdvice = { up: null, down: null, rail: L("3V3 (pin 1)"), downMax: null };
/** Port type labels as the rules pass them in, in Chinese. */
const T = (t: Parameters<typeof portTypeLabel>[1]) => portTypeLabel("zh", t);

// Part text in Chinese, as the rules pass it in.
const CAM = partText("zh", "pi-camera-module-3").port("cam");
const GMSL = partText("zh", "realsense-d457").port("gmsl");
const PI_USB = partText("zh", "raspberry-pi-5").port("usb");
const X5_USB = partText("zh", "rdk-x5").port("usb");
const JACK = partText("zh", "rdk-s100").port("jack");
const BUS1 = partText("zh", "sts3215").port("bus1");
const BUS2 = partText("zh", "sts3215").port("bus2");
const USB_ON = partText("zh", "arduino-uno-r3").setting("usb").label;
const EN_JUMPERS = partText("zh", "l298n").setting("enJumpers").label;
const SW6 = partText("zh", "rdk-s100").setting("sw").label;
const SW6_I2C = partText("zh", "rdk-s100").option("sw", "i2c");
const SW6_UART = partText("zh", "rdk-s100").option("sw", "uart");
const JUMPER = partText("zh", "bus-servo-adapter").setting("jumper").label;
const JUMPER_A = partText("zh", "bus-servo-adapter").option("jumper", "a");
const DC_TODO = partText("zh", "bus-servo-adapter").todoFix("dc-plus")!;

const fightingCases: Cases<Omit<typeof outputsFightingMessages.zh, "address" | "select">> = {
  what: [[[P(HC, "Echo"), P(HC2, "Echo")]], [[P(HC, "Echo"), P(HC2, "Echo"), P("HC-SR04 ultrasonic sensor 3", "Echo")]]],
  why: "text",
  moveFix: [[P(HC2, "Echo"), "IO34", ESP]],
  fix: "text",
};
/** The I²C address branch's words (R218), a table of its own inside the rule's. */
const addressCases: Cases<typeof outputsFightingMessages.zh.address> = {
  what: [[["BME280", "BME280 2"], "0x77"], [["BME280", "BME280 2", "BME280 3"], "0x77"]],
  why: "text",
  pinFix: [["AD0", "3V3", "0x69"]],
  unpinFix: [["AD0", "0x68"]],
  jumperFix: [["PCA9685 2", "0x41"]],
  unitFix: [["OLED 2", "0x3D"]],
  holdFix: [["SHDN"]],
  busFix: [["OLED 2", "27", "28", "RDK X5"]],
  fix: [["OLED 2"]],
};
/** The chip select branch's words (R221). */
const selectCases: Cases<typeof outputsFightingMessages.zh.select> = {
  what: [[["OLED CS", "OLED 2 CS"], "D10"]],
  groundWhat: [[["OLED CS", "OLED 2 CS"]], [["OLED CS", "OLED 2 CS", "OLED 3 CS"]]],
  why: "text",
  heldWhat: [["OLED CS", ["OLED 2"]], ["OLED CS", ["OLED 2", "OLED 3"]]],
  heldWhy: "text",
  fix: [[["OLED 2 CS"], ["D4"], "Uno"], [["OLED 2 CS", "OLED 3 CS"], ["D4", "D7"], "Uno"], [["OLED 2 CS"], ["D4"], "Uno", "BSS138"], [["OLED 2 CS", "OLED 3 CS"], ["D4", "D7"], "Uno", "BSS138"]],
  fullFix: [[["OLED 2 CS"], "Uno"], [["OLED 2 CS", "OLED 3 CS"], "Uno"]],
};

const zhU = unfinishedMessages.zh;
const STEP_FEED = zhU.step("feed", ["VCC"]);
const STEP_GND = zhU.step("ground", ["GND"]);
const WIRE_BATTERY = zhU.wireBattery(["5V", "VIN"]);

const unfinishedCases: Cases<typeof unfinishedMessages.zh> = {
  portWhat: [["RDK X5 PoE Module", "PoE"], ["Raspberry Pi Camera Module 3", CAM]],
  portWhy: [["RDK X5 PoE Module", "PoE"]],
  portMadeFor: [["PoE", "RDK X5", T("poe-header")], [CAM, "RDK X5", T("csi-22")]],
  portInto: [[CAM, ["Raspberry Pi 5", "RDK X5", "RDK X3 Module"]], [GMSL, ["RDK S100 Camera Expansion Board"]]],
  intoPort: [["15PIN", ["Raspberry Pi Camera Module 3"]]],
  portType: [[CAM, T("csi-15")]],
  noPower: [[UNO]],
  noPowerNeeds: [[HC, ["Trig", "Echo"]]],
  needs: [[HC, ["GND"]], [HC, ["VCC", "GND", "Trig", "Echo"]]],
  pinsWhy: [[HC, true], [HC, false]],
  minusWhy: [["9 V battery"]],
  minusFix: [["−", "Arduino Uno R3's GND"]],
  minusFixLoad: [["−"]],
  powerWhy: [[UNO]],
  channelWhat: [
    [[P("A4988 stepper driver", "STEP")], 1, "Logic level shifter (4-channel)", "LV1", "HV1", false, false],
    [[P("A4988 stepper driver", "STEP 和 DIR")], 2, "Logic level shifter (4-channel)", "HV2", "LV2", true, false],
  ],
  channelWhy: [[["STEP"], false], [["STEP", "DIR"], false]],
  channelFix: [["HV1", "HV", ["STEP"], false], ["LV2", "LV", ["STEP", "DIR"], false]],
  channelBothWhat: [[[P("A4988 stepper driver", "STEP 和 DIR")], 1, "Logic level shifter (4-channel)", "LV1", "HV1", false]],
  channelBothFix: [["LV1", "HV1"]],
  step: [
    { args: ["feed", ["VCC"]], absent: ["feed"] },
    { args: ["out", ["+5V"]], absent: ["out"] },
    { args: ["out", ["OUT+", "+5V"]], absent: ["out"] },
    { args: ["ground", ["GND"]], absent: ["ground"] },
    { args: ["signal", ["Trig", "Echo"]], absent: ["signal"] },
    { args: ["motorIn", ["M+", "M−"]], absent: ["motorIn"] },
    { args: ["motorOut", ["OUT1"]], absent: ["motorOut"] },
  ],
  restStep: [[["XDA", "XCL"]]],
  wiring: [
    [[STEP_FEED, STEP_GND], []],
    [[STEP_GND], [DC_TODO]],
    { args: [[], [DC_TODO]], same: true },
  ],
  pinsSlot: [[["DC+", "DC−"]], { args: [["DC−"]], same: true }],
  powerFirst: [[UNO, "VCC"], [ADAPTER, BUS1]],
  connectFirst: [["RDK X3 Camera Adapter", "24PIN", CAM]],
  plugMade: [["12 V Power Supply", JACK]],
  plugBarrel: [[12, "6.0 × 2.5 mm", JACK]],
  plugGeneric: [["USB-C", "RDK X5 Power Adapter", PI_USB]],
  turnOn: [[USB_ON, true], [USB_ON, false]],
  wireFrom: [[P("RDK X5 PoE Module", "5V"), L("5V (pin 2)")]],
  wireBattery: [[["5V", "VIN"]], [["VCC"]]],
  wireSupplies: [
    [[{ label: "DC+", min: fig(12), max: fig(20) }]],
    [[{ label: "DC+", min: fig(11.4, true), max: fig(12.6, true) }, { label: L("5V (pin 2)"), min: fig(4.8, true), max: fig(5.2, true) }]],
  ],
  orBoardPin: [[WIRE_BATTERY]],
  ways: [[[zhU.plugMade("12 V Power Supply", JACK), zhU.turnOn(USB_ON, true), WIRE_BATTERY]], [[WIRE_BATTERY]]],
  plugSupply: [[[PI_USB]], [[BUS1, BUS2]]],
  plugIntoBoard: [[[CAM], [T("csi-15")]]],
  plugIntoParts: [[[GMSL], ["RDK S100 Camera Expansion Board"]]],
  plugIntoAny: [[[BUS1, BUS2], [ADAPTER], ["STS3215 bus servo"]], [[BUS1], [ADAPTER], []]],
};

const pinCases: Cases<typeof pinCapabilityMessages.zh> = {
  move: [
    { args: [{ kind: "cap", cap: "pwm" }, ["D3", "D5", "D6"], false], absent: ["cap", "pwm"] },
    { args: [{ kind: "cap", cap: "uart-rx" }, [L("UART_RXD (pin 10)")], false], absent: ["cap", "uart-rx"] },
    { args: [{ kind: "caps", caps: ["pwm", "uart-tx"], many: true }, ["IO4", "IO13"], true], absent: ["caps", "pwm", "uart-tx"] },
    { args: [{ kind: "caps", caps: ["pwm", "uart-tx"] }, ["IO4"], false], absent: ["caps", "pwm", "uart-tx"] },
    { args: [{ kind: "send", many: true }, ["IO4", "IO13", "IO14"], true], absent: ["send"] },
    { args: [{ kind: "send" }, ["IO4"], false], absent: ["send"] },
    { args: [{ kind: "free" }, ["D2"], false], absent: ["free"] },
    { args: [{ kind: "digital" }, ["A0", "D4"], true], absent: ["digital"] },
    { args: [{ kind: "digital", many: true }, ["A0", "D4"], true], absent: ["digital"] },
  ],
  moveNone: [{ args: [{ kind: "cap", cap: "pwm" }, UNO], absent: ["cap", "pwm"] }],
  moveTo: [["5V"]],
  removeWire: "text",
  i2cFix: [[["SDA → A4", "SCL → A5"], UNO]],
  noI2c: [[UNO]],
  jumperWhat: [[P("L298N motor driver", "ENA"), P(UNO, "D9"), "ENA"]],
  jumperWhy: [["ENA", "D9"]],
  jumperFix: [["ENA", EN_JUMPERS, "D9"], ["ENA", undefined, "D9"]],
  switchedWhat: [[L("UART2_RX (pin 10, off)"), S100, SW6, SW6_I2C]],
  switchedWhy: [[S100, P(LD19, "Tx")], [S100, undefined]],
  switchedFix: [[SW6, SW6_UART, false], [JUMPER, JUMPER_A, true]],
  reservedWhat: [["CLK (GPIO6)", ESP]],
  reservedWhy: [[P("SG90 micro servo", L("Signal")), ESP], [undefined, UNO]],
  notCapPin: [{ args: [P(LD19, "Tx"), P("RDK X5", L("GPIO17 (pin 11)")), "uart-rx"], absent: ["uart-rx"] }],
  noCap: [{ args: [P(ADAPTER, "TX"), P(ESP, "RX (GPIO3)"), "uart-tx"], absent: ["uart-tx"] }],
  notI2c: [[P("MPU-6050 gyro and accelerometer", "SDA"), P(UNO, "D2")]],
  i2cWhy: [["MPU-6050 gyro and accelerometer"]],
  spiWhy: [["NRF24L01 radio module"]],
  busSharedWhat: [[P("NRF24L01 radio module", "MOSI"), P("NRF24L01 radio module", "CE"), P(MEGA, "D51")]],
  busSharedWhy: [{ args: ["spi-mosi", "CE"], absent: ["spi-mosi"] }, { args: ["i2c-sda", "Trig"], absent: ["i2c-sda"] }],
  busSharedFix: [["CE", "把导线移到空闲的信号引脚：D2。"]],
  pwmWhy: [["SG90 micro servo", L("Signal"), "D4"]],
  needsWhy: [{ args: [ADAPTER, "uart-tx", "TX", "RX (GPIO3)"], absent: ["uart-tx"] }],
  serialWhy: [[LD19, "Tx", L("GPIO17 (pin 11)")]],
  serialSplitWhat: [[ADAPTER, "Raspberry Pi 5", { pin: "TX", io: L("GPIO4 (pin 7)"), port: "UART2" }, { pin: "RX", io: L("GPIO9 (pin 21)"), port: "UART3" }]],
  serialSplitWhy: [[ADAPTER, "Raspberry Pi 5"]],
  serialSplitFix: [[L("GPIO9 (pin 21)"), L("GPIO5 (pin 29)"), "UART2"]],
  serialSplitFixBoth: [["UART2", L("GPIO4 (pin 7)"), L("GPIO5 (pin 29)")]],
  noReceiveWhat: [[P("NEO-6M GPS module", "TxD"), P(MEGA, "D22"), MEGA]],
  noReceiveWhy: [
    [MEGA, "D22", false, ["D19", "D17", "D15"], ["D10–D13", "D50–D53", "A8–A15"]],
    { args: [MEGA, "D0", true, ["D19", "D17", "D15"], ["D10–D13"]], absent: [MEGA, "D19", "D17", "D15", "D10–D13"] },
  ],
  noReceiveFix: [["D22", ["D19", "D17", "D15", "D10"]]],
  noReceiveFixNone: [["D22", MEGA]],
  serialPairWhat: [["HC-05 Bluetooth module", { pin: "TXD", io: "D19", port: "Serial1" }, { pin: "RXD", io: "D5", port: "Serial1" }, "D18"]],
  serialPairWhy: [["HC-05 Bluetooth module", "D19", "Serial1"]],
  serialCrowdWhat: [["ESP32-C3-DevKitM-1", 1, ["NEO-6M GPS module", "HC-05 Bluetooth module"]], ["ESP32 DevKitC", 2, ["a", "b", "c"]]],
  serialCrowdWhy: [["ESP32-C3-DevKitM-1", 1], ["ESP32 DevKitC", 2]],
  serialCrowdFix: [[["HC-05 Bluetooth module"]]],
  inputOnlyWhat: [[P(ESP, "IO34"), [P(HC, "Trig")]], [P(ESP, "IO34"), [P("L298N motor driver", "IN1"), P(HC, "Trig")]]],
  inputOnlyWhy: [["IO34", [HC]], ["IO34", ["L298N motor driver", HC]]],
  analogWhat: [["A6"]],
  analogWhy: [["Arduino Nano", "A6", [P(HC, "Echo")]]],
  floatWhat: [[P(ESP, "IO34"), ["Push button (6x6 mm)"]]],
  floatWhy: [["IO34", true], ["IO34", false]],
  floatFix: [
    { args: [true, "IO34", ["IO32", "IO33"], false, ESP_PULL], absent: ["INPUT_PULLDOWN"] },
    { args: [false, "IO34", ["IO32", "IO33"], true, ESP_PULL], absent: ["INPUT_PULLUP", "3V3"] },
    { args: [true, "IO34", [], false, ESP_PULL], absent: ["INPUT_PULLDOWN"] },
    { args: [true, L("GPIO17 (pin 11)"), ["IO32"], false, RDK_PULL], absent: ["IO32"] },
    { args: [false, L("GP15 (pin 20)"), ["IO32"], false, PICO_PULL], absent: ["IO32", "Pin.PULL_UP", L("3V3(OUT) (pin 36)")] },
  ],
  noPullDownWhat: [[P(UNO, "D2"), true], [P(UNO, "D2"), false]],
  noPullDownWhy: [
    [UNO, "5V", "D2", true, false],
    { args: ["Raspberry Pi Pico 2", L("3V3(OUT) (pin 36)"), L("GP15 (pin 20)"), false, true], absent: [L("3V3(OUT) (pin 36)")] },
  ],
  noPullDownFix: [
    { args: ["5V", "D2", UNO_PULL, true, true], absent: ["5V"] },
    { args: [L("3V3(OUT) (pin 36)"), L("GP15 (pin 20)"), PICO_PULL, false, true], absent: [] },
    { args: [L("VBUS (pin 40)"), L("GP15 (pin 20)"), PICO_PULL, true, false], absent: [L("3V3(OUT) (pin 36)"), 8.2] },
  ],
};

const END_A = P("Raspberry Pi 5", PI_USB);
const END_B = P("RDK X5", X5_USB);

const plugCases: Cases<typeof plugFitMessages.zh> = {
  end: [["Raspberry Pi 5", PI_USB]],
  doesntFitWhat: [[P("Intel RealSense Depth Camera D457", GMSL), P("Raspberry Pi 5", "CAM/DISP 0")]],
  sameTypeWhy: [[T("fakra-c")], [T("gmsl-mini-fakra")]],
  typesWhy: [[T("fakra-c"), T("csi-22")]],
  plugInstead: [[T("csi-24"), P(MOD, "CAM1")], [T("usb-c")]],
  oneOn: [["Raspberry Pi Camera Module 3"]],
  supplyInstead: [["12 V Power Supply", P(S100, JACK)]],
  bridge: [["RDK X3 Camera Adapter", true], ["左转接板", false]],
  bridgeAnother: [["RDK X3 Camera Adapter"]],
  bothWhat: [[END_A, END_B]],
  bothWhy: "text",
  bothFix: [["RDK X5 Power Adapter"], []],
  notMadeWhat: [["RDK X3 Camera Adapter", MOD]],
  notMadeWhy: [[["RDK X3"]], [["RDK X5", S100]]],
  notMadeFix: [["RDK X3", plugFitMessages.zh.straightInto("Raspberry Pi Camera Module 3", P(MOD, "CAM0"))]],
  straightInto: [["Raspberry Pi Camera Module 3", P(MOD, "CAM0")]],
  pickMade: [
    { args: ["adapter", MOD], absent: ["adapter"] },
    { args: ["camera", MOD], absent: ["camera"] },
    { args: ["accessory", MOD], absent: ["accessory"] },
  ],
  sameWayWhat: [[P("Raspberry Pi 5", "HDMI0"), P("Raspberry Pi 4", "HDMI0"), true], [P("Micro OLED HDMI Kit (0.71-inch)", "Micro HDMI 输入"), P("Micro OLED HDMI Kit (0.71-inch) 2", "Micro HDMI 输入"), false]],
  sameWayWhy: [[true], [false]],
  sameWayFix: [[true, P("Micro OLED HDMI Kit (0.71-inch)", "Micro HDMI 输入")], [true], [false, P("Raspberry Pi 5", "HDMI0")], [false]],
};

const { address: addressEn, select: selectEn, ...fightingEn } = outputsFightingMessages.en;
const { address: addressZh, select: selectZh, ...fightingZh } = outputsFightingMessages.zh;
checkModule("outputs-fighting", fightingEn, fightingZh, fightingCases);
checkModule("outputs-fighting, one I²C address", addressEn, addressZh, addressCases);
checkModule("outputs-fighting, one chip select", selectEn, selectZh, selectCases);
checkModule("unfinished", unfinishedMessages.en, unfinishedMessages.zh, unfinishedCases);
checkModule("pin-capability", pinCapabilityMessages.en, pinCapabilityMessages.zh, pinCases);
checkModule("plug-fit", plugFitMessages.en, plugFitMessages.zh, plugCases);

describe("Chinese wording for rules 6–9", () => {
  it("the tutorial's sensor still needs GND, with GND and the part name passed through", () => {
    expect(zhU.needs(HC, ["GND"])).toBe("HC-SR04 ultrasonic sensor 还需要连接：GND。");
    expect(zhU.wiring([STEP_GND], [])).toBe("把 GND 连接到 GND 引脚。");
  });

  it("the wiring fix is one instruction per group, then each part's own to-do", () => {
    expect(zhU.wiring([STEP_FEED, STEP_GND, zhU.step("signal", ["Trig", "Echo"])], [])).toBe(
      "把 VCC 连接到电源，把 GND 连接到 GND 引脚，把 Trig 和 Echo 连接到主板引脚。",
    );
    expect(zhU.wiring([zhU.step("signal", ["TX", "RX"])], [DC_TODO])).toBe(`把 TX 和 RX 连接到主板引脚。${DC_TODO}`);
  });

  it("a pin on the wrong board pin names the board pin, never a bare 它", () => {
    const pc = pinCapabilityMessages.zh;
    expect(pc.notCapPin(P(LD19, "Tx"), P("RDK X5", L("GPIO17 (pin 11)")), "uart-rx")).toBe(
      "LD19 LiDAR 的 Tx 接在 RDK X5 的 GPIO17（11 脚）上，而这个主板引脚不是串口 RX 引脚。",
    );
    expect(pc.noCap(P(ADAPTER, "TX"), P(ESP, "RX (GPIO3)"), "uart-tx")).toBe(
      "Bus Servo Adapter (A) 的 TX 接在 ESP32 DevKitC 的 RX (GPIO3) 上，而这个主板引脚没有串口 TX 功能。",
    );
    expect(pc.notI2c(P("MPU-6050 gyro and accelerometer", "SDA"), P(UNO, "D2"))).toBe(
      "MPU-6050 gyro and accelerometer 的 SDA 接在 Arduino Uno R3 的 D2 上，而这个主板引脚不是 I²C 引脚。",
    );
  });

  it("a generic supply is named by its socket's kind, without 接口", () => {
    expect(zhU.plugGeneric(T("usb-c"), "RDK X5 Power Adapter", PI_USB)).toBe(
      "把 USB-C 电源（例如 RDK X5 Power Adapter）插到它的 USB-C 电源接口上",
    );
  });

  it("the L298N jumper fix names the setting as the part text has it", () => {
    expect(pinCapabilityMessages.zh.jumperFix("ENA", undefined, "D9")).toContain(`“${EN_JUMPERS}”`);
  });

  it("ways to power a part are alternatives, the last after 或者", () => {
    expect(zhU.ways(["甲", "乙", "丙"])).toBe("甲，乙，或者丙。");
    expect(zhU.ways(["甲"])).toBe("甲。");
  });

  it("estimates keep 约, and may keeps 可能", () => {
    expect(zhU.wireSupplies([{ label: "DC+", min: fig(11.4, true), max: fig(12.6, true) }])).toContain("约 11.4–12.6 V");
    expect(outputsFightingMessages.zh.why).toContain("可能");
    expect(pinCapabilityMessages.zh.reservedWhy(undefined, UNO)).toContain("可能会");
    expect(plugFitMessages.zh.bothWhy).toContain("可能");
  });

  it("lists use 、 and 和 (或), spaced only next to Latin names", () => {
    expect(outputsFightingMessages.zh.what([P(HC, "Echo"), P(HC2, "Echo")])).toBe(
      "HC-SR04 ultrasonic sensor 的 Echo 和 HC-SR04 ultrasonic sensor 2 的 Echo 都是输出，却被连在了一起。",
    );
    expect(zhU.wireBattery(["5V", "VIN"])).toBe("把 5V 或 VIN 连接到电池或稳压器");
  });
});

// ---------------------------------------------------------------------------
// The rule fixtures, end to end.

const RULES_6_TO_9: RuleId[] = ["outputs-fighting", "unfinished", "pin-capability", "plug-fit"];
const ALL_RULES: RuleId[] = [
  "motor-on-pin",
  "voltage-mismatch",
  "power-wrong-place",
  "too-much-current",
  "missing-ground",
  ...RULES_6_TO_9,
  "switch-short",
];

describe("every warning in Chinese, end to end", () => {
  afterEach(() => setTestParts(null));

  // Every fixture, rules 1–5's too, is checked for every rule's warnings.
  for (const f of RULE_FIXTURES) {
    it(`${f.rule}: ${f.name}`, () => checkFixture(f, ALL_RULES));
  }

  it("covers every rule 6–9", () => {
    const covered = new Set(RULE_FIXTURES.map((f) => f.rule));
    for (const r of RULES_6_TO_9) expect(covered.has(r), r).toBe(true);
  });
});

describe("the shifter channel note fits 160 characters, longest names included", () => {
  const longest = (names: string[]) => names.reduce((a, b) => (b.length > a.length ? b : a));
  const part = longest(CATALOG.map((d) => d.name));
  const shifter = "Logic level shifter (4-channel)";
  const pins = ["Trig", "Echo", "STEP"];
  for (const lang of ["en", "zh"] as const) {
    const m = unfinishedMessages[lang];
    const own = (a: string, b: string) => sharedMessages[lang].possessive(a, b);
    const targets = [own(part, pins[0]), own(part + " 2", pins[1]), own(part + " 3", pins[2])];
    it(`counts the inputs when naming them runs long (${lang})`, () => {
      const out = [
        m.channelWhat(targets, 3, shifter, "LV1", "HV1", true, true),
        m.channelWhy(pins, true),
        m.channelFix("HV1", "HV", pins, true),
        m.channelBothWhat(targets, 3, shifter, "LV1", "HV1", true),
        m.channelBothFix("LV1", "HV1"),
      ];
      for (const t of out) expect(t.length, t).toBeLessThanOrEqual(160);
    });
  }
});
