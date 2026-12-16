import type { Figure, PartDef, PinDef, SettingValues } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// ST's L298 datasheet (the chip on the module).
const L298 = "https://www.st.com/resource/en/datasheet/l298.pdf";
// Handsontec's datasheet for the common red L298N module.
const MODULE =
  "https://www.handsontec.com/dataspecs/L298N%20Motor%20Driver.pdf";
// ST's L78M datasheet (the module's 78M05 5 V regulator, in DPAK).
const L78M = "https://www.st.com/resource/en/datasheet/l78m.pdf";

// The +12V range depends on whether the 5V regulator jumper is fitted.
//
// Jumper fitted: the 78M05 runs from +12V. "VI = 7 to 20 V" is the input range
// its output is specified for, with a "Vd Dropout voltage … 2 V" (L78M), so it
// needs about 2 V of headroom over 5 V: 7 V. The module sheet says "if your …
// power supply is less than 12V, fit the jumper" (Handsontec), so 12 V is the
// top: above that the regulator overheats (see BUDGET_5V).
const VS_MIN_REG: Figure = { value: 7, source: L78M };
const VS_MAX_REG: Figure = { value: 12, source: MODULE };

// Jumper removed: no on-board regulator. "Power Supply: DC 5 V - 35 V" (module
// datasheet), but the chip's own table says "VS Supply voltage (pin 4) …
// Operative condition … VIH + 2.5 … 46 V" (L298). With 5 V logic (VIH up to
// VSS = 5 V) that is 5 + 2.5 = 7.5 V. The datasheet prints "VIH + 2.5", not
// 7.5, so this is an estimate. (With 3.3 V logic it would be about 5.8 V.)
// The chip itself allows up to 46 V, but the module's capacitors don't, so
// the module's 35 V stays the top.
const VS_MIN_NO_REG: Figure = { value: 7.5, source: L298, estimate: true };
const VS_MAX_NO_REG: Figure = { value: 35, source: MODULE };

// The driver's own draw from +12V with the motors idle. Motor current isn't
// passed through drivers in v1. The L298 datasheet gives "IS Quiescent supply
// current (pin 4) … Ven = H; Vi = H … max 70 mA". With the 5V regulator
// jumper fitted, the chip's logic supply also comes from +12V through the
// 78M05: "ISS Quiescent current from VSS … Ven = H; Vi = L … max 36 mA". Both
// are datasheet maxima, so their sum is an upper bound:
//   70 + 36 = 106 mA.
const VS_DRAW_REG: Figure = { value: 106, source: L298 };
const VS_DRAW_NO_REG: Figure = { value: 70, source: L298 };

// Typical quiescent currents, from the same table: "IS … Ven = H; Vi = H … typ
// 50 mA" and "ISS … Ven = H; Vi = L … typ 24 mA". They are the datasheet's
// typical column for the same worst-case input states as the maxima above, so
// their sum is the module's typical draw from +12V with the 5V jumper fitted
// (rulings R47):
//   50 + 24 = 74 mA.
const VS_TYPICAL_REG: Figure = { value: 74, source: L298 };
const VS_TYPICAL_NO_REG: Figure = { value: 50, source: L298 };
const VSS_TYPICAL: Figure = { value: 24, source: L298 };

// The 78M05 output: "Precision 500 mA regulators" (L78M), 5 V.
const VOLTS_5V: Figure = { value: 5, source: L78M };

// Estimate. The 78M05 is rated 500 mA but heat limits it first. From the L78M
// datasheet: DPAK "RthJA … 100 °C/W", operating junction up to 125 °C.
// Assuming 40 °C ambient and the highest supply the jumper allows (12 V, so a
// 7 V drop; the +12V range above enforces that limit):
//   (125 − 40) °C / 100 °C/W = 0.85 W;  0.85 W / 7 V = 121 mA through it.
// Take off the L298's own logic current (36 mA, above): about 85 mA, rounded
// down to 80 mA for whatever is wired to +5V. A lower supply allows more.
const BUDGET_5V: Figure = { value: 80, source: L78M, estimate: true };

// With the jumper removed, +5V becomes the chip's logic supply input:
// "VSS Logic supply voltage (pin 9) … min 4.5 … max 7 V" (L298).
const VSS_MIN: Figure = { value: 4.5, source: L298 };
const VSS_MAX: Figure = { value: 7, source: L298 };
const VSS_DRAW: Figure = { value: 36, source: L298 };

// Inputs are TTL-level: "ViH Input high voltage (pins 5, 7, 10, 12) … min 2.3
// … max VSS" (L298), and the same for the enable pins. They run at VSS = 5 V,
// so 5 V signals are fine and 3.3 V boards (above 2.3 V) usually drive them.
const LOGIC: Figure = { value: 5, source: L298 };
// The minimum high is that ViH, 2.3 V.
const MIN_HIGH: Figure = { value: 2.3, source: L298 };

// "Peak output current (each channel) … DC operation … 2 A" (L298), and the
// module's sheet says the same: "two motors of up to 2A each" (Handsontec).
const CHANNEL: Figure = { value: 2000, source: L298 };

function input(id: string, label: string): PinDef {
  return {
    id,
    label,
    kind: "input",
    group: "control",
    side: "bottom",
    logic: LOGIC,
    tolerant5V: true,
    minHigh: MIN_HIGH,
    required: true,
  };
}

function enable(id: string, label: string, jumpers: boolean): PinDef {
  // With the jumper fitted the enable pin is tied high on the board, so it
  // needs no wire (and shouldn't get one). Without it, a PWM pin sets speed.
  return {
    id,
    label,
    kind: "input",
    group: "control",
    side: "bottom",
    logic: LOGIC,
    tolerant5V: true,
    minHigh: MIN_HIGH,
    ...(jumpers ? {} : { required: true, needs: ["pwm" as const] }),
  };
}

const FROM_VS: NonNullable<PinDef["drawsFrom"]> = {
  pins: ["vs"],
  converter: "linear",
};

function out(id: string, label: string, side: PinDef["side"]): PinDef {
  // Motor current comes from the +12V supply pin, as the datasheet's output
  // stage runs from VS and passes it on unchanged.
  return {
    id,
    label,
    kind: "motor-out",
    group: "motors",
    side,
    drawsFrom: FROM_VS,
  };
}

// Pins as laid out on the module, heatsink at the top: OUT1/OUT2 on the left
// terminal, the power terminal (+12V, GND, +5V) and the control header
// (ENA, IN1–IN4, ENB) along the bottom, OUT3/OUT4 on the right terminal.
function l298nPins(s: SettingValues): PinDef[] {
  const reg = s.reg5v === true;
  const jumpers = s.enJumpers === true;
  return [
    out("out1", "OUT1", "left"),
    out("out2", "OUT2", "left"),
    {
      id: "vs",
      label: "+12V",
      kind: "power-in",
      group: "power",
      side: "bottom",
      minInVolts: reg ? VS_MIN_REG : VS_MIN_NO_REG,
      maxInVolts: reg ? VS_MAX_REG : VS_MAX_NO_REG,
      drawMa: reg ? VS_DRAW_REG : VS_DRAW_NO_REG,
      typicalMa: reg ? VS_TYPICAL_REG : VS_TYPICAL_NO_REG,
      required: true,
    },
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "power",
      side: "bottom",
      required: true,
    },
    reg
      ? {
          id: "5v",
          label: "+5V",
          kind: "power-out",
          group: "power",
          side: "bottom",
          volts: VOLTS_5V,
          maxCurrentMa: BUDGET_5V,
          drawsFrom: FROM_VS,
        }
      : {
          id: "5v",
          label: "+5V",
          kind: "power-in",
          group: "power",
          side: "bottom",
          minInVolts: VSS_MIN,
          maxInVolts: VSS_MAX,
          drawMa: VSS_DRAW,
          typicalMa: VSS_TYPICAL,
          required: true,
        },
    enable("ena", "ENA", jumpers),
    input("in1", "IN1"),
    input("in2", "IN2"),
    input("in3", "IN3"),
    input("in4", "IN4"),
    enable("enb", "ENB", jumpers),
    out("out3", "OUT3", "right"),
    out("out4", "OUT4", "right"),
  ];
}

export const l298n: PartDef = {
  id: "l298n",
  name: "L298N motor driver",
  category: "Drivers",
  description:
    "The common red L298N dual H-bridge module with an onboard 78M05 regulator, a 5V-EN jumper and ENA/ENB jumpers. Its inputs are 5 V logic, but 3.3 V boards usually drive them fine. Keep the 5V jumper fitted only with a supply of 12 V or less.",
  keywords: [
    "l298n",
    "l298",
    "motor driver",
    "h-bridge",
    "h bridge",
    "dual",
    "dc motor",
  ],
  priceUsd: 5,
  priceCny: estimatedCny(5, "L298N 电机驱动模块"),
  buy: searchBuy("L298N 电机驱动模块"),
  sources: [L298, MODULE, L78M],
  settings: [
    {
      id: "reg5v",
      label: "5V regulator jumper fitted",
      type: "boolean",
      default: true,
      help: "Fitted, the +5V terminal is a 5 V output (only with a +12V supply of 12 V or less). Removed, +5V needs its own 5 V supply.",
    },
    {
      id: "enJumpers",
      label: "ENA/ENB jumpers fitted",
      type: "boolean",
      default: true,
      help: "Fitted, both motors run at full speed with no wire to ENA/ENB. Removed, wire ENA and ENB to PWM pins to set speed.",
    },
  ],
  channelMaxMa: CHANNEL,
  pins: l298nPins,
};
