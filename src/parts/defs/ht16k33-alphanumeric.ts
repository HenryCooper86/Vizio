import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";
import { addressSetting, jumperOptions } from "../i2c";

// Adafruit's LED Backpack guide, "0.54" Alphanumeric Backpack: Pinouts": the
// board's own pins and the address jumpers.
const ADA = "https://learn.adafruit.com/adafruit-led-backpack/pinouts";
// Adafruit's product page for the red Quad Alphanumeric Display (product 1911).
const SHOP = "https://www.adafruit.com/products/1911";
// Holtek's HT16K33 data sheet (Rev 1.10), the copy Adafruit hosts: the chip's
// commands and RAM.
const HT = "https://cdn-shop.adafruit.com/datasheets/ht16K33v110.pdf";

// "VIO/VCC - This is power for the backpack. It can be 3V-5V" (Adafruit).
const VCC_MIN: Figure = { value: 3, source: ADA };
const VCC_MAX: Figure = { value: 5, source: ADA };
// Estimate. No document gives the board's supply current with the displays
// lit: the data sheet's "Operating Current IDD 1 mA typ, 2 mA max, no load"
// is the chip's alone, and the segments' current comes on top of it. Taken as
// 80 mA at most (four digits, up to 15 segments each lit at a few mA) and 30
// mA typical.
const VCC_DRAW: Figure = { value: 80, source: HT, estimate: true };
const VCC_TYPICAL: Figure = { value: 30, source: HT, estimate: true };

// "SCL - This is the I2C clock pin ... This pin is level shifted so you can use
// 3-5V logic, and there's a 10K pullup on this pin"; the same for SDA (Adafruit):
// the board pulls the bus up (`pullUp`) and reads any 3-5 V logic.
function i2c(id: string, label: string, need: "i2c-sda" | "i2c-scl"): PinDef {
  return {
    id,
    label,
    kind: "input",
    group: "header",
    side: "left",
    logic: { followsPin: "vcc" },
    needs: [need],
    required: true,
    pullUp: true,
  };
}

export const ht16k33Alphanumeric: PartDef = {
  id: "ht16k33-alphanumeric",
  name: "HT16K33 quad alphanumeric display (0.54\")",
  category: "Displays",
  description:
    "Adafruit's 0.54\" Quad Alphanumeric Display with its I²C backpack (product 1911): four 14-segment red digits driven by an HT16K33, at address 0x70 (the A0, A1 and A2 jumpers add 1, 2 and 4, up to 0x77). Power VCC from 3 V to 5 V; SCL and SDA are level shifted for 3 to 5 V logic and have 10 kΩ pull-ups. It can be dimmed in 16 steps. The board's VHi pin (5 V for the displays alone, on the STEMMA QT version) is left out. On the older board without STEMMA QT, wire its Vi2c pin to the board's logic level as well: Adafruit says both Vi2c and VCC must be connected. The 3 V minimum is Adafruit's figure for the board; the HT16K33 chip's own sheet gives 4.5 V to 5.5 V.",
  keywords: ["ht16k33", "alphanumeric", "14 segment", "fourteen segment", "quad alphanumeric", "adafruit", "backpack", "display", "led display", "text display", "i2c", "1911"],
  priceUsd: 15,
  priceCny: estimatedCny(15, "HT16K33 四位字母数字显示屏"),
  buy: searchBuy("HT16K33 四位字母数字显示屏"),
  sources: [ADA, HT, SHOP],
  settings: [
    addressSetting(0x70, jumperOptions(0x70, 1), "The address the solder jumpers on the back set: A0, A1 and A2 add 1, 2 and 4 to 0x70. Two displays on one bus need different ones."),
  ],
  // "three address jumpers, labeled A0, A1, and A2 … The default I2C address is 0x70 … A0 sets the lowest bit with a
  // value of 1, A1 … 2 and A2 … 4" (Adafruit)
  i2c: { address: 0x70, source: ADA, chosen: "jumpers" },
  // The guide's order: VIO/VCC, GND, SCL, SDA (it gives no header layout).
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
      typicalMa: VCC_TYPICAL,
      required: true,
    },
    { id: "gnd", label: "GND", kind: "ground", group: "header", side: "left", required: true },
    i2c("scl", "SCL", "i2c-scl"),
    i2c("sda", "SDA", "i2c-sda"),
  ],
};
