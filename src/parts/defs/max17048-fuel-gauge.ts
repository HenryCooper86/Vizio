import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Adafruit's guide to the MAX17048 breakout (product 5580), "Pinouts": the
// pins, the 0x36 address, the pull-ups, "powered by the connected battery, not
// by VIN", and the two JST ports.
const ADA = "https://learn.adafruit.com/adafruit-max17048-lipoly-liion-fuel-gauge-and-battery-monitor/pinouts";
// Adafruit's product page: size, price, "a 1S 3.7-4.2V Lithium Ion or Polymer
// battery".
const SHOP = "https://www.adafruit.com/product/5580";
// Adafruit's board files (Adafruit-MAX17048-STEMMA.sch / .brd): the header
// JP1 (VIN, GND, SCL, SDA, INT, QStart), the Bat and GND pads JP2, the 10 kΩ
// pull-ups to VIN, INT's pull-up and the green LED.
const BOARD = "https://github.com/adafruit/Adafruit-MAX17048-PCB";
// Analog Devices' (Maxim's) MAX17048/MAX17049 datasheet, 19-6171 Rev 7: VDD
// 2.5 V to 4.5 V, 23 µA active, the register map, ALRT open drain.
const DS = "https://cdn.sparkfun.com/assets/3/e/b/0/b/MAX17048-MAX17049_Datasheet.pdf";
// Adafruit's Arduino library: the registers it reads (VCELL 0x02, SOC 0x04,
// VERSION 0x08, CONFIG 0x0C, STATUS 0x1A, CMD 0xFE), the 0x36 address.
const LIB = "https://github.com/adafruit/Adafruit_MAX1704X";

// "VIN - The chip can safely run from 3-5VDC. To power the board, give it the
// same power as the logic level of your microcontroller" (Adafruit). VIN only
// feeds the pull-ups and the LED.
const VIN_MIN: Figure = { value: 3, source: ADA };
const VIN_MAX: Figure = { value: 5, source: ADA };
// Estimate. No document gives VIN's current. The board file puts 10 kΩ in
// series with the green LED and 10 kΩ pull-ups on SCL, SDA and INT, so at 5 V
// the LED takes about 0.3 mA and each pulled-up line at most 0.5 mA while it
// is held low: three lines (SCL, SDA, INT) at 0.5 mA plus the LED's 0.3 mA
// make 1.8 mA, a ceiling; 0.3 mA the usual.
const VIN_PEAK: Figure = { value: 1.8, source: BOARD, estimate: true };
const VIN_TYPICAL: Figure = { value: 0.3, source: BOARD, estimate: true };

// "Supply Voltage VDD 2.5 … 4.5 V" and "Supply Current … Active mode 23 typ,
// 40 max µA" (datasheet): the chip's VDD is the cell.
const BAT_MIN: Figure = { value: 2.5, source: DS };
const BAT_MAX: Figure = { value: 4.5, source: DS };
const BAT_PEAK: Figure = { value: 0.04, source: DS };
const BAT_TYPICAL: Figure = { value: 0.023, source: DS };

// "SDA, SCL … Data I/O Pins … +5.5 V" is the chip's limit; its pins sit on the
// bus at VIN's level through 10 kΩ pull-ups.
function i2c(id: string, label: string, need: "i2c-sda" | "i2c-scl"): PinDef {
  return {
    id,
    label,
    kind: "input",
    group: "header",
    side: "left",
    logic: { followsPin: "vin" },
    tolerant5V: true,
    needs: [need],
    required: true,
    pullUp: true,
  };
}

export const max17048FuelGauge: PartDef = {
  id: "max17048-fuel-gauge",
  name: "MAX17048 LiPo fuel gauge",
  category: "Sensors",
  description:
    "Adafruit's MAX17048 LiPoly/LiIon fuel gauge and battery monitor (product 5580): it reports a single cell's voltage and its percent charge over I²C at 0x36, and can pull INT low when the charge or the voltage crosses a threshold. The chip is powered by the cell, not by VIN: with no battery on Bat (or one under 2.5 V) it does not answer on the bus at all. VIN (3 V to 5 V, your logic level) feeds only the 10 kΩ pull-ups on SCL, SDA and INT and the power LED. The chip's own VDD is set by a jumper on the back, to Bat as shipped; moved to Vin at 5 V it would pass VDD's 4.5 V maximum. Bat is the cell's positive lead: the two JST-PH ports and the Bat pad are one connection, so put the battery on one port and the load or charger on the other (watch the polarity of a cell that is not Adafruit's). INT is open drain, pulled up to VIN; QStart resets the chip's gauge when taken high (it is pulled low on the board). Use a 1S cell, 3.7 V nominal and 4.2 V full.",
  keywords: ["max17048", "fuel gauge", "battery monitor", "battery gauge", "lipo gauge", "state of charge", "soc", "i2c", "stemma qt", "qwiic", "adafruit 5580", "battery level", "percent", "helmet", "wearable"],
  priceUsd: 5.95,
  priceCny: estimatedCny(5.95, "MAX17048 锂电池 电量计 模块"),
  buy: searchBuy("MAX17048 锂电池 电量计 模块"),
  sources: [ADA, SHOP, BOARD, DS, LIB],
  // Fixed ("The default I2C address is 0x36", Adafruit; the chip has no address pin).
  i2c: { address: 0x36, source: ADA },
  // The board's silk order on JP1: VIN, GND, SCL, SDA, INT, QStart; then the Bat pad (with GND) on JP2.
  pins: [
    {
      id: "vin",
      label: "VIN",
      kind: "power-in",
      group: "header",
      side: "left",
      minInVolts: VIN_MIN,
      maxInVolts: VIN_MAX,
      drawMa: VIN_PEAK,
      typicalMa: VIN_TYPICAL,
      required: true,
    },
    // "GND - common ground for power and logic" (Adafruit); the JST ports' minus is the same ground.
    { id: "gnd", label: "GND", kind: "ground", group: "header", side: "left", required: true },
    i2c("scl", "SCL", "i2c-scl"),
    i2c("sda", "SDA", "i2c-sda"),
    // "INT - Interrupt signal out … Pulled up to VIN with a 10K resistor"
    // (Adafruit); the chip's ALRT is open drain and active low. Optional.
    {
      id: "int",
      label: "INT",
      kind: "output",
      group: "header",
      side: "right",
      logic: { followsPin: "vin" },
    },
    // "QStart - Quick-start input. It allows reset of the MAX17048 through
    // hardware" (Adafruit); the board file has a 10 kΩ from it to GND, and the
    // datasheet gives VIH as 1.4 V. Optional. Its absolute maximum is 6 V
    // ("All Other Pins to GND"), so a 5 V board may drive it (`tolerant5V`).
    {
      id: "qstart",
      label: "QStart",
      kind: "input",
      group: "header",
      side: "right",
      tolerant5V: true,
      minHigh: { value: 1.4, source: DS },
    },
    // "Bat - Output from the battery input voltage": the cell, on either JST
    // port or this pad, which the chip measures and runs from.
    {
      id: "bat",
      label: "Bat",
      kind: "power-in",
      group: "battery",
      side: "bottom",
      minInVolts: BAT_MIN,
      maxInVolts: BAT_MAX,
      drawMa: BAT_PEAK,
      typicalMa: BAT_TYPICAL,
      required: true,
      cellOnly: true,
    },
  ],
};
