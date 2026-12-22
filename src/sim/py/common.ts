// Board lookups the two Python bindings share: which board pin a language
// number reaches, and which simulated devices are wired.

import { PCA9685_ADDRESS } from "../devices/pca9685Math";
import { isOledType } from "../oledScreens";
import type { SetupPin } from "../../export/pinSetupModel";
import type { Device, SimBoard, SimDevice } from "../types";
import { CLIMATE_ADDRESSES, readClimate } from "../devices/bme280Math";
import { VL53L0X_ADDRESS, rangeMm } from "../devices/vl53l0xMath";
import { LUX_ADDRESSES, luxReading as luxFromBus } from "../devices/bh1750Math";
import { ORIENTATION_ADDRESSES, orientationReading } from "../devices/bno085Math";

/** The board pin a GP / BCM number reaches, or null when nothing is wired there. */
export function boardPinFor(board: SimBoard, n: number): string | null {
  return board.setup.pins.find((p) => p.number === String(n))?.boardPin ?? onboardPin(board.board.type, n);
}

/** The Pico 2's on-board LED is on GP25, which no header pin carries ("GPIO25 … LED", its datasheet). */
export const PICO_LED_GP = 25;
/**
 * The Pico W's on-board LED is on its wireless chip, not on a GPIO of the
 * RP2040: "WL_GPIO0 OP connected to user LED" (Pico W datasheet §2.1,
 * https://datasheets.raspberrypi.com/picow/pico-w-datasheet.pdf). MicroPython
 * reaches it by name only, `Pin("LED")`, which its port maps to the pin it
 * prints as EXT_GPIO0 ("LED,EXT_GPIO0", ports/rp2/boards/RPI_PICO_W/pins.csv).
 * The number here is this simulator's own key for that pin: no `Pin(n)`
 * a program can write reaches it (GP numbers stop at 29), so `Pin(25)` on a
 * Pico W lights nothing, as on the board (R177).
 */
export const PICO_W_LED = 64;

/** The pin `Pin("LED")` stands for on a board, or null where the board has no such name. */
export function ledPinNumber(boardType: string): number | null {
  return boardType === "pi-pico-2" ? PICO_LED_GP : boardType === "pi-pico-w" ? PICO_W_LED : null;
}

/**
 * A pin the code can drive that only lights an on-board LED: the board pin id
 * the board's own state keeps it under (R165), or null.
 */
export function onboardPin(boardType: string, n: number): string | null {
  if (boardType === "pi-pico-2" && n === PICO_LED_GP) return "gp25";
  if (boardType === "pi-pico-w" && n === PICO_W_LED) return "wl-gpio0";
  return null;
}

/** Every wired part of `type` (simulated or not) with the board pins it reaches. */
/** The OLEDs wired to the board (R197): the 0.96 inch SSD1306, the 0.91 inch 128x32, the SH1106 and the 0.49 inch module. */
export function wiredOled(board: SimBoard): SimDevice[] {
  return board.devices.filter((d) => isOledType(d.part.type) && d.pins.length > 0);
}

export function wiredOfType(board: SimBoard, type: string): SimDevice[] {
  return board.devices.filter((d) => d.part.type === type && d.pins.length > 0);
}

/** Where a wired part answers on the bus, as Python writes it: its model's address, else the usual one (R218). */
export const addressText = (d: SimDevice, usual: number): string => `0x${(d.device?.i2c?.address ?? usual).toString(16).toUpperCase()}`;

/**
 * The servo helper's parameters for the boards wired: the plain two, or an
 * `address` as well when there is more than one PCA9685, or one with bridged
 * jumpers, whose first is what it means without it.
 */
export function servoDriverParams(boards: SimDevice[]): { params: string; address: string; first: number } {
  const first = boards[0]?.device?.i2c?.address ?? PCA9685_ADDRESS;
  const plain = boards.length < 2 && first === PCA9685_ADDRESS;
  const text = `0x${first.toString(16).toUpperCase()}`;
  return { params: plain ? "channel, angle" : `channel, angle, address=${text}`, address: plain ? text.toLowerCase() : "address", first };
}

export function setupPinOf(d: SimDevice, devicePin: string): SetupPin | undefined {
  return d.pins.find((p) => p.devicePin === devicePin)?.boardPin;
}

export const HCSR04 = "hc-sr04";
export const MPU6050 = "mpu6050-gy521";
export const OLED = "ssd1306-oled-i2c";
export const LCD1602 = "lcd-1602-i2c";
export const MAX7219 = "max7219-matrix";
export const HT16K33 = "ht16k33-alphanumeric";
export const LD19 = "ld19-lidar";
export const MPU_ADDR = 0x68;
export const BME280 = "bme280";
export const BH1750 = "bh1750";
export const BNO085 = "bno085";
export const DS3231 = "ds3231";
export const PCA9685 = "pca9685";
export const VL53L0X = "vl53l0x";
export const DHT22 = "dht22";

/** The VL53L0X reading `range_mm()` returns: one single-shot range over the chip's I²C at 0x29 (8190 when no target), or null when it does not answer. */
export function rangeReading(find: (address: number) => Device["i2c"] | null | undefined, t: number): number | null {
  const i2c = find(VL53L0X_ADDRESS);
  return i2c ? rangeMm({ write: (bytes) => i2c.write(bytes, t), read: (count, reg) => i2c.read(count, reg, t) }) : null;
}

/** The BH1750 reading `lux()` returns: one continuous H-resolution measurement over I²C at 0x23, else 0x5C, as the Python source does; lux to one decimal, or null when it does not answer. */
export function luxReadingAt(find: (address: number) => Device["i2c"] | null | undefined, t: number): number | null {
  const i2c = LUX_ADDRESSES.map(find).find((x) => x);
  const lux = i2c && luxFromBus({ write: (bytes) => i2c.write(bytes, t), read: (count, reg) => i2c.read(count, reg, t) });
  return lux === null || lux === undefined ? null : roundTo(lux, 1);
}

/** The BNO085 reading `orientation()` returns: the Set Feature packet and the rotation vector over I²C at 0x4A, else 0x4B, as the Python source does; (yaw, pitch, roll) in degrees to one decimal, or null when it does not answer. */
export function orientationAt(find: (address: number) => Device["i2c"] | null | undefined, t: number): [number, number, number] | null {
  const i2c = ORIENTATION_ADDRESSES.map(find).find((x) => x);
  const o = i2c && orientationReading({ write: (bytes) => i2c.write(bytes, t), read: (count) => i2c.read(count, undefined, t) });
  return o ? [roundTo(o.yaw, 1), roundTo(o.pitch, 1), roundTo(o.roll, 1)] : null;
}

/** The BME280 reading the `climate()` helpers return: the chip is read over I²C at 0x77, else 0x76, as their Python source does. */
export function climateReading(find: (address: number) => Device["i2c"] | null | undefined, t: number): [number, number, number] | null {
  const i2c = CLIMATE_ADDRESSES.map(find).find((x) => x);
  const c = i2c && readClimate({ write: (bytes) => i2c.write(bytes, t), read: (count, reg) => i2c.read(count, reg, t) });
  return c ? [roundTo(c.celsius, 1), roundTo(c.humidity, 1), roundTo(c.hpa, 1)] : null;
}

/**
 * The Python lines that turn the BME280's bytes into (°C, %RH, hPa): `lo` (26
 * bytes from 0x88), `hi` (7 from 0xE1) and `raw` (8 from 0xF7) in, the
 * datasheet's section 8.1 formulas, a `return`. `pad` indents them; the
 * caller supplies the reads (they differ between I2C APIs).
 */
export function climateMaths(pad: string): string[] {
  return [
    "T1, T2, T3, P1, P2, P3, P4, P5, P6, P7, P8, P9 = struct.unpack('<HhhHhhhhhhhh', lo[:24])",
    "H1 = lo[25]",
    "H2 = struct.unpack('<h', hi[0:2])[0]",
    "H3 = hi[2]",
    "H4 = (struct.unpack('b', hi[3:4])[0] << 4) | (hi[4] & 0x0F)",
    "H5 = (struct.unpack('b', hi[5:6])[0] << 4) | (hi[4] >> 4)",
    "H6 = struct.unpack('b', hi[6:7])[0]",
    "adc_p = (raw[0] << 12) | (raw[1] << 4) | (raw[2] >> 4)",
    "adc_t = (raw[3] << 12) | (raw[4] << 4) | (raw[5] >> 4)",
    "adc_h = (raw[6] << 8) | raw[7]",
    "# the data sheet's double precision formulas (section 8.1)",
    "v1 = (adc_t / 16384 - T1 / 1024) * T2",
    "v2 = (adc_t / 131072 - T1 / 8192) * (adc_t / 131072 - T1 / 8192) * T3",
    "t_fine = int(v1 + v2)",
    "celsius = (v1 + v2) / 5120",
    "v1 = t_fine / 2 - 64000",
    "v2 = v1 * v1 * P6 / 32768",
    "v2 = v2 + v1 * P5 * 2",
    "v2 = v2 / 4 + P4 * 65536",
    "v1 = (P3 * v1 * v1 / 524288 + P2 * v1) / 524288",
    "v1 = (1 + v1 / 32768) * P1",
    "pa = 0",
    "if v1:",
    "    pa = (1048576 - adc_p - v2 / 4096) * 6250 / v1",
    "    v1 = P9 * pa * pa / 2147483648",
    "    v2 = pa * P8 / 32768",
    "    pa = pa + (v1 + v2 + P7) / 16",
    "h = t_fine - 76800",
    "h = (adc_h - (H4 * 64 + H5 / 16384 * h)) * (H2 / 65536 * (1 + H6 / 67108864 * h * (1 + H3 / 67108864 * h)))",
    "h = h * (1 - H1 * h / 524288)",
    "h = max(0.0, min(100.0, h))",
    "return (round(celsius, 1), round(h, 1), round(pa / 100, 1))",
  ].map((l) => pad + l);
}

/** Big-endian signed 16-bit values from raw bytes. */
export function int16s(bytes: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const v = (bytes[i] << 8) | bytes[i + 1];
    out.push(v >= 0x8000 ? v - 0x10000 : v);
  }
  return out;
}

/** Python's round-half-to-even for a whole number. */
export function roundHalfEven(x: number): number {
  const f = Math.floor(x);
  const diff = x - f;
  if (diff < 0.5) return f;
  if (diff > 0.5) return f + 1;
  return f % 2 === 0 ? f : f + 1;
}

/**
 * Round to `d` decimals the way Python's round() does. `toFixed` rounds the
 * exact binary value correctly, except that an exact tie goes away from zero;
 * Python sends an exact tie to the even neighbour, so ties are found from the
 * exact decimal expansion and handled here.
 */
export function roundTo(x: number, d: number): number {
  if (!Number.isFinite(x) || d > 15) return x;
  if (d < 0) {
    const scale = 10 ** -d;
    return roundHalfEven(x / scale) * scale;
  }
  const exact = Math.abs(x).toFixed(Math.min(100, d + 60));
  const dot = exact.indexOf(".");
  const tail = exact.slice(dot + 1 + d);
  const nearest = Number(x.toFixed(d));
  if (!/^50*$/.test(tail)) return nearest;
  const kept = exact.slice(0, dot + 1 + d).replace(/\.$/, "");
  const lastDigit = Number(kept[kept.length - 1]);
  if (lastDigit % 2 !== 0) return nearest;
  return x < 0 ? -Number(kept) : Number(kept);
}
