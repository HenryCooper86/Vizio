import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// TI's DRV8825 datasheet (the chip on the carrier).
const DATASHEET = "https://www.ti.com/lit/ds/symlink/drv8825.pdf";
// Pololu's DRV8825 carrier page (the board most clones copy), with its
// Specs tab, its schematic diagram (pololu.com/file/0J603/…) and its dimension
// diagram (pololu.com/file/0J1075/…), which gives the pin labels.
const POLOLU = "https://www.pololu.com/product/2133";

// "The driver requires a motor supply voltage of 8.2 – 45 V to be connected
// across VMOT and GND" (Pololu); "Motor power supply voltage range … 8.2 … 45
// V" under Recommended Operating Conditions (datasheet).
const VMOT_MIN: Figure = { value: 8.2, source: DATASHEET };
const VMOT_MAX: Figure = { value: 45, source: DATASHEET };
// The driver's own draw from VMOT, not the motor's: "IVM VM operating supply
// current, V(VMx) = 24 V … typ 5 … max 8 mA" (datasheet). Motor current isn't
// passed through drivers in v1 (R6), so the stepper adds its own figure
// through the coil outputs below.
const VMOT_DRAW: Figure = { value: 8, source: DATASHEET };
const VMOT_TYPICAL: Figure = { value: 5, source: DATASHEET };

// Logic inputs: "VIH Input high voltage 2.2 … 5.25 V", "VIL Input low voltage
// 0 … 0.7 V" (datasheet); Pololu: "This driver works with 2.5 V to 5.25 V
// logic. It does not take an external logic power supply." There is no VDD
// pin, so an input's level follows nothing and its high threshold is a plain
// 2.2 V (the datasheet's figure; Pololu's page rounds the minimum logic
// voltage up to 2.5 V). 5 V signals are fine: the top of the range is 5.25 V.
const MIN_HIGH: Figure = { value: 2.2, source: DATASHEET };
function input(id: string, label: string, extra: Partial<PinDef> = {}): PinDef {
  return {
    id,
    label,
    kind: "input",
    group: "control",
    side: "left",
    tolerant5V: true,
    minHigh: MIN_HIGH,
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

// "The driver pulls the SLEEP pin low through an internal 1MΩ pull-down
// resistor … These default RESET and SLEEP states are ones that prevent the
// driver from operating; both of these pins must be high to enable the
// driver (they can be connected directly to a logic "high" voltage between
// 2.2 and 5.25 V, or they can be dynamically controlled via connections to
// digital outputs of an MCU)" (Pololu). Unlike the A4988, joining RST to SLP
// is not enough: both are low until something takes them high. Pololu's own
// range for the direct connection is the pins' `tieHigh` figure, so a 3.3 V
// or 5 V pin on them is not rule 3's supply on a signal pin (rulings R176).
const TIE_HIGH = { maxVolts: { value: 5.25, source: POLOLU } satisfies Figure };
const RST_SLP_FIX =
  "Wire RST and SLP to a 3.3 V or 5 V pin, or to a board pin you set HIGH in code; one pin can hold both.";

export const drv8825: PartDef = {
  id: "drv8825",
  name: "DRV8825 stepper driver",
  category: "Drivers",
  description:
    "The Pololu-style DRV8825 stepper driver carrier and its common clones (16 pins), for motors on 8.2–45 V, up to about 1.5 A per phase without a heatsink (2.2 A with extra cooling). It has no logic supply pin: it runs its logic from the motor supply and reads 2.2–5.25 V signals, so 3.3 V and 5 V boards both drive it. Put a capacitor of at least 47 µF across VMOT and GND, and set the current limit with the trimmer before connecting the motor (limit in amps = 2 × VREF). A1/A2 is one coil and B1/B2 the other. Never plug or unplug the motor while the driver is powered. RST and SLP are both pulled low on the board, so wire both to a 3.3 V or 5 V pin, or to a board pin you set HIGH, or nothing moves. FLT is an output that goes low on a fault; leave it unwired unless you read it. M0, M1 and M2 set the microstep size (all open is full step).",
  keywords: [
    "drv8825",
    "stepper",
    "stepper driver",
    "step dir",
    "microstep",
    "pololu",
    "stepstick",
    "reprap",
    "3d printer",
    "nema 17",
  ],
  priceUsd: 3,
  priceCny: estimatedCny(3, "DRV8825 步进电机驱动模块"),
  buy: searchBuy("DRV8825 步进电机驱动模块"),
  sources: [DATASHEET, POLOLU],
  // Pololu's schematic: both header GND pins sit on the one ground net.
  ties: [["gnd1", "gnd2"]],
  // Pololu's pin header, from its dimension diagram (isometric view, bottom
  // silkscreen) and schematic: one row EN, M0, M1, M2, RST, SLP, STEP, DIR
  // (left here), the other VMOT, GND, B2, B1, A1, A2, FLT, GND (right here).
  // The schematic joins A1 and A2 to the chip's AOUT1 and AOUT2 and B1 and B2
  // to BOUT1 and BOUT2, so A1/A2 is one coil and B1/B2 the other.
  pins: [
    // "ENBL" is active low with an internal pull-down: "The default state of
    // the ENBL pin is to enable the driver, so this pin can be left
    // disconnected" (Pololu). "M0, M1, and M2 … internal 100kΩ pull-down
    // resistors … leaving these three microstep selection pins disconnected
    // results in full-step mode" (Pololu).
    input("en", "EN"),
    input("m0", "M0"),
    input("m1", "M1"),
    input("m2", "M2"),
    input("rst", "RST", { required: true, heldLow: true, tieHigh: TIE_HIGH, todoFix: RST_SLP_FIX }),
    input("slp", "SLP", { required: true, heldLow: true, tieHigh: TIE_HIGH, todoFix: RST_SLP_FIX }),
    // "Each pulse to the STEP input corresponds to one microstep" and STEP and
    // DIR have "internal 100kΩ pull-down resistors" (Pololu). Any digital pin
    // works: STEP is a pulse train. "If you just want rotation in a single
    // direction, you can leave DIR disconnected" (Pololu), so DIR is not
    // required.
    input("step", "STEP", { required: true }),
    input("dir", "DIR"),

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
    coil("outb2", "B2"),
    coil("outb1", "B1"),
    coil("outa1", "A1"),
    coil("outa2", "A2"),
    // "a FAULT output that drives low whenever the H-bridge FETs are disabled.
    // The carrier board connects this pin to the SLEEP pin through a 10k
    // resistor that acts as a FAULT pull-up whenever SLEEP is externally held
    // high … the carrier includes a 1.5k protection resistor in series with
    // the FAULT pin that makes it safe to connect this pin directly to a logic
    // voltage supply" (Pololu). Open drain: it only ever pulls low, so it has
    // no level of its own. Optional.
    {
      id: "flt",
      label: "FLT",
      kind: "output",
      group: "control",
      side: "right",
    },
    ground("gnd2"),
  ],
};
