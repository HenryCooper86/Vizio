import type {
  Capability,
  Figure,
  PartDef,
  PinDef,
  SettingValues,
} from "../types";
// Same ATmega328P chip as the Uno, so the Uno's chip figures (and their
// source, Microchip's datasheet) are reused as they are.
// Its port pins have a pull-up and no pull-down (NO_PULL_DOWN: the quotes
// from the ATmega328P datasheet are beside it in the Uno's file).
// The board's layout or 3D model, read for its body and bench shape (R169).
import { NANO_CAD } from "../bodyData";
import {
  ATMEGA328P,
  MAX_SIGNAL_VOLTS,
  NO_PULL_DOWN,
  RAIL_5V_MAX_IN,
  RAIL_5V_MIN_IN,
} from "./arduino-uno";
import { estimatedCny, searchBuy } from "../shops";

// Official Arduino documents for the classic Nano (SKU A000005, Nano 3.x).
const PINOUT =
  "https://docs.arduino.cc/resources/pinouts/A000005-full-pinout.pdf";
const DATASHEET =
  "https://docs.arduino.cc/resources/datasheets/A000005-datasheet.pdf";
// "NanoV3.3" schematic.
const SCHEMATIC =
  "https://docs.arduino.cc/resources/schematics/A000005-schematics.pdf";
const STORE = "https://store-usa.arduino.cc/products/arduino-nano";
// Maker of the board's 5 V regulator (LM1117IMPX-5.0, a SOT-223, in the
// schematic).
const LM1117 = "https://www.ti.com/lit/ds/symlink/lm1117.pdf";

// "Operating Voltage 5 V" (store tech specs). The ATmega328P runs at 5 V, so
// every I/O pin is a 5 V logic pin and accepts 5 V signals.
const LOGIC: Figure = { value: 5, source: STORE };
// The same store spec gives the 5 V rail's voltage.
const VOLTS_5V: Figure = { value: 5, source: STORE };

// "MAXIMUM current per I/O pin is 20mA" (official pinout).
const IO_MAX: Figure = { value: 20, source: PINOUT };

// "MAXIMUM current per +3.3V pin is 50mA" (official pinout). The schematic
// takes +3V3 from the FT232RL USB chip's 3V3OUT, which runs from +5V, so it
// works on USB and on VIN alike.
const MAX_3V3: Figure = { value: 50, source: PINOUT };
const VOLTS_3V3: Figure = { value: 3.3, source: PINOUT };

// Estimate. The board's own draw: "Power Consumption 19 mA" (store tech
// specs). It is printed without conditions, so it is taken as a typical
// figure rather than a worst case.
const BOARD_DRAW: Figure = { value: 19, source: STORE, estimate: true };

// "Power Consumption 19 mA" (store tech specs, read again 2026-11-06). The
// same printed figure is the typical draw; it is not marked an estimate
// because it is printed, though the drawMa above is, being used as a worst
// case (rulings R55).
const BOARD_TYPICAL: Figure = { value: 19, source: STORE };

// The +5V pin can be fed from VIN through the LM1117, a linear regulator
// (schematic). The +3V3 pin is the FT232RL's 3V3OUT, which "runs from +5V"
// (schematic), so its current comes from the 5V rail, on USB and off it.
// USB is not a pin, so it is not listed (rulings R56).
const FROM_VIN = { pins: ["vin"], converter: "linear" as const };
const FROM_5V = { pins: ["5v"], converter: "linear" as const };

// Estimate. No official document prints a current budget for the +5V pin.
// On USB the board's 5 V comes through a 500 mA resettable fuse (F1,
// "MFFSMF050", then the SS1P3L diode D1 to +5V, in the schematic). Take off
// the board (19 mA, above) and the +3V3 pin's 50 mA, which the FT232RL makes
// from this same 5 V:
//   500 − 19 − 50 = 431 mA, rounded down to 430 mA for whatever is on +5V.
const USB_5V_BUDGET: Figure = { value: 430, source: SCHEMATIC, estimate: true };

// Estimate. Off USB, the +5V pin is fed by the LM1117 5 V regulator from VIN
// (schematic). It can pass 800 mA, but in SOT-223 it is limited by heat:
// "RθJA Junction-to-ambient thermal resistance … 61.6 °C/W" with a 125 °C
// junction maximum (LM1117 datasheet). Assuming 40 °C ambient and the highest
// catalog battery VIN accepts, the 6×AA alkaline pack at 9.0 V (a 4 V drop),
// as the Uno does:
//   (125 − 40) °C / 61.6 °C/W = 1.38 W;  1.38 W / 4 V = 345 mA through it.
// Take off the board (19 mA) and the +3V3 pin's 50 mA:
//   345 − 19 − 50 = 276 mA, rounded down to 270 mA for external loads.
// The 61.6 °C/W is for a standard test board; the Nano's small board has less
// copper, so a cooler supply (7–8 V) is safer for heavy loads.
const VIN_5V_BUDGET: Figure = { value: 270, source: LM1117, estimate: true };

// "VIN 7-12 V input to the board" (official pinout; the store gives "Input
// Voltage 7-12V"). The datasheet's "7-15V" is the regulator's limit; warnings
// use the narrower range.
const VIN_MIN: Figure = { value: 7, source: PINOUT };
const VIN_MAX: Figure = { value: 12, source: PINOUT };

// "~D3", "~D5", "~D6", "~D9", "~D10", "~D11" (official pinout).
const PWM = new Set([3, 5, 6, 9, 10, 11]);

// Hardware SPI on the ATmega328P's fixed pins: "D13 … PB5 … SCK", "D12 …
// PB4 … CIPO" and "~D11 … PB3 … COPI", with the note "CIPO/COPI have
// previously been referred to as MISO/MOSI" (official pinout). Chip select is
// an ordinary output on any pin (rulings R150).
function digital(n: number, side: PinDef["side"]): PinDef {
  const caps: Capability[] = ["out"];
  if (PWM.has(n)) caps.push("pwm");
  if (n === 0) caps.push("uart-rx");
  if (n === 1) caps.push("uart-tx");
  if (n === 11) caps.push("spi-mosi");
  if (n === 12) caps.push("spi-miso");
  if (n === 13) caps.push("spi-sck");
  return {
    id: `d${n}`,
    label: n === 0 ? "D0/RX" : n === 1 ? "D1/TX" : `D${n}`,
    kind: "io",
    group: "digital",
    side,
    caps,
    logic: LOGIC,
    tolerant5V: true,
    maxSignalVolts: MAX_SIGNAL_VOLTS,
    maxCurrentMa: IO_MAX,
    ...NO_PULL_DOWN,
  };
}

// A0–A5 are full I/O pins ("A4 D18 … SDA", "A5 D19 … SCL" on the pinout). A6
// and A7 only reach the ATmega328P's ADC ("ADC[6]", "ADC[7]", no port pin and
// no digital number), so they are analog inputs only: a digital signal on
// them is a problem (`analogOnly`).
function analog(n: number): PinDef {
  const caps: Capability[] = n <= 5 ? ["out", "analog"] : ["analog"];
  if (n === 4) caps.push("i2c-sda");
  if (n === 5) caps.push("i2c-scl");
  return {
    id: `a${n}`,
    label: `A${n}`,
    kind: "io",
    group: "analog",
    side: "left",
    caps,
    logic: LOGIC,
    tolerant5V: true,
    // A6/A7 are analog-only ADC inputs: no signal-pin maximum field.
    ...(n <= 5 ? { maxSignalVolts: MAX_SIGNAL_VOLTS } : {}),
    maxCurrentMa: IO_MAX,
    // A6/A7 have no port pin, so no pull-up either: they get no pull field.
    ...(n <= 5 ? NO_PULL_DOWN : { analogOnly: true }),
  };
}

function ground(id: string, side: PinDef["side"]): PinDef {
  return { id, label: "GND", kind: "ground", group: "power", side };
}

function reset(id: string, side: PinDef["side"]): PinDef {
  return { id, label: "RESET", kind: "reserved", group: "power", side };
}

// Pins in board order with the USB end at the top: header J2 down the left
// side (pin 15, D13, first) and J1 down the right (pin 15, D12, first), as on
// the official pinout and the schematic.
function nanoPins(s: SettingValues): PinDef[] {
  return [
    digital(13, "left"),
    {
      id: "3v3",
      label: "+3V3",
      kind: "power-out",
      group: "power",
      side: "left",
      volts: VOLTS_3V3,
      maxCurrentMa: MAX_3V3,
      drawsFrom: FROM_5V,
    },
    {
      id: "aref",
      label: "AREF",
      kind: "reserved",
      group: "power",
      side: "left",
    },
    ...Array.from({ length: 8 }, (_, i) => analog(i)),
    {
      id: "5v",
      label: "+5V",
      kind: "power-rail",
      group: "power",
      side: "left",
      volts: VOLTS_5V,
      maxCurrentMa: s.usb ? USB_5V_BUDGET : VIN_5V_BUDGET,
      minInVolts: RAIL_5V_MIN_IN,
      maxInVolts: RAIL_5V_MAX_IN,
      drawMa: BOARD_DRAW,
      typicalMa: BOARD_TYPICAL,
      drawsFrom: FROM_VIN,
      powersPart: true,
    },
    reset("reset2", "left"),
    ground("gnd2", "left"),
    {
      id: "vin",
      label: "VIN",
      kind: "power-in",
      group: "power",
      side: "left",
      minInVolts: VIN_MIN,
      maxInVolts: VIN_MAX,
      drawMa: BOARD_DRAW,
      typicalMa: BOARD_TYPICAL,
      powersPart: true,
    },

    ...Array.from({ length: 11 }, (_, i) => digital(12 - i, "right")),
    ground("gnd1", "right"),
    reset("reset1", "right"),
    digital(0, "right"),
    digital(1, "right"),
  ];
}

export const arduinoNano: PartDef = {
  id: "arduino-nano",
  name: "Arduino Nano",
  category: "Boards",
  description:
    "The classic Arduino Nano (SKU A000005, Nano 3.x) with the ATmega328P chip, 5 V logic and a Mini-B USB port. A6 and A7 are analog inputs only.",
  keywords: [
    "arduino",
    "nano",
    "classic",
    "a000005",
    "atmega328p",
    "microcontroller",
    "board",
  ],
  priceUsd: 26, // $25.70 (Arduino US store, see STORE)
  priceCny: estimatedCny(26, "Arduino Nano ATmega328P 开发板 原装"),
  buy: searchBuy("Arduino Nano ATmega328P 开发板 原装"),
  sources: [PINOUT, DATASHEET, SCHEMATIC, STORE, ATMEGA328P, LM1117, NANO_CAD],
  settings: [
    {
      id: "usb",
      label: "Powered by USB",
      type: "boolean",
      default: true,
      help: "Turn off when the board runs from a battery or the VIN pin.",
    },
  ],
  ties: [
    ["gnd1", "gnd2"],
    ["reset1", "reset2"],
  ],
  pins: nanoPins,
  poweredBySetting: "usb",
};
