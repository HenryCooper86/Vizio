import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Adafruit's guide to its VL53L0X time-of-flight distance sensor breakout,
// the board this part is: the pinout page.
const ADAFRUIT =
  "https://learn.adafruit.com/adafruit-vl53l0x-micro-lidar-distance-sensor-breakout/pinouts";

// ST's datasheet for the sensor on it.
const ST = "https://www.st.com/resource/en/datasheet/vl53l0x.pdf";

// "Since the chip uses 2.8 VDC, we have included a voltage regulator on
// board that will take 3-5VDC and safely convert it down." (Adafruit)
const VIN_MIN: Figure = { value: 3, source: ADAFRUIT };
const VIN_MAX: Figure = { value: 5, source: ADAFRUIT };

// ST's datasheet, Table 10 (consumption at ambient temperature): "Active
// ranging average consumption (including VCSEL) … 19 mA" typical, and "Average
// power consumption at 10 Hz with 33 ms ranging sequence … 20" mA maximum. The
// breakout's linear regulator passes the chip's current on to VIN. The table's
// note that "Peak current (including VCSEL) can reach 40 mA" is the laser's own
// short pulses, which a supply's budget here (heat, a USB port) is not a limit on.
const VIN_DRAW: Figure = { value: 20, source: ST };
const VIN_TYPICAL: Figure = { value: 19, source: ST };

// "2v8 - this is the 2.8V output from the voltage regulator, you can grab up
// to 100mA from this if you like" (Adafruit).
const OUT_2V8: Figure = { value: 2.8, source: ADAFRUIT };
const OUT_2V8_MAX: Figure = { value: 100, source: ADAFRUIT };

// "To power the board, give it the same power as the logic level of your
// microcontroller" (Adafruit): the I²C lines work at Vin's level.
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
  };
}

export const vl53l0x: PartDef = {
  id: "vl53l0x",
  name: "VL53L0X distance sensor",
  category: "Sensors",
  description:
    "Adafruit's breakout for the ST VL53L0X time-of-flight sensor, which measures distance with a small laser over I²C (address 0x29). It has a 2.8 V regulator, so power Vin from the board's own logic voltage, 3.3 V or 5 V. SCL and SDA go to the board's I²C pins; GPIO and SHDN are optional.",
  keywords: ["vl53l0x", "vl53", "tof", "time of flight", "laser", "distance", "range", "i2c"],
  priceUsd: 15,
  priceCny: estimatedCny(15, "VL53L0X 激光测距模块"),
  buy: searchBuy("VL53L0X 激光测距模块"),
  sources: [ADAFRUIT, ST],
  // "the default I2C address is 0x29. You can change it, but only in software. That means you have to wire the SHUTDOWN
  // pin and hold all but one sensor in reset while you reconfigure one sensor at a time" (Adafruit)
  i2c: { address: 0x29, source: ADAFRUIT, heldOffBy: "shdn" },
  // Header order as printed: VIN, 2v8, GND, GPIO, SHDN, SCL, SDA.
  pins: [
    {
      id: "vin",
      label: "VIN",
      kind: "power-in",
      group: "header",
      side: "left",
      minInVolts: VIN_MIN,
      maxInVolts: VIN_MAX,
      drawMa: VIN_DRAW,
      typicalMa: VIN_TYPICAL,
      required: true,
    },
    {
      id: "2v8",
      label: "2v8",
      kind: "power-out",
      group: "header",
      side: "left",
      volts: OUT_2V8,
      maxCurrentMa: OUT_2V8_MAX,
      drawsFrom: { pins: ["vin"], converter: "linear" },
    },
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "header",
      side: "left",
      required: true,
    },
    // "GPIO - this is a pin that is used by the sensor to indicate that data
    // is ready. … Note there is no level shifting on this pin, you may not be
    // able to read the 2.8V-logic-level voltage" (Adafruit). Optional.
    {
      id: "gpio",
      label: "GPIO",
      kind: "output",
      group: "header",
      side: "left",
      logic: OUT_2V8,
    },
    // "SHDN … There's a level-shifting diode so you can use 3-5V logic on
    // this pin. When the pin is pulled low, the sensor goes into shutdown
    // mode." (Adafruit) Optional.
    {
      id: "shdn",
      label: "SHDN",
      kind: "input",
      group: "header",
      side: "left",
      logic: { followsPin: "vin" },
      tolerant5V: true,
    },
    i2c("scl", "SCL", "i2c-scl"),
    i2c("sda", "SDA", "i2c-sda"),
  ],
};
