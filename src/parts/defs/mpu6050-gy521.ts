import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// InvenSense's MPU-6000/MPU-6050 product specification, as hosted by SparkFun.
const MPU6050 =
  "https://cdn.sparkfun.com/datasheets/Components/General%20IC/PS-MPU-6000A.pdf";
// The Arduino Playground's MPU-6050 page, the best-known GY-521 reference.
const PLAYGROUND = "https://playground.arduino.cc/Main/MPU-6050/";

// The chip runs at "VDD supply voltage range of 2.375V-3.46V" (MPU-6050), so
// the GY-521 has a 3.3 V regulator ("This sensor board has a voltage
// regulator") and its I²C pull-ups go to that 3.3 V. Its signals are 3.3 V.
const LOGIC: Figure = { value: 3.3, source: MPU6050 };

// Estimate. "It is preferred to apply 5V to the VCC pin of the sensor board",
// because with 3.3 V the regulated voltage "might be too low for a good
// working I2C bus" (Playground). Neither source gives a range for VCC. We
// accept 3.3–5.5 V; the small regulators used on these boards take up to
// about 6 V.
const VCC_MIN: Figure = { value: 3.3, source: PLAYGROUND, estimate: true };
const VCC_MAX: Figure = { value: 5.5, source: PLAYGROUND, estimate: true };

// Estimate. "3.9mA operating current when all 6 motion sensing axes and the
// DMP are enabled" (MPU-6050), plus the board's power LED: about 10 mA.
const VCC_DRAW: Figure = { value: 10, source: MPU6050, estimate: true };

// Estimate. The same "3.9mA operating current when all 6 motion sensing axes
// and the DMP are enabled" (MPU-6050), plus an allowance of about 1 mA for the
// board's power LED, whose current no document gives (rulings R50):
//   3.9 + 1 = 4.9, rounded to 5 mA.
const VCC_TYPICAL: Figure = { value: 5, source: MPU6050, estimate: true };

// SDA and SCL are open-drain: no device drives them high, the board's
// pull-ups (to 3.3 V, "sometimes 10k and sometimes 2k2", Playground) do. A
// 5 V board only pulls the lines low, so it can share the bus with a GY-521;
// the bus idles near 3.3 V, which a 5 V board still reads as high. (An Uno's
// weak internal pull-ups to 5 V lift it a little, which these boards are
// commonly run with.) This is safe only with no pull-ups to 5 V on the bus:
// the chip's limit is "VIH … 0.7*VLOGIC to VLOGIC + 0.5V" (MPU-6050), at most
// 3.8 V, so a strong 5 V pull-up from another device could exceed it. The
// pull-ups do put 3.3 V on the bus, which is too much for a board whose pins
// run lower (`pullUp`).
function i2c(id: string, label: string, need: "i2c-sda" | "i2c-scl"): PinDef {
  return {
    id,
    label,
    kind: "input",
    group: "header",
    side: "bottom",
    logic: LOGIC,
    tolerant5V: true,
    needs: [need],
    required: true,
    pullUp: true,
  };
}

// The other inputs are push-pull chip pins: "VIH … VLOGIC + 0.5V" at most
// (MPU-6050; VLOGIC is VDD on the GY-521), so 5 V on them is over the limit.
const AD0_MAX: Figure = { value: 3.8, source: MPU6050 };
const AD0_HIGH: Figure = { value: 0.7, source: MPU6050 };
function chipInput(id: string, label: string): PinDef {
  return {
    id,
    label,
    kind: "input",
    group: "header",
    side: "bottom",
    logic: LOGIC,
    tolerant5V: false,
  };
}

export const mpu6050Gy521: PartDef = {
  id: "mpu6050-gy521",
  name: "MPU-6050 gyro and accelerometer",
  category: "Sensors",
  description:
    "The GY-521 breakout for the MPU-6050 6-axis gyro and accelerometer, with an onboard 3.3 V regulator and I²C pull-ups to 3.3 V. Power it from 5 V; SDA and SCL go to the board's I²C pins.",
  keywords: [
    "mpu6050",
    "mpu-6050",
    "gy-521",
    "gy521",
    "gyro",
    "gyroscope",
    "accelerometer",
    "imu",
    "i2c",
  ],
  priceUsd: 4,
  priceCny: estimatedCny(4, "GY-521 MPU6050 模块"),
  buy: searchBuy("GY-521 MPU6050 模块"),
  sources: [MPU6050, PLAYGROUND],
  // "The pin "AD0" selects between I2C address 0x68 and 0x69. That makes it possible to have two of these sensors in a
  // project. … Connect AD0 to GND or 3.3V for the other I2C address." (Playground)
  i2c: { address: 0x68, source: PLAYGROUND, pin: { id: "ad0", when: "high", address: 0x69 } },
  // Header order: VCC, GND, SCL, SDA, XDA, XCL, AD0, INT. The Playground lists
  // this order for a no-name breakout; the GY-521 uses the same order.
  pins: [
    {
      id: "vcc",
      label: "VCC",
      kind: "power-in",
      group: "header",
      side: "bottom",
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
      side: "bottom",
      required: true,
    },
    i2c("scl", "SCL", "i2c-scl"),
    i2c("sda", "SDA", "i2c-sda"),
    // XDA/XCL: the chip's auxiliary I²C bus for an extra sensor (optional).
    chipInput("xda", "XDA"),
    chipInput("xcl", "XCL"),
    // AD0 picks the I²C address, 0x68 or 0x69: "Connect AD0 to GND or 3.3V"
    // (Playground), so a 3.3 V supply may sit on it (R218). The most it takes
    // is VLOGIC + 0.5 V = 3.8 V and it reads high from 0.7 x VLOGIC
    // (MPU-6050), so 5 V is still rule 3's. Optional.
    { ...chipInput("ad0", "AD0"), minHigh: { ofLevel: AD0_HIGH }, tieHigh: { maxVolts: AD0_MAX } },
    // INT: the chip's interrupt output (optional).
    {
      id: "int",
      label: "INT",
      kind: "output",
      group: "header",
      side: "bottom",
      logic: LOGIC,
    },
  ],
};
