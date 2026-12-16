import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Adafruit's guide to its DRV8833 DC/stepper motor driver breakout, the board
// this part is: the pinout page.
const ADAFRUIT =
  "https://learn.adafruit.com/adafruit-drv8833-dc-stepper-motor-driver-breakout-board/pinouts";

// TI's datasheet for the chip on it.
const TI = "https://www.ti.com/lit/ds/symlink/drv8833.pdf";

// "This is the voltage for the motors, not for the logic level. Keep this
// voltage between 2.7V and 10.8V." (Adafruit) The chip has no separate logic
// supply pin: it runs from this one.
const VM_MIN: Figure = { value: 2.7, source: ADAFRUIT };
const VM_MAX: Figure = { value: 10.8, source: ADAFRUIT };

// The chip's own current, motors aside: "IVM VM operating supply current …
// VM = 5 V, xIN1 = 0 V, xIN2 = 0 V … 1.7 … 3 mA" (TI, Electrical
// Characteristics: typical, then maximum).
const VM_DRAW: Figure = { value: 3, source: TI };
const VM_TYPICAL: Figure = { value: 1.7, source: TI };

// "These are all '2.7V or higher logic level' inputs" (Adafruit): a 3.3 V or
// a 5 V board drives them. They have no supply pin of their own to follow,
// so no level is claimed for them.
function input(id: string, label: string, extra: Partial<PinDef> = {}): PinDef {
  return {
    id,
    label,
    kind: "input",
    group: "control",
    side: "left",
    tolerant5V: true,
    required: true,
    ...extra,
  };
}

// "LimitCurrent (amps) = 0.2 V / RSENSE. By default, there are two 1206-sized
// 0.2Ω resistors on the board for both motors. That means you have a limit of
// 1 Amp per" motor (Adafruit): the board itself holds each channel to it.
const CHANNEL: Figure = { value: 1000, source: ADAFRUIT };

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

export const drv8833: PartDef = {
  id: "drv8833",
  name: "DRV8833 motor driver",
  category: "Drivers",
  description:
    "Adafruit's breakout for the TI DRV8833 dual H-bridge, for two small DC motors (or one stepper) on 2.7 to 10.8 V. Its sense resistors limit each motor to about 1 A. AIN1/AIN2 set motor A's direction and BIN1/BIN2 motor B's; send PWM on the pin that is high to set speed. SLP is pulled low on the board, so wire it to a pin you set high (or to the board's logic supply) or nothing moves.",
  keywords: ["drv8833", "motor driver", "h-bridge", "h bridge", "dual", "dc motor", "small motor", "n20"],
  priceUsd: 5,
  priceCny: estimatedCny(5, "DRV8833 电机驱动模块"),
  buy: searchBuy("DRV8833 电机驱动模块"),
  sources: [ADAFRUIT, TI],
  channelMaxMa: CHANNEL,
  // Grouped by what the pins do: the guide's text does not give the order
  // they are printed in.
  pins: [
    // "these are the two inputs to the Motor A H-bridges. … If you want to use
    // speed control, PWM the pin that is normally high." (Adafruit)
    input("ain1", "AIN1"),
    input("ain2", "AIN2"),
    input("bin1", "BIN1"),
    input("bin2", "BIN2"),
    // "this is the sleep pin for quickly disabling the driver. By default it
    // is pulled low with an internal 500K resistor, so the chip is not
    // active! Connect to a logic high pin either directly or via a pullup
    // resistor to enable the motor control!" (Adafruit)
    input("slp", "SLP"),
    // "This is the Fault output, which will drive low if there's a thermal
    // shutdown or overcurrent. Note it is open drain" (Adafruit): it only
    // ever pulls low, so it has no level of its own. Optional.
    {
      id: "flt",
      label: "FLT",
      kind: "output",
      group: "control",
      side: "left",
    },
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
    // "This is the shared logic and motor ground. All grounds are connected"
    // (Adafruit).
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "power",
      side: "right",
      required: true,
    },
    // "these are the two outputs for motor A, controlled by AIN1 and AIN2 …
    // the two outputs for motor B, controlled by BIN1 and BIN2" (Adafruit).
    out("aout1", "AOUT1"),
    out("aout2", "AOUT2"),
    out("bout1", "BOUT1"),
    out("bout2", "BOUT2"),
  ],
};
