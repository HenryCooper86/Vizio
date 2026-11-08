import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Allegro's A4988 datasheet (the chip on the carrier).
const DATASHEET = "https://www.allegromicro.com/-/media/files/datasheets/a4988-datasheet.pdf";
// Pololu's A4988 carrier page (the board most clones copy).
const POLOLU = "https://www.pololu.com/product/1182";

// "Load Supply Voltage Range VBB … Operating … 8 … 35 V" (datasheet); the
// Pololu page says "It operates from 8 V to 35 V".
const VMOT_MIN: Figure = { value: 8, source: DATASHEET };
const VMOT_MAX: Figure = { value: 35, source: DATASHEET };
// The driver's own draw from VMOT, not the motor's: "Motor Supply Current IBB
// … fPWM < 50 kHz … max 4 mA" (datasheet). Motor current isn't passed through
// drivers in v1 (R6), so the stepper adds its own figure through the coil
// outputs below.
const VMOT_DRAW: Figure = { value: 4, source: DATASHEET };
// Estimate. The datasheet prints no typical column; "Operating, outputs
// disabled … max 2 mA" is the nearest figure, and it is a maximum for a
// different state.
const VMOT_TYPICAL: Figure = { value: 2, source: DATASHEET, estimate: true };

// "Logic Supply Voltage Range VDD … Operating … 3 … 5.5 V" (datasheet); the
// Pololu page says "logic supply voltage (3 V to 5.5 V)".
const VDD_MIN: Figure = { value: 3, source: DATASHEET };
const VDD_MAX: Figure = { value: 5.5, source: DATASHEET };
// "Logic Supply Current IDD … fPWM < 50 kHz … max 8 mA" (datasheet).
const VDD_DRAW: Figure = { value: 8, source: DATASHEET };
// Estimate. Only maxima are printed; "Operating, outputs disabled … max 5 mA"
// is the nearest to a resting figure.
const VDD_TYPICAL: Figure = { value: 5, source: DATASHEET, estimate: true };

// Logic inputs: "VIN(1) … VDD × 0.7 min", "VIN(0) … VDD × 0.3 max", and
// "Logic Input Voltage VIN … −0.3 to 5.5 V" as an absolute maximum whatever
// VDD is (datasheet), so a 5 V signal is safe even with VDD at 3.3 V. The
// minimum high is 0.7 × VDD, so a 3.3 V board needs VDD on 3.3 V.
const MIN_HIGH: Figure = { value: 0.7, source: DATASHEET };
function input(id: string, label: string, extra: Partial<PinDef> = {}): PinDef {
  return {
    id,
    label,
    kind: "input",
    group: "control",
    side: "left",
    logic: { followsPin: "vdd" },
    tolerant5V: true,
    minHigh: { ofLevel: MIN_HIGH },
    ...extra,
  };
}

function ground(id: string): PinDef {
  return {
    id,
    label: "GND",
    kind: "ground",
    group: "power",
    side: "right",
    required: true,
  };
}

function coil(id: string, label: string): PinDef {
  // The coil current comes from VMOT.
  return {
    id,
    label,
    kind: "motor-out",
    group: "motors",
    side: "right",
    drawsFrom: { pins: ["vmot"], converter: "linear" },
  };
}

// "Please note that the RST pin is floating; if you are not using the pin, you
// can connect it to the adjacent SLP pin on the PCB to bring it high and
// enable the board" (Pololu). Pololu's schematic pulls SLP up through 100k,
// but clones differ, so SLP is required too.
const RST_SLP_FIX =
  "Wire RST to SLP's net, or both to a board pin you set HIGH in code.";

export const a4988: PartDef = {
  id: "a4988",
  name: "A4988 stepper driver",
  category: "Drivers",
  description:
    "The Pololu-style A4988 stepper driver carrier and its common clones (16 pins), for motors on 8–35 V and logic at 3–5.5 V. Put a capacitor of at least 47 µF across VMOT and GND, and set the current limit with the trimmer before connecting the motor: about 1 A per phase without a heatsink. 1A/1B is one coil and 2A/2B the other. Never plug or unplug the motor while the driver is powered. RST floats, so wire it to SLP. With a 3.3 V board, power VDD from 3.3 V: the inputs need 0.7 × VDD to read high.",
  keywords: [
    "a4988",
    "stepper",
    "stepper driver",
    "step dir",
    "microstep",
    "pololu",
    "reprap",
    "3d printer",
    "nema 17",
  ],
  priceUsd: 3,
  priceCny: estimatedCny(3, "A4988 步进电机驱动模块"),
  buy: searchBuy("A4988 步进电机驱动模块"),
  sources: [DATASHEET, POLOLU],
  // Pololu's schematic: both GND pins sit on the one ground net, and the
  // datasheet wants the chip's grounds tied together.
  ties: [["gnd1", "gnd2"]],
  // Pololu's pin header, from its schematic (the product page prints no pin
  // names): one row EN, MS1, MS2, MS3, RST, SLP, STEP, DIR (left here), the
  // other VMOT, GND, 2B, 2A, 1A, 1B, VDD, GND (right here). The motor
  // connector in the same schematic runs 1B, 1A, 2A, 2B, which confirms 1A/1B
  // as one coil and 2A/2B as the other.
  pins: [
    // "The MS1 and MS3 pins have a 100 kohm pull-down resistance, and the MS2
    // pin has a 50 kohm pull-down" (datasheet), and ENABLE is pulled low on
    // the board (Pololu's schematic), so these four need no wire.
    input("en", "EN"),
    input("ms1", "MS1"),
    input("ms2", "MS2"),
    input("ms3", "MS3"),
    input("rst", "RST", { required: true, todoFix: RST_SLP_FIX }),
    input("slp", "SLP", { required: true, todoFix: RST_SLP_FIX }),
    // "STEP and DIR pins are not pulled to any particular voltage internally"
    // (Pololu). Any digital pin works: STEP is a pulse train.
    input("step", "STEP", { required: true }),
    input("dir", "DIR", { required: true }),

    {
      id: "vmot",
      label: "VMOT",
      kind: "power-in",
      group: "power",
      side: "right",
      minInVolts: VMOT_MIN,
      maxInVolts: VMOT_MAX,
      drawMa: VMOT_DRAW,
      typicalMa: VMOT_TYPICAL,
      required: true,
    },
    ground("gnd1"),
    coil("out2b", "2B"),
    coil("out2a", "2A"),
    coil("out1a", "1A"),
    coil("out1b", "1B"),
    {
      id: "vdd",
      label: "VDD",
      kind: "power-in",
      group: "power",
      side: "right",
      minInVolts: VDD_MIN,
      maxInVolts: VDD_MAX,
      drawMa: VDD_DRAW,
      typicalMa: VDD_TYPICAL,
      required: true,
    },
    ground("gnd2"),
  ],
};
