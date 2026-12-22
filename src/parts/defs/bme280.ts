import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Bosch Sensortec's BME280 datasheet (BST-BME280-DS002).
const BOSCH =
  "https://www.bosch-sensortec.com/media/boschsensortec/downloads/datasheets/bst-bme280-ds002.pdf";
// Adafruit's guide to its BME280 breakout, the board this part is: the pinout page.
const ADAFRUIT =
  "https://learn.adafruit.com/adafruit-bme280-humidity-barometric-pressure-temperature-sensor-breakout/pinouts";

// The chip itself runs at "VDD main supply voltage range: 1.71 V to 3.6 V"
// (Bosch), so the breakout carries a regulator: "we have included a voltage
// regulator on board that will take 3-5VDC and safely convert it down"
// (Adafruit). Vin therefore takes 3 V to 5 V.
const VIN_MIN: Figure = { value: 3, source: ADAFRUIT };
const VIN_MAX: Figure = { value: 5, source: ADAFRUIT };

// Estimate. The chip draws microamps on average ("3.6 µA @ 1 Hz humidity,
// pressure and temperature") and at most 714 µA while it measures pressure
// ("Current during pressure measurement … 714 µA", Bosch). No document gives
// the breakout's regulator and level-shifter current; about 1 mA covers the
// chip's peak with a margin for them.
const VIN_DRAW: Figure = { value: 1, source: BOSCH, estimate: true };

// "3Vo - this is the 3.3V output from the voltage regulator, you can grab up
// to 100mA from this if you like" (Adafruit).
const OUT_3V: Figure = { value: 3.3, source: ADAFRUIT };
const OUT_3V_MAX: Figure = { value: 100, source: ADAFRUIT };

// "All pins going into the breakout have level shifting circuitry to make
// them 3-5V logic level safe. Use whatever logic level is on Vin!"
// (Adafruit). So every signal pin works at Vin's level and takes 5 V. The
// guide does not say what pull-ups the board has, so none are claimed here
// (`pullUp` is left unset rather than guessed).
function signal(id: string, label: string, extra: Partial<PinDef> = {}): PinDef {
  return {
    id,
    label,
    kind: "input",
    group: "header",
    side: "bottom",
    logic: { followsPin: "vin" },
    tolerant5V: true,
    ...extra,
  };
}

export const bme280: PartDef = {
  id: "bme280",
  name: "BME280 weather sensor",
  category: "Sensors",
  description:
    "Adafruit's breakout for the Bosch BME280, which measures temperature, relative humidity and air pressure over I²C (address 0x77; 0x76 with SDO wired to GND). It has a 3.3 V regulator and level shifting, so power Vin from the board's own logic voltage, 3.3 V or 5 V. SCK goes to the board's SCL and SDI to its SDA.",
  keywords: [
    "bme280",
    "bme-280",
    "bmp280",
    "temperature",
    "humidity",
    "pressure",
    "barometer",
    "weather",
    "i2c",
  ],
  priceUsd: 15,
  priceCny: estimatedCny(15, "BME280 温湿度气压传感器模块"),
  buy: searchBuy("BME280 温湿度气压传感器模块"),
  sources: [BOSCH, ADAFRUIT],
  // "By default, the I2C address is 0x77. If you add a jumper from SDO to GND … the address will change to 0x76" (Adafruit)
  i2c: { address: 0x77, source: ADAFRUIT, pin: { id: "sdo", when: "low", address: 0x76 } },
  // Header order, as printed on the board: VIN, 3Vo, GND, SCK, SDO, SDI, CS.
  pins: [
    {
      id: "vin",
      label: "VIN",
      kind: "power-in",
      group: "header",
      side: "bottom",
      minInVolts: VIN_MIN,
      maxInVolts: VIN_MAX,
      drawMa: VIN_DRAW,
      typicalMa: VIN_DRAW,
      required: true,
    },
    {
      id: "3vo",
      label: "3Vo",
      kind: "power-out",
      group: "header",
      side: "bottom",
      volts: OUT_3V,
      maxCurrentMa: OUT_3V_MAX,
      drawsFrom: { pins: ["vin"], converter: "linear" },
    },
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "header",
      side: "bottom",
      required: true,
    },
    // "SCK - this is also the I2C clock pin, connect to your microcontrollers
    // I2C clock line." (Adafruit)
    signal("sck", "SCK", { needs: ["i2c-scl"], required: true }),
    // SDO picks the address: "By default, the I2C address is 0x77. If you add
    // a jumper from SDO to GND … the address will change to 0x76" (Adafruit;
    // Bosch: "Connecting SDO to GND results in slave address 1110110 (0x76)").
    // Optional.
    signal("sdo", "SDO"),
    // "SDI - this is also the I2C data pin, connect to your microcontrollers
    // I2C data line." (Adafruit)
    signal("sdi", "SDI", { needs: ["i2c-sda"], required: true }),
    // CS is for SPI only ("drop it low to start an SPI transaction",
    // Adafruit); leave it unwired for I²C.
    signal("cs", "CS"),
  ],
};
