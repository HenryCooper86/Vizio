import type { Figure, PartDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// NanJing Top Power's TP4056 datasheet, the chip on the module (the copy
// SparkFun hosts).
const TP4056 = "https://dlnmh9ip6v2uc.cloudfront.net/datasheets/Prototyping/TP4056.pdf";
// TeachMeMicro's page on the common module with protection: the pads, the
// 1 A setting and the protection chips (DW01 and FS8205A).
const MODULE = "https://www.teachmemicro.com/tp4056-charging-module-pinout-wiring-charging-current-and-arduino-use/";
// Best Microcontroller Projects' page on the module: how its grounds join
// ("The CS pin is connected to the negative terminal of the charger input",
// "your ground is OUT- (allowing disconnect via the dual FET)") and the charge
// current set by RPROG.
const WIRING_PAGE = "https://best-microcontroller-projects.com/tp4056.html";

// "VCC Input Supply Voltage … MIN 4.0 … TYP 5 … MAX 8.0 V" (TP4056 electrical
// characteristics); "Input Supply Voltage (VCC): -0.3V~8V" as the absolute
// maximum.
const IN_MIN: Figure = { value: 4.0, source: TP4056 };
const IN_MAX: Figure = { value: 8.0, source: TP4056 };

// Estimate. The charge current is set by a resistor, and the datasheet's table
// gives "RPROG = 1.2k … 1000 mA" (950 to 1050 mA). The page above says "many
// TP4056 modules are configured for a charge current of about 1 A", but not
// all are, so the module's own figure is an estimate. The charger takes its
// charge current from the input, plus 150 µA to 500 µA for the chip:
//   peak 1050 mA (the table's maximum), typical 1000 mA.
// The same table gives "RPROG = 2.4k … 450 500 550 mA", the setting the
// description names for a cell whose maker asks for 500 mA or less.
const IN_PEAK: Figure = { value: 1050, source: TP4056, estimate: true };
const IN_TYPICAL: Figure = { value: 1000, source: TP4056, estimate: true };

// "The charge voltage is fixed at 4.2V" and "Preset 4.2V Charge Voltage with
// 1.5% Accuracy" (TP4056), so a cell on B+ is held to 4.2 V at most.
const CELL_MAX: Figure = { value: 4.2, source: TP4056 };
// The OUT pads follow the cell, "3.7 V" nominal as a LiPo's catalog figure is.
const OUT_VOLTS: Figure = { value: 3.7, source: MODULE, estimate: true };

// Estimate. No document gives the protection's trip current for a module: the
// page names the DW01 and the FS8205A (a dual MOSFET) and lists overcurrent
// and short-circuit protection without a number, and the load path is those
// two MOSFETs and small pads. Two amps, the JST-PH lead rating of the cells
// this module is used with (Adafruit's 1200 mAh cell), is a cautious figure.
const OUT_BUDGET: Figure = { value: 2000, source: MODULE, estimate: true };

export const tp4056Module: PartDef = {
  id: "tp4056-module",
  name: "TP4056 charger with protection",
  category: "Power",
  description:
    "The common TP4056 1S Li-ion charger module with a DW01A and FS8205A protection circuit: a 5 V input on IN+/IN− (a USB socket or the pads), the cell on B+/B−, and the load on OUT+/OUT−, which is the protected side. It charges at 1 A (an estimate: many modules are set to it), to 4.2 V, and its OUT pads give the cell's voltage, not 5 V. Put the load on OUT+/OUT−, never on B+/B−, or the protection does nothing. Charge only one cell; never use a 2S pack. A cell whose maker gives a lower charge rate needs a lower setting: an RPROG of 2.4 kΩ sets 500 mA, as Adafruit asks for its 1200 mAh cell.",
  keywords: ["tp4056", "charger", "li-ion charger", "lipo charger", "1s", "protection", "dw01a", "fs8205a", "usb charger", "charging module", "battery charger"],
  priceUsd: 1,
  priceCny: estimatedCny(1, "TP4056 充电模块 带保护 Type-C"),
  buy: searchBuy("TP4056 充电模块 带保护 Type-C"),
  sources: [TP4056, MODULE, WIRING_PAGE],
  // The pads, as the page names them: IN+ and IN− for the 5 V input, B+ and B−
  // for the battery, OUT+ and OUT− for the protected load.
  pins: [
    {
      id: "in_plus",
      label: "IN+",
      kind: "power-in",
      group: "input",
      side: "left",
      minInVolts: IN_MIN,
      maxInVolts: IN_MAX,
      drawMa: IN_PEAK,
      typicalMa: IN_TYPICAL,
      // Not required: OUT+ is fed from the cell on B+ through the protection
      // (DW01A and FS8205A), so the module works on the cell alone; IN+ and IN−
      // matter only while a USB supply charges it. A design that never wires
      // them is a device that is charged by plugging into the module's socket.
    },
    { id: "in_minus", label: "IN−", kind: "ground", group: "input", side: "left" },
    // The cell. The charger holds it to 4.2 V, so a pack of more cells here is
    // an over-voltage. The cell supplies the output pads, and its current is
    // drawn on its own account: a battery on B+ is the supply of OUT+.
    {
      id: "b_plus",
      label: "B+",
      kind: "power-in",
      group: "battery",
      side: "bottom",
      maxInVolts: CELL_MAX,
      required: true,
    },
    { id: "b_minus", label: "B−", kind: "ground", group: "battery", side: "bottom", required: true },
    {
      id: "out_plus",
      label: "OUT+",
      kind: "power-out",
      group: "output",
      side: "right",
      volts: OUT_VOLTS,
      maxVolts: CELL_MAX,
      maxCurrentMa: OUT_BUDGET,
      drawsFrom: { pins: ["b_plus"], converter: "linear" },
      required: true,
    },
    { id: "out_minus", label: "OUT−", kind: "ground", group: "output", side: "right", required: true },
  ],
  // The protection (DW01A and FS8205A) switches the cell's B− against the
  // protected side, P−, and the charger sits on the protected side with the
  // load, so the protection can stop an over-charge as well as an
  // over-discharge: "your ground is OUT- (allowing disconnect via the dual
  // FET)" (WIRING_PAGE), as in the DW01A's own application circuit. So IN− and
  // OUT− are one line, and B− is not tied to either (R202, correcting R200).
  ties: [["in_minus", "out_minus"]],
};
