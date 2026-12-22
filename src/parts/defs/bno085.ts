import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Adafruit's learn guide for its 9-DOF Orientation IMU Fusion Breakout -
// BNO085 (product 4754), "Pinouts": the board's own pins and their wording.
const ADA = "https://learn.adafruit.com/adafruit-9-dof-orientation-imu-fusion-breakout-bno085/pinouts";
// Adafruit's product page: the board's size and price.
const SHOP = "https://www.adafruit.com/product/4754";
// CEVA's BNO080/BNO085 datasheet (1000-3927 v1.17): the chip's figures and
// the I²C address, the PS1/PS0 table and SHTP.
const DS = "https://www.ceva-ip.com/wp-content/uploads/BNO080_085-Datasheet.pdf";
// Hillcrest's SH-2 Reference Manual v1.2 (1000-3625): the reports.
const SH2 = "https://cdn.sparkfun.com/assets/4/d/9/3/8/SH-2-Reference-Manual-v1.2.pdf";
// Adafruit's board files (Adafruit_BNO08x.brd and its schematic): the header's
// twelve pins (JP1: VIN, 3Vo, GND, SCL, SDA, INT; JP2: BT, P0, P1, RST, DI,
// CS), RST through the 74AHC4050 level shifter with a 10 kΩ pull-up to VIN,
// and INT straight from the chip's H_INTN.
const BOARD = "https://github.com/adafruit/Adafruit-BNO08x-PCB";

// "An on-board regulator accepts 3-5 VDC and steps it down for the 3 V sensor
// chip" (Adafruit).
const VIN_MIN: Figure = { value: 3, source: ADA };
const VIN_MAX: Figure = { value: 5, source: ADA };

// Estimate. The datasheet's power table (Figure 6-17, "VDDIO=3V and VDD=3.3V")
// lists the chip alone: gyro rotation vector at 1000 Hz, the busiest row,
// 7.14 mA on VDDIO and 7.50 mA on VDD, 14.64 mA in all; the 6- and 9-axis
// fusion outputs at 100 Hz, the usual head-tracking rate, 3.50 mA and 7.50 mA,
// 11.0 mA in all. The board's regulator and level shifter are not in it, and
// Adafruit gives no board figure.
const VIN_PEAK: Figure = { value: 14.64, source: DS, estimate: true };
const VIN_TYPICAL: Figure = { value: 11, source: DS, estimate: true };

// "3Vo: 3.3V regulator output. Up to 100 mA can be drawn" (Adafruit).
const OUT_3V: Figure = { value: 3.3, source: ADA };
const OUT_3V_MAX: Figure = { value: 100, source: ADA };

// "SCL, SDA: level-shifted for 3-5V logic, with a 10K pullup" (Adafruit), so
// the lines work at the level of VIN (`pullUp`), as the chip's own side is
// level-shifted. DI (the address pin) is shifted the same way.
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

export const bno085: PartDef = {
  id: "bno085",
  name: "BNO085 orientation sensor",
  category: "Sensors",
  description:
    "Adafruit's BNO085 9-DOF breakout: an accelerometer, gyroscope and magnetometer with the chip's own sensor fusion, which reports where the board points as a quaternion (yaw, pitch and roll come from it), the sensor for head tracking. I²C at 0x4A (0x4B with DI high), on 3 V to 5 V; SCL and SDA are level-shifted with 10 kΩ pull-ups. The P0 and P1 pins (and their solder jumpers) pick the interface and are pulled low, which is I²C; leave them. The header's BT, P0, P1 and CS pins are for the other interfaces and are left out here, unwired. INT (active low, data ready) and RST (active low) are optional. The chip speaks SHTP, not registers, so it needs a library or the helper the Console gives.",
  keywords: ["bno085", "bno080", "bno08x", "imu", "orientation", "quaternion", "head tracking", "headtracker", "9-dof", "9dof", "fusion", "gyro", "i2c", "hud", "helmet", "ceva"],
  priceUsd: 29.5,
  priceCny: estimatedCny(29.5, "BNO085 九轴姿态传感器 模块"),
  buy: searchBuy("BNO085 九轴姿态传感器 模块"),
  sources: [BOARD, ADA, DS, SH2, SHOP],
  // "DI - I2C Address pin. Pulling this pin high will change the I2C address from 0x4A to 0x4B" (Adafruit)
  i2c: { address: 0x4a, source: ADA, pin: { id: "di", when: "high", address: 0x4b } },
  // The guide's order: VIN, 3Vo, GND, SCL, SDA, DI, then INT and RST (the guide
  // gives no header layout, so the order here is the page's).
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
    {
      id: "3vo",
      label: "3Vo",
      kind: "power-out",
      group: "header",
      side: "left",
      volts: OUT_3V,
      maxCurrentMa: OUT_3V_MAX,
      drawsFrom: { pins: ["vin"], converter: "linear" },
    },
    // "GND: common ground for power and logic" (Adafruit).
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "header",
      side: "left",
      required: true,
    },
    i2c("scl", "SCL", "i2c-scl"),
    i2c("sda", "SDA", "i2c-sda"),
    // "DI: pulling it high changes the I2C address from 0x4A to 0x4B"
    // (Adafruit); the chip's SA0 pin (datasheet, 1.2.2.1). Optional, and also
    // SPI's MOSI, which this part does not model. It takes the same 3-5 V
    // logic as VIN gives, so a supply up to VIN's top may hold it (R218).
    {
      id: "di",
      label: "DI",
      kind: "input",
      group: "header",
      side: "right",
      logic: { followsPin: "vin" },
      tolerant5V: true,
      tieHigh: { maxVolts: VIN_MAX },
    },
    // "INT: interrupt/data-ready, active low" (Adafruit). The board file runs
    // it straight from the chip's H_INTN, whose I/O supply is the 3.3 V
    // regulator's output.
    {
      id: "int",
      label: "INT",
      kind: "output",
      group: "header",
      side: "right",
      logic: { value: 3.3, source: BOARD },
    },
    // "RST: reset, active low. Pull to GND to reset" (Adafruit). Optional. In
    // the board file it goes through the 74AHC4050 (U3) and has a 10 kΩ
    // pull-up to VIN, so it works at VIN's level as SCL and SDA do (R202).
    {
      id: "rst",
      label: "RST",
      kind: "input",
      group: "header",
      side: "right",
      logic: { followsPin: "vin" },
      tolerant5V: true,
      pullUp: true,
    },
  ],
};
