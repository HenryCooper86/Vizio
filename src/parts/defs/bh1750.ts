import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// AZ-Delivery's data sheet for its GY-302 light sensor module (BH1750): the
// module's own figures, its pinout and its address rule.
const AZ =
  "https://cdn.shopify.com/s/files/1/1509/1638/files/GY-302_Licht_Sensor_Modul_Datenblatt_AZ-Delivery_Vertriebs_GmbH.pdf";
// ROHM's "BH1750FVI Digital 16bit Serial Output Type Ambient Light Sensor IC"
// technical note (No.11046EDT01, Rev.D, 2011.11): the chip on the module. ROHM's
// own link no longer answers; this is a copy of the same Rev.D document.
const ROHM = "https://wemos-docs.readthedocs.io/en/latest/_static/files/bh1750fvi-tr.pdf";

// "Operating Voltage Range: From 3.3V to 5V DC" (AZ-Delivery). The bare chip
// runs at "VCC Voltage 2.4 … 3.6 V" (ROHM), so the board carries something
// that lets it take 5 V; AZ-Delivery's sheet says only the range, so that is
// all this part says.
const VCC_MIN: Figure = { value: 3.3, source: AZ };
const VCC_MAX: Figure = { value: 5, source: AZ };

// "Max Operating Current: 190μA (max)" (AZ-Delivery); ROHM's chip figure is
// the same: "Supply Current Icc1 … 190 µA max, Ev = 100 lx".
const VCC_DRAW: Figure = { value: 0.19, source: AZ };
// Estimate. ROHM gives the chip's typical supply current "120 µA" at VCC =
// 3.0 V and 100 lx; no document gives the module's, so this is the chip's.
const VCC_TYPICAL: Figure = { value: 0.12, source: ROHM, estimate: true };

// "ADDR Input 'H' Voltage VAH 0.7 * VCC" (ROHM). AZ-Delivery: ADDR "greater or
// equal to" 0.7 x VCC gives 0x5C, lower gives 0x23.
const ADDR_HIGH: Figure = { value: 0.7, source: ROHM };
// "SCL, SDA Input 'H' Voltage VIH1 0.7 * DVI" (ROHM) is a figure against DVI,
// the chip's I²C reference voltage, and neither document says what the module
// ties DVI to. So SDA and SCL carry no `minHigh`, as on the other I²C modules:
// a threshold guessed from VCC could warn a maker about a bus that is fine.

// AZ-Delivery's page has ADDR "connected to VCC" for the second address, so
// the supply VCC is on may sit on it (`tieHigh`, R218); another supply is
// still rule 3's.
const ADDR_TIE = { maxVolts: VCC_MAX, sameAs: "vcc" };
//
// No document says what pull-ups the module has, or what it does to a 5 V
// bus, so none are claimed (`pullUp` and `tolerant5V` stay unset): the levels
// follow the supply, as on the other I²C modules.
function signal(id: string, label: string, extra: Partial<PinDef> = {}): PinDef {
  return {
    id,
    label,
    kind: "input",
    group: "header",
    side: "left",
    logic: { followsPin: "vcc" },
    ...extra,
  };
}

export const bh1750: PartDef = {
  id: "bh1750",
  name: "BH1750 light sensor (GY-302)",
  category: "Sensors",
  description:
    "The GY-302 board with ROHM's BH1750 ambient light sensor, which measures light in lux over I²C (address 0x23; 0x5C when ADDR is at 0.7 × VCC or more). AZ-Delivery's data sheet gives 3.3 V to 5 V for the board. SCL goes to the board's SCL and SDA to its SDA.",
  keywords: ["bh1750", "gy-302", "gy302", "light", "lux", "illuminance", "ambient light", "light sensor", "i2c"],
  priceUsd: 2,
  priceCny: estimatedCny(2, "GY-302 BH1750 光照传感器模块"),
  buy: searchBuy("GY-302 BH1750 光照传感器模块"),
  sources: [AZ, ROHM],
  // "By default (if ADDR voltage less than 0.7 * VCC) the sensor address will be 0x23. If it has voltage greater or
  // equal to 0.7V voltage (connected to VCC) the sensor address will be 0x5C." (AZ-Delivery)
  i2c: { address: 0x23, source: AZ, pin: { id: "addr", when: "high", address: 0x5c } },
  // Header order as AZ-Delivery lists it: VCC, GND, SCL, SDA, ADDR.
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
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "header",
      side: "left",
      required: true,
    },
    // "SCL - I2C Serial clock line connection pin" (AZ-Delivery).
    signal("scl", "SCL", { needs: ["i2c-scl"], required: true }),
    // "SDA - I2C Serial data line connection pin" (AZ-Delivery).
    signal("sda", "SDA", { needs: ["i2c-sda"], required: true }),
    // "ADDR - Device address pin … By default (if ADDR voltage less than 0.7 *
    // VCC) the sensor address will be 0x23. If it has voltage greater or equal
    // to 0.7 … (connected to VCC) the sensor address will be 0x5C." Optional.
    signal("addr", "ADDR", { minHigh: { ofLevel: ADDR_HIGH }, tieHigh: ADDR_TIE }),
  ],
};
