import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Toshiba's TB6612FNG datasheet, as hosted by SparkFun.
const DATASHEET = "https://cdn.sparkfun.com/datasheets/Robotics/TB6612FNG.pdf";
// SparkFun's hookup guide for the breakout most modules copy.
const GUIDE = "https://learn.sparkfun.com/tutorials/tb6612fng-hookup-guide/all";

// "Supply voltage … VM … 4.5 … 13.5 V" (datasheet, Operating Range).
const VM_MIN: Figure = { value: 4.5, source: DATASHEET };
const VM_MAX: Figure = { value: 13.5, source: DATASHEET };

// Estimate. The driver's own draw from VM with the motors idle (motor current
// isn't passed through drivers in v1). The datasheet lists VM current only in
// standby ("IM(STB) … 1 μA"); VM feeds only the output stage, so its idle
// draw is tiny. We use a cautious 5 mA.
const VM_DRAW: Figure = { value: 5, source: DATASHEET, estimate: true };

// Estimate. The datasheet prints no VM current except standby, so there is
// nothing to lower the figure to: typical stays at the same 5 mA (rulings R48).
const VM_TYPICAL: Figure = { value: 5, source: DATASHEET, estimate: true };

// "Supply voltage … Vcc … 2.7 … 5.5 V" (Operating Range) and "Icc(5.5V) …
// max 2.2 mA" (Electrical Characteristics).
const VCC_MIN: Figure = { value: 2.7, source: DATASHEET };
const VCC_MAX: Figure = { value: 5.5, source: DATASHEET };
const VCC_DRAW: Figure = { value: 2.2, source: DATASHEET };
// "Icc(5.5V) … STBY=Vcc=5.5V, VM=5V … typ 1.5 mA" (Electrical Characteristics).
const VCC_TYPICAL: Figure = { value: 1.5, source: DATASHEET };

// Control inputs: "VIH … Vcc×0.7 … Vcc+0.2" (datasheet). Their level follows
// VCC, so they take 5 V signals only when VCC is 5 V; with VCC at 3.3 V a 5 V
// signal is over the limit. The minimum high is 0.7 × VCC (3.5 V at 5 V), so a
// 3.3 V board needs VCC on 3.3 V.
const MIN_HIGH: Figure = { value: 0.7, source: DATASHEET };
// "Output current … Iout … 1.2 A … Per 1ch" (datasheet); the 3.2 A beside it
// is a "tw=10ms Single pulse" peak. SparkFun's guide: "capable of 1.2A
// continuous current and 3.2A peak current (per channel)".
const CHANNEL: Figure = { value: 1200, source: DATASHEET };

function input(id: string, label: string, extra: Partial<PinDef> = {}): PinDef {
  return {
    id,
    label,
    kind: "input",
    group: "control",
    side: "left",
    logic: { followsPin: "vcc" },
    tolerant5V: false,
    minHigh: { ofLevel: MIN_HIGH },
    required: true,
    ...extra,
  };
}

function ground(id: string, side: PinDef["side"]): PinDef {
  return {
    id,
    label: "GND",
    kind: "ground",
    group: "power",
    side,
    required: true,
  };
}

function out(id: string, label: string): PinDef {
  // Motor current comes from the VM pin.
  return {
    id,
    label,
    kind: "motor-out",
    group: "motors",
    side: "right",
    drawsFrom: { pins: ["vm"], converter: "linear" },
  };
}

export const tb6612fng: PartDef = {
  id: "tb6612fng",
  name: "TB6612FNG motor driver",
  category: "Drivers",
  description:
    "A dual TB6612FNG motor driver breakout in the SparkFun layout (16 pins), for motors on 4.5–13.5 V and logic at 2.7–5.5 V. STBY must be pulled high for the motors to run. With a 3.3 V board, power VCC from 3.3 V — the inputs need 0.7 × VCC to read high.",
  keywords: [
    "tb6612fng",
    "tb6612",
    "motor driver",
    "h-bridge",
    "h bridge",
    "dual",
    "dc motor",
    "toshiba",
  ],
  priceUsd: 5,
  priceCny: estimatedCny(5, "TB6612FNG 电机驱动模块"),
  buy: searchBuy("TB6612FNG 电机驱动模块"),
  sources: [DATASHEET, GUIDE],
  channelMaxMa: CHANNEL,
  // "Common Ground for both motor voltage and logic voltage (all GND pins are
  // connected)" (SparkFun guide).
  ties: [["gnd1", "gnd2", "gnd3"]],
  // Left header: PWMA, AIN2, AIN1, STBY, BIN1, BIN2, PWMB, GND.
  // Right header: VM, VCC, GND, A01, A02, B02, B01, GND (SparkFun silkscreen
  // prints zeros, not letter Os).
  pins: [
    input("pwma", "PWMA", { needs: ["pwm"] }),
    input("ain2", "AIN2"),
    input("ain1", "AIN1"),
    // "STBY … Allows the H-bridges to work when high (has a pulldown resistor
    // so it must actively pulled high)" (SparkFun guide).
    input("stby", "STBY"),
    input("bin1", "BIN1"),
    input("bin2", "BIN2"),
    input("pwmb", "PWMB", { needs: ["pwm"] }),
    ground("gnd3", "left"),

    {
      id: "vm",
      label: "VM",
      kind: "power-in",
      group: "power",
      side: "right",
      minInVolts: VM_MIN,
      maxInVolts: VM_MAX,
      drawMa: VM_DRAW,
      typicalMa: VM_TYPICAL,
      required: true,
    },
    {
      id: "vcc",
      label: "VCC",
      kind: "power-in",
      group: "power",
      side: "right",
      minInVolts: VCC_MIN,
      maxInVolts: VCC_MAX,
      drawMa: VCC_DRAW,
      typicalMa: VCC_TYPICAL,
      required: true,
    },
    ground("gnd1", "right"),
    out("ao1", "A01"),
    out("ao2", "A02"),
    out("bo2", "B02"),
    out("bo1", "B01"),
    ground("gnd2", "right"),
  ],
};
