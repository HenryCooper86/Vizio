import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";
import { addressSetting, jumperOptions } from "../i2c";

// NXP's PCA9685 product data sheet.
const NXP = "https://www.nxp.com/docs/en/data-sheet/PCA9685.pdf";
// Adafruit's guide to its 16-channel 12-bit PWM/servo driver, the board this
// part is: the pinout page.
const ADAFRUIT = "https://learn.adafruit.com/16-channel-pwm-servo-driver/pinouts";
const CHAINING = "https://learn.adafruit.com/16-channel-pwm-servo-driver/chaining-drivers";

// VCC is the chip's logic supply: "connect this to the logic level you want
// to use for the PCA9685 output, should be 3 - 5V max!" (Adafruit). The chip
// itself "operates with a supply voltage range of 2.3 V to 5.5 V" (NXP); the
// board's narrower range is the one kept.
const VCC_MIN: Figure = { value: 3, source: ADAFRUIT };
const VCC_MAX: Figure = { value: 5, source: ADAFRUIT };

// "IDD supply current, operating mode; no load … typ 6, max 10 mA" (NXP).
// A servo's signal input takes next to nothing from an output, so the
// no-load figures stand.
const VCC_DRAW: Figure = { value: 10, source: NXP };
const VCC_TYPICAL: Figure = { value: 6, source: NXP };

// V+ is the servos' supply, passed straight through to the middle pin of
// every output port: "This is an optional power pin that will supply
// distributed power to the servos … It is not used at all by the chip. …
// You should provide 5-6VDC if you are using servos. If you have to, you can
// go higher to 12VDC" (Adafruit). So the board itself takes up to 12 V here
// and draws nothing from it; what the servos may take is their own figure.
const VPLUS_MAX: Figure = { value: 12, source: ADAFRUIT };

// The I²C lines: "Can use 3V or 5V logic, and has a weak pullup to VCC"
// (Adafruit; "the 10K pullups on SCL/SDA"), and the chip has "5.5 V tolerant
// inputs" (NXP). The pull-ups put VCC's level on the bus (`pullUp`).
function i2c(id: string, label: string, need: "i2c-sda" | "i2c-scl"): PinDef {
  return {
    id,
    label,
    kind: "input",
    group: "control",
    side: "left",
    logic: { followsPin: "vcc" },
    tolerant5V: true,
    needs: [need],
    required: true,
    pullUp: true,
  };
}

// "There are 16 output ports. Each port has 3 pins: V+, GND and the PWM
// output. … the output logic is the same as VCC" (Adafruit). Only the PWM
// pin is drawn for each port: a servo's V+ and ground go to the V+ and GND
// pins here, or straight to its supply, which is the same net. "Max current
// per pin is 25mA" (Adafruit; NXP: "25 mA sink, 10 mA source capability at
// 5 V"), far above what a servo's signal input takes.
const OUTPUTS: PinDef[] = Array.from({ length: 16 }, (_, n) => ({
  id: `pwm${n}`,
  label: `PWM${n}`,
  kind: "output" as const,
  group: "outputs",
  side: "right" as const,
  logic: { followsPin: "vcc" },
}));

export const pca9685: PartDef = {
  id: "pca9685",
  name: "PCA9685 16-channel servo driver",
  category: "Drivers",
  description:
    "Adafruit's 16-channel 12-bit PWM/servo driver, built on the NXP PCA9685. A board talks to it over I²C (address 0x40) and it makes up to 16 servo signals on its own, all at one frequency. VCC is its logic supply, 3.3 V or 5 V to match the board; V+ is the servos' supply (5–6 V), passed through to every output port and not used by the chip.",
  keywords: [
    "pca9685",
    "pca-9685",
    "servo driver",
    "pwm driver",
    "16 channel",
    "16-channel",
    "servo shield",
    "i2c",
  ],
  priceUsd: 15,
  priceCny: estimatedCny(15, "PCA9685 16路舵机驱动板"),
  buy: searchBuy("PCA9685 16路舵机驱动板"),
  sources: [NXP, ADAFRUIT, CHAINING],
  settings: [
    addressSetting(0x40, jumperOptions(0x40, 1), "The address the solder jumpers at the board's edge set: A0, A1 and A2 add 1, 2 and 4 to 0x40. Two boards on one bus need different ones."),
  ],
  // "The I2C base address for each board is 0x40 … use a drop of solder to bridge the corresponding address jumper for
  // each binary '1' in the address" (Adafruit). A3 to A5 are left out: eight boards are 128 servos.
  i2c: { address: 0x40, source: CHAINING, chosen: "jumpers" },

  // The control header, in the board's printed order: GND, OE, SCL, SDA, VCC, V+.
  pins: [
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "control",
      side: "left",
      required: true,
    },
    // "Output enable. … When this pin is low all pins are enabled. … Pulled
    // low by default so it's an optional pin!" (Adafruit)
    {
      id: "oe",
      label: "OE",
      kind: "input",
      group: "control",
      side: "left",
      logic: { followsPin: "vcc" },
      tolerant5V: true,
    },
    i2c("scl", "SCL", "i2c-scl"),
    i2c("sda", "SDA", "i2c-sda"),
    {
      id: "vcc",
      label: "VCC",
      kind: "power-in",
      group: "control",
      side: "left",
      minInVolts: VCC_MIN,
      maxInVolts: VCC_MAX,
      drawMa: VCC_DRAW,
      typicalMa: VCC_TYPICAL,
      required: true,
    },
    {
      id: "vplus",
      label: "V+",
      kind: "power-in",
      group: "control",
      side: "left",
      maxInVolts: VPLUS_MAX,
    },
    ...OUTPUTS,
  ],
};
