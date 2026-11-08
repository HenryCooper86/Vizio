import type { Figure, PartDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Protosupplies' page for the HC-05 on the ZS-040 baseboard.
const PROTOSUPPLIES = "https://protosupplies.com/product/hc-05-zs-040-bluetooth-module/";
// Components101's HC-05 page.
const COMPONENTS101 = "https://components101.com/wireless/hc-05-bluetooth-module";

// "the module contains a 3.3V regulator, so the module must be fed with
// 3.6 – 6V on its Vcc pin" (Protosupplies). Components101 says 4 V to 6 V;
// we use the wider range.
const VCC_MIN: Figure = { value: 3.6, source: PROTOSUPPLIES };
const VCC_MAX: Figure = { value: 6, source: PROTOSUPPLIES };

// "Because the module operates at 3.3V, if using with a 5V microcontroller,
// the TX line ... should have a level shifter" (Protosupplies).
const LOGIC: Figure = { value: 3.3, source: PROTOSUPPLIES };

// Estimate. STATE is "LOW when unpaired and HIGH when paired" (Protosupplies);
// its voltage is not printed, so we take the module's 3.3 V.
const STATE_LOGIC: Figure = { value: 3.3, source: PROTOSUPPLIES, estimate: true };

// Estimate. "Operating Current: 30mA" (Components101) is the only milliamp
// figure we could read; it does not say which state. Pairing draws more
// (about 45 mA in other listings, which we could not re-open), so the worst
// case is that figure, and the typical is the printed 30 mA.
const VCC_DRAW: Figure = { value: 45, source: COMPONENTS101, estimate: true };
const VCC_TYPICAL: Figure = { value: 30, source: COMPONENTS101, estimate: true };

export const hc05Bluetooth: PartDef = {
  id: "hc05-bluetooth",
  name: "HC-05 Bluetooth module",
  category: "Helpers",
  description:
    "The HC-05 Bluetooth serial module on its common 6-pin breakout (STATE, RXD, TXD, GND, VCC, EN). Power it from 3.6-6 V (5 V is typical). Its RXD and TXD are 3.3 V: a 5 V board's TX needs a level shifter into RXD, while its TXD reads fine on a 5 V board. On an Uno, D0 and D1 are shared with USB; SoftwareSerial works on other pins. Cross the wires: board TX to RXD, TXD to board RX.",
  keywords: ["hc-05", "hc05", "bluetooth", "serial", "uart", "wireless", "zs-040"],
  priceUsd: 6,
  priceCny: estimatedCny(6, "HC-05 蓝牙模块 主从一体"),
  buy: searchBuy("HC-05 蓝牙模块 主从一体"),
  sources: [PROTOSUPPLIES, COMPONENTS101],
  // STATE, RXD, TXD, GND, VCC, EN: the header order on the ZS-040 page. The
  // first three go on the left and the rest on the right, because "STATE" is
  // too wide for the narrow top and bottom label columns.
  pins: [
    {
      id: "state",
      label: "STATE",
      kind: "output",
      group: "header",
      side: "left",
      logic: STATE_LOGIC,
    },
    {
      id: "rxd",
      label: "RXD",
      kind: "input",
      group: "header",
      side: "left",
      logic: LOGIC,
      tolerant5V: false,
      required: true,
    },
    {
      id: "txd",
      label: "TXD",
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
      side: "right",
      required: true,
    },
    {
      id: "vcc",
      label: "VCC",
      kind: "power-in",
      group: "header",
      side: "right",
      minInVolts: VCC_MIN,
      maxInVolts: VCC_MAX,
      drawMa: VCC_DRAW,
      typicalMa: VCC_TYPICAL,
      required: true,
    },
    // EN high enters AT command mode (Components101). Optional. Its level is
    // not printed anywhere we could read; treated as 3.3 V and not 5 V
    // tolerant, the safe side.
    {
      id: "en",
      label: "EN",
      kind: "input",
      group: "header",
      side: "right",
      logic: STATE_LOGIC,
      tolerant5V: false,
    },
  ],
};
