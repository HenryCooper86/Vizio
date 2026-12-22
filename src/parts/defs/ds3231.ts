import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Adafruit's learn guide for its DS3231 Precision RTC Breakout, "Pinouts": the
// board's own pins and their wording.
const ADA = "https://learn.adafruit.com/adafruit-ds3231-precision-rtc-breakout/pinouts";
// Maxim's DS3231 data sheet (19-5170, Rev 10, 3/15), the copy Adafruit links:
// the chip's figures and registers.
const DS = "https://cdn-shop.adafruit.com/product-files/3013/DS3231.pdf";
// Adafruit's product page (product 3013): the board's size and price.
const SHOP = "https://www.adafruit.com/product/3013";

// "the RTC can be powered from 2.3V to 5.5V power, you do not need a regulator
// or level shifter for 3.3V or 5V logic/power" (Adafruit); the data sheet's
// Recommended Operating Conditions give VCC 2.3 V min, 3.3 V typ, 5.5 V max.
const VIN_MIN: Figure = { value: 2.3, source: ADA };
const VIN_MAX: Figure = { value: 5.5, source: ADA };

// Estimate. "Temperature Conversion Current ICCSCONV ... VCC = 5.5V ... 650 µA
// max" (data sheet) is the largest supply current it lists, and it is the
// chip's; no document gives the board's own (its two 10 kΩ pull-ups add a
// little while the bus is low).
const VIN_DRAW: Figure = { value: 0.65, source: DS, estimate: true };
// Estimate. "Standby Supply Current ICCS, I²C bus inactive, 32kHz output on,
// SQW output off ... VCC = 5.5V ... 170 µA max" (data sheet): the chip's, and
// a maximum, since the data sheet gives no typical.
const VIN_TYPICAL: Figure = { value: 0.17, source: DS, estimate: true };

// "Logic 1 Input SDA, SCL VIH 0.7 x VCC" (data sheet); VCC is Vin on this
// board, so SDA and SCL read a high from 0.7 x Vin up.
const SDA_SCL_HIGH: Figure = { value: 0.7, source: DS };

// "This pin has a 10K pullup resistor to Vin" (Adafruit), on SCL and on SDA:
// the board pulls the bus up to its own supply (`pullUp`), and the chip runs
// straight from Vin, so the levels follow it.
function i2c(id: string, label: string, need: "i2c-sda" | "i2c-scl"): PinDef {
  return {
    id,
    label,
    kind: "input",
    group: "header",
    side: "left",
    logic: { followsPin: "vin" },
    minHigh: { ofLevel: SDA_SCL_HIGH },
    needs: [need],
    required: true,
    pullUp: true,
  };
}

// The three open-drain outputs have no level of their own, as the DRV8833's
// FLT: they only ever pull low, and their pull-up is not the part's (32K and
// SQW: "you need to attach a pullup to read this signal from a microcontroller
// pin"; RST: "Open drain, but has an internal 50K pullup", Adafruit). No
// new pin flag; all three are optional.
function openDrain(id: string, label: string): PinDef {
  return { id, label, kind: "output", group: "header", side: "right" };
}

export const ds3231: PartDef = {
  id: "ds3231",
  name: "DS3231 precision RTC",
  category: "Helpers",
  description:
    "Adafruit's DS3231 real-time clock breakout: a temperature-compensated clock that keeps the date and time over I²C (address 0x68, the same as the MPU-6050's default), on 2.3 V to 5.5 V, with a CR1220 coin cell holding the time when Vin is off. SCL and SDA have 10 kΩ pull-ups to Vin. 32K, SQW and RST are open drain: they need a pull-up to be read, and are optional.",
  keywords: ["ds3231", "rtc", "real time clock", "real-time clock", "clock", "time", "date", "timekeeping", "i2c", "tcxo"],
  priceUsd: 17.5,
  priceCny: estimatedCny(17.5, "DS3231 时钟模块 RTC"),
  buy: searchBuy("DS3231 时钟模块 RTC"),
  sources: [ADA, DS, SHOP],
  // Fixed: the DS3231 has no address pin, and its data sheet gives the one slave address, 1101000.
  i2c: { address: 0x68, source: DS },
  // The guide's order: Vin, GND, SCL, SDA, BAT, 32K, SQW, RST (it gives no
  // header layout, so the order here is the page's).
  pins: [
    {
      id: "vin",
      label: "Vin",
      kind: "power-in",
      group: "header",
      side: "left",
      minInVolts: VIN_MIN,
      maxInVolts: VIN_MAX,
      drawMa: VIN_DRAW,
      typicalMa: VIN_TYPICAL,
      required: true,
    },
    // "common ground for power and logic" (Adafruit).
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "header",
      side: "left",
      required: true,
    },
    // "I2C clock pin, connect to your microcontrollers I2C clock line."
    i2c("scl", "SCL", "i2c-scl"),
    // "I2C data pin, connect to your microcontrollers I2C data line."
    i2c("sda", "SDA", "i2c-sda"),
    // "this is the same connection as the positive pad of the battery. ...
    // VBat can be between 2.3V and 5.5V" (Adafruit). No current figure.
    {
      id: "bat",
      label: "BAT",
      kind: "power-in",
      group: "header",
      side: "left",
      minInVolts: { value: 2.3, source: ADA },
      maxInVolts: { value: 5.5, source: ADA },
    },
    // "32KHz oscillator output. Open drain".
    openDrain("32k", "32K"),
    // "optional square wave or interrupt output. Open drain".
    openDrain("sqw", "SQW"),
    // "designed to be used to reset an external device or indicate when main
    // power is lost. Open drain, but has an internal 50K pullup".
    openDrain("rst", "RST"),
  ],
};
