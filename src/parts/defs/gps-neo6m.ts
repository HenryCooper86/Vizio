import type { Figure, PartDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Last Minute Engineers' guide to the NEO-6M GPS module.
const LME = "https://lastminuteengineers.com/neo6m-gps-arduino-tutorial/";

// "The NEO-6M chip needs between 2.7 and 3.6 volts to operate. Fortunately,
// the module includes a MICREL MIC5205 Ultra-Low Dropout 3.3V regulator"
// (LME), and the guide connects VCC "directly to the 5V pin on your Arduino".
// So 5 V is the stated supply. The lower end is an estimate: the regulator
// needs a little more than the 3.3 V it gives, so 3.6 V.
const VCC_MIN: Figure = { value: 3.6, source: LME, estimate: true };
const VCC_MAX: Figure = { value: 5, source: LME };

// "The module uses about 45mA of current during normal operation." (LME)
const VCC_DRAW: Figure = { value: 45, source: LME };

// The chip's pins run from the regulator's 3.3 V ("MIC5205 … 3.3V
// regulator"), and "the logic pins on the module are 5V-tolerant" (LME).
const LOGIC: Figure = { value: 3.3, source: LME };

export const gpsNeo6m: PartDef = {
  id: "gps-neo6m",
  name: "NEO-6M GPS module",
  category: "Sensors",
  description:
    "The common u-blox NEO-6M GPS breakout with its ceramic patch antenna and a 3.3 V regulator. Power VCC from 5 V. TxD sends position sentences once a second at 9600 baud, as a 3.3 V signal, to a serial RX pin on the board; RxD takes commands and is only needed to change settings. It needs open sky to get a fix.",
  keywords: ["gps", "neo-6m", "neo6m", "gy-neo6mv2", "u-blox", "ublox", "gnss", "nmea", "location", "position", "uart", "serial"],
  priceUsd: 8,
  priceCny: estimatedCny(8, "NEO-6M GPS 模块"),
  buy: searchBuy("NEO-6M GPS 模块"),
  sources: [LME],
  // Header order: VCC, RxD, TxD, GND.
  pins: [
    {
      id: "vcc",
      label: "VCC",
      kind: "power-in",
      group: "header",
      side: "left",
      minInVolts: VCC_MIN,
      maxInVolts: VCC_MAX,
      drawMa: VCC_DRAW,
      typicalMa: VCC_DRAW,
      required: true,
    },
    // "RxD (Receiver) is used to receive commands from the microcontroller."
    // (LME) Optional: the module sends without being asked.
    {
      id: "rxd",
      label: "RxD",
      kind: "input",
      group: "header",
      side: "left",
      logic: LOGIC,
      tolerant5V: true,
    },
    // "TxD (Transmitter) is the output from the GPS module that sends serial
    // data (such as NMEA sentences)." (LME)
    {
      id: "txd",
      label: "TxD",
      kind: "output",
      group: "header",
      side: "left",
      logic: LOGIC,
      required: true,
    },
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "header",
      side: "left",
      required: true,
    },
  ],
};
