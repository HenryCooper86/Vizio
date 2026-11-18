import type {
  Capability,
  Figure,
  PartDef,
  PinDef,
  SettingValues,
} from "../types";
// The board's mechanical drawing, read for its body (R165).
import { UNO_CAD } from "../bodyData";
import { estimatedCny, searchBuy } from "../shops";

// Official Arduino documents for the Uno R3 (SKU A000066).
const PINOUT =
  "https://docs.arduino.cc/resources/pinouts/A000066-full-pinout.pdf";
const DATASHEET =
  "https://docs.arduino.cc/resources/datasheets/A000066-datasheet.pdf";
const SCHEMATIC =
  "https://docs.arduino.cc/resources/schematics/A000066-schematics.pdf";
const STORE = "https://store.arduino.cc/products/arduino-uno-rev3";
// Chip makers' datasheets for the parts on the board.
export const ATMEGA328P =
  "https://ww1.microchip.com/downloads/aemDocuments/documents/MCU08/ProductDocuments/DataSheets/ATmega48A-PA-88A-PA-168A-PA-328-P-DS-DS40002061B.pdf";
const NCP1117 = "https://www.onsemi.com/download/data-sheet/pdf/ncp1117-d.pdf";

// "Operating Voltage 5V" (store tech specs). The ATmega328P runs at 5 V, so
// every I/O pin is a 5 V logic pin and accepts 5 V signals.
const LOGIC: Figure = { value: 5, source: STORE };
// The same store spec gives the 5 V rail's voltage.
const VOLTS_5V: Figure = { value: 5, source: STORE };

// "MAXIMUM current per I/O pin is 20mA" (official pinout, page 1). The
// ATmega328P's absolute maximum is 40 mA per pin (datasheet §29.1), but that is
// the damage threshold, so the warnings use Arduino's 20 mA.
// The same table gives the chip's total: "DC Current VCC and GND Pins . . .
// 200.0mA" (§29.1), shared by all I/O pins at once. Vizio doesn't check it:
// no catalog part draws real current from an I/O pin (they take signals
// only), so a check that sums them could never fire.
const IO_MAX: Figure = { value: 20, source: PINOUT };

// Estimate. No official document prints a current budget for the 5V pin.
// On USB the board's 5 V comes through a 500 mA resettable fuse (MF-MSMF050-2
// in the schematic; the store page says "If more than 500 mA is applied to the
// USB port, the fuse will automatically break the connection"). The board
// itself (ATmega328P, ATmega16U2, LEDs) uses roughly 50 mA of that, which
// leaves about 450 mA. The 3.3V pin is fed from this same 5 V through the
// on-board 3.3 V regulator, so its 50 mA (below) comes out of that 450 mA too:
//   450 mA − 50 mA (3V3 pin) = 400 mA for whatever is wired to 5V.
const USB_5V_BUDGET: Figure = { value: 400, source: STORE, estimate: true };

// Estimate. Off USB, the 5V pin is fed by the on-board NCP1117 5 V regulator
// (schematic) from VIN/the barrel jack. The regulator is rated above 1.0 A, but
// in a SOT-223 it is limited by heat. Cautious arithmetic from the NCP1117
// datasheet's own figures (junction-to-ambient 160 °C/W on a minimum pad,
// 150 °C junction maximum), assuming 40 °C ambient (a warm room or a robot
// body), ignoring the input diode so the regulator drops VIN − 5 V.
// The budget is worked out at the highest battery in the catalog that VIN
// accepts (7–12 V): the 6×AA alkaline pack, 9.0 V, a 4 V drop. 12 V is not
// used because no catalog battery reaches it (the 2S LiPo tops out at 8.4 V):
//   (150 − 40) °C / 160 °C/W = 0.69 W;  0.69 W / 4 V = 172 mA through it.
// Take off about 50 mA for the board itself: about 122 mA, rounded down to
// 120 mA for external loads. The board's copper lowers the real θJA, so this
// errs on the safe side. A 12 V supply from outside the catalog (7 V drop)
// allows only about 48 mA (0.69 W / 7 V = 98 mA, less 50 mA).
// Some boards carry an SPX1117M3-L-5 instead (the official datasheet's parts
// list); it has 46 °C/W junction-to-ambient with copper and a 125 °C limit, so
// it handles more. The NCP1117 basis stays as the cautious choice.
// Unlike the USB budget, this one doesn't take off the 3.3V pin's 50 mA:
// off USB, the loads actually on 3.3V are counted against it instead (the
// 3.3V pin's `fedFrom`, below), so a board with nothing on 3.3V keeps the
// whole 120 mA for 5V.
const VIN_5V_BUDGET: Figure = { value: 120, source: NCP1117, estimate: true };

// Feeding the 5V pin directly bypasses the regulator, so it must be a clean
// 5 V supply. The ATmega328P is specified for 0–20 MHz at 4.5–5.5 V (datasheet
// features list), and the Uno runs it at 16 MHz.
export const RAIL_5V_MIN_IN: Figure = { value: 4.5, source: ATMEGA328P };
export const RAIL_5V_MAX_IN: Figure = { value: 5.5, source: ATMEGA328P };

// "MAXIMUM current per +3.3V pin is 50mA" (official pinout, page 1).
// The schematic's POWER section shows the 3.3 V regulator's IN on +5V and its
// OUT on +3V3, so whatever the 3.3V pin gives out comes from the 5V rail. A
// linear regulator passes its load current through (plus a little for
// itself), so the 3.3V pin's loads are counted 1:1 against the 5V budget, an
// estimate on top of the estimated VIN_5V_BUDGET. Only off USB: the USB
// budget already takes off the full 50 mA.
const MAX_3V3: Figure = { value: 50, source: PINOUT };
// "+3V3 Power Rail" (datasheet §5.1).
const VOLTS_3V3: Figure = { value: 3.3, source: DATASHEET };

// VIN accepted range. The store page gives "Input Voltage (recommended) 7-12V"
// and "Input Voltage (limit) 6-20V" (the pinout and datasheet print the same
// 6–20 V limit). Warnings use the recommended range: below 7 V the regulator
// can't hold 5 V, and above 12 V it overheats under load.
const VIN_MIN: Figure = { value: 7, source: STORE };

// Estimate. The board's own draw when it is fed through VIN or the 5V pin:
// "roughly 50 mA" for the ATmega328P, ATmega16U2 and LEDs, the same figure the
// 5V budgets above take off. No official document prints it. Used when another
// supply feeds the board, so the board counts against that supply's budget.
const BOARD_DRAW: Figure = { value: 50, source: STORE, estimate: true };
const VIN_MAX: Figure = { value: 12, source: STORE };

// Estimate. The same "roughly 50 mA" as BOARD_DRAW. No official document
// prints a lower figure for the board running a typical sketch with nothing
// wired: the datasheet's "Maximum Power Consumption" row is a blank "xx"
// placeholder, and Microchip prints only the chip ("Active 8MHz, VCC = 5V …
// 4.0 mA" typical, with no 16 MHz row), not the ATmega16U2, the LEDs or the
// regulators. So typical equals the worst case here (rulings R55).
const BOARD_TYPICAL: Figure = { value: 50, source: STORE, estimate: true };

// The 5V pin's current can come from VIN through the NCP1117, a linear
// regulator (schematic), so it passes through 1:1. USB is not a pin, so it
// is not listed: the board is a supply on USB (rulings R56). The 3.3V pin's
// current comes from the 5V rail through the on-board 3.3 V regulator
// (schematic, POWER section), on USB and off it alike.
const FROM_VIN = { pins: ["vin"], converter: "linear" as const };
const FROM_5V = { pins: ["5v"], converter: "linear" as const };

const PWM = new Set([3, 5, 6, 9, 10, 11]);

// Every I/O pin is an ATmega328P port pin (D0–D13 on Port D and B, A0–A5 on
// Port C), with a pull-up and no pull-down: "The ports are bi-directional
// I/O ports with optional internal pull-ups" (ATmega328P datasheet
// DS40002061B, §14.2, page 85), "All port pins have individually selectable
// pull-up resistors with a supply-voltage invariant resistance" (§14.1,
// page 84), and "If PORTxn is written logic one when the pin is configured as
// an input pin, the pull-up resistor is activated" (§14.2.1). The port
// descriptions (§1.1.3, §1.1.4, §1.1.6) likewise give each port "internal
// pull-up resistors (selected for each bit)"; the datasheet names no internal
// pull-down (it suggests "an external pull-up or pull-down" only for unused
// pins, §14.2.6). So a button to 5V needs INPUT_PULLUP wiring or a resistor.
export const NO_PULL_DOWN = { noInternalPullDown: true } as const;

// The most a port pin may be driven to: "Voltage on any Pin except RESET with
// respect to Ground: -0.5V to VCC+0.5V" (ATmega328P datasheet, section 29.1
// Absolute Maximum Ratings), so 5.5 V at a 5 V VCC.
export const MAX_SIGNAL_VOLTS: Figure = { value: 5.5, source: ATMEGA328P };

// Hardware SPI, the ATmega328P's fixed pins: "D13 PB5 … SCK", "D12 PB4 …
// CIPO", "~D11 PB3 … COPI", and "CIPO/COPI have previously been referred to
// as MISO/MOSI" (official pinout, the SPI column). The datasheet's JDIGITAL
// table agrees: "MOSI … SPI1 Main Out Secondary In", "MISO … SPI Main In
// Secondary Out", "SCK … SPI serial clock output" (§5.2). D10 is printed "SS",
// "SPI Chip Select", but a part's chip select is an ordinary output on any
// pin, so D10 carries no SPI capability (rulings R150).
function digital(n: number): PinDef {
  const caps: Capability[] = ["out"];
  if (PWM.has(n)) caps.push("pwm");
  if (n === 0) caps.push("uart-rx");
  if (n === 1) caps.push("uart-tx");
  if (n === 11) caps.push("spi-mosi");
  if (n === 12) caps.push("spi-miso");
  if (n === 13) caps.push("spi-sck");
  return {
    id: `d${n}`,
    label: `D${n}`,
    kind: "io",
    group: "digital",
    side: "top",
    caps,
    logic: LOGIC,
    tolerant5V: true,
    maxSignalVolts: MAX_SIGNAL_VOLTS,
    maxCurrentMa: IO_MAX,
    ...NO_PULL_DOWN,
  };
}

function analog(n: number): PinDef {
  const caps: Capability[] = ["out", "analog"];
  if (n === 4) caps.push("i2c-sda");
  if (n === 5) caps.push("i2c-scl");
  return {
    id: `a${n}`,
    label: `A${n}`,
    kind: "io",
    group: "analog",
    side: "bottom",
    caps,
    logic: LOGIC,
    tolerant5V: true,
    maxSignalVolts: MAX_SIGNAL_VOLTS,
    maxCurrentMa: IO_MAX,
    ...NO_PULL_DOWN,
  };
}

function ground(id: string, group: string, side: PinDef["side"]): PinDef {
  return { id, label: "GND", kind: "ground", group, side };
}

// Pins are listed in board order, left to right with the USB jack on the left:
// the digital header along the top, the power and analog headers along the
// bottom. The duplicate SDA/SCL pins next to AREF are the same signals as A4/A5
// and aren't listed separately.
function unoPins(s: SettingValues): PinDef[] {
  return [
    {
      id: "aref",
      label: "AREF",
      kind: "reserved",
      group: "digital",
      side: "top",
    },
    ground("gnd3", "digital", "top"),
    ...Array.from({ length: 14 }, (_, i) => digital(13 - i)),

    {
      id: "ioref",
      label: "IOREF",
      kind: "reserved",
      group: "power",
      side: "bottom",
    },
    {
      id: "reset",
      label: "RESET",
      kind: "reserved",
      group: "power",
      side: "bottom",
    },
    {
      id: "3v3",
      label: "3.3V",
      kind: "power-out",
      group: "power",
      side: "bottom",
      volts: VOLTS_3V3,
      maxCurrentMa: MAX_3V3,
      drawsFrom: FROM_5V,
      ...(s.usb ? {} : { fedFrom: "5v" }),
    },
    {
      id: "5v",
      label: "5V",
      kind: "power-rail",
      group: "power",
      side: "bottom",
      volts: VOLTS_5V,
      maxCurrentMa: s.usb ? USB_5V_BUDGET : VIN_5V_BUDGET,
      minInVolts: RAIL_5V_MIN_IN,
      maxInVolts: RAIL_5V_MAX_IN,
      drawMa: BOARD_DRAW,
      typicalMa: BOARD_TYPICAL,
      drawsFrom: FROM_VIN,
      powersPart: true,
    },
    ground("gnd1", "power", "bottom"),
    ground("gnd2", "power", "bottom"),
    {
      id: "vin",
      label: "VIN",
      kind: "power-in",
      group: "power",
      side: "bottom",
      minInVolts: VIN_MIN,
      maxInVolts: VIN_MAX,
      drawMa: BOARD_DRAW,
      typicalMa: BOARD_TYPICAL,
      powersPart: true,
    },

    ...Array.from({ length: 6 }, (_, i) => analog(i)),
  ];
}

export const arduinoUno: PartDef = {
  id: "arduino-uno-r3",
  name: "Arduino Uno R3",
  category: "Boards",
  description:
    "The official Arduino Uno Rev3 with the ATmega328P chip, 5 V logic and a USB-B port.",
  keywords: [
    "arduino",
    "uno",
    "rev3",
    "atmega328p",
    "microcontroller",
    "board",
  ],
  priceUsd: 27,
  priceCny: estimatedCny(27, "Arduino UNO R3 开发板 原装"),
  buy: searchBuy("Arduino UNO R3 开发板 原装"),
  sources: [PINOUT, DATASHEET, SCHEMATIC, STORE, ATMEGA328P, NCP1117, UNO_CAD],
  settings: [
    {
      id: "usb",
      label: "Powered by USB",
      type: "boolean",
      default: true,
      help: "Turn off when the board runs from a battery or the VIN pin.",
    },
  ],
  ties: [["gnd1", "gnd2", "gnd3"]],
  pins: unoPins,
  poweredBySetting: "usb",
};
