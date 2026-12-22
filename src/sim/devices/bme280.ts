// BME280 (Adafruit's breakout) on I²C. Registers from Bosch Sensortec's
// "BME280 Data sheet" (BST-BME280-DS002, rev. 1.23), chapter 5:
// - 0xD0 id: 0x60. 0xE0 reset: writing 0xB6 is a power-on reset; other values
//   do nothing, and it reads 0x00.
// - 0x88..0xA1 and 0xE1..0xE7: the trimming words (Table 16), read only. The
//   values are made up (bme280Math.ts), as every simulated reading is.
// - 0xF2 ctrl_hum osrs_h[2:0]: "Changes to this register only become effective
//   after a write operation to ctrl_meas". 0xF3 status: measuring bit 3 and
//   im_update bit 0 (a measurement is instant here, so both read 0).
//   0xF4 ctrl_meas: osrs_t[7:5], osrs_p[4:2], mode[1:0]. 0xF5 config:
//   t_sb[7:5], filter[4:2], spi3w_en[0] (kept; the filter does not average).
// - 0xF7..0xFE data: press msb/lsb/xlsb<7:4>, temp msb/lsb/xlsb<7:4>, hum
//   msb/lsb. Reset values 0x80 0x00 0x00, 0x80 0x00 0x00, 0x80 0x00; an
//   oversampling of 0 "skipped (output set to 0x80000)" (0x8000 for humidity).
// - Modes: 00 sleep (the power-on state), 01 and 10 forced (one measurement,
//   then back to sleep), 11 normal (measures continuously).
// - Resolution (section 3.4): with the IIR filter off, temperature and
//   pressure have 16 + (osrs - 1) bits (oversampling x16 and the codes above
//   it: 20); with the filter on, 20. Humidity is 16 bits.
// The address: "By default, the I2C address is 0x77 … SDO to GND … 0x76"
// (Adafruit; Bosch).
//
// The world: temperature, humidity and pressure from the scene's knobs, inside
// the datasheet's "Operating range -40…+85 °C, 0…100 % rel. humidity,
// 300…1100 hPa", plus a little noise. The raw words are the knob values run
// back through the datasheet's compensation (bme280Math.ts), so the same
// formulas with the trimming words read from the chip give the knobs back. A
// forced measurement is taken when ctrl_meas is written and kept in the data
// registers; in normal mode a read takes one sample per moment, as the
// MPU-6050 does.

import { busAddress } from "./busAddress";
import type { DeviceFactory, SceneKnob } from "../types";
import { SKIPPED_16, SKIPPED_20, TRIMMING, rawFor, trimmingBytes } from "./bme280Math";

/** The most bytes one read returns, whatever the code asks for. */
const READ_MAX = 4096;

export const BME280_ADDRESS = 0x77;
export const BME280_ADDRESS_SDO_LOW = 0x76;
export const BME280_ID = 0x60;
const REG = { id: 0xd0, reset: 0xe0, ctrlHum: 0xf2, status: 0xf3, ctrlMeas: 0xf4, config: 0xf5 } as const;
const DATA_FIRST = 0xf7;
const DATA_LAST = 0xfe;
const CALIB_LOW_FIRST = 0x88;
const CALIB_HIGH_FIRST = 0xe1;
const SOFT_RESET = 0xb6;

export const BME280_RANGE = {
  temperature: { min: -40, max: 85, step: 0.5, start: 22 },
  humidity: { min: 0, max: 100, step: 1, start: 45 },
  pressure: { min: 300, max: 1100, step: 1, start: 1013 },
} as const;

const NOISE_C = 0.05;
const NOISE_RH = 0.2;
const NOISE_HPA = 0.05;

const RESET_DATA = [0x80, 0x00, 0x00, 0x80, 0x00, 0x00, 0x80, 0x00];
const { low: CALIB_LOW, high: CALIB_HIGH } = trimmingBytes(TRIMMING);

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** A 20-bit word at `bits` of resolution: the low bits are zero. */
const quantise = (raw: number, bits: number) => raw & ~((1 << (20 - bits)) - 1);

export const bme280: DeviceFactory = (ctx) => {
  const at = busAddress(ctx);
  let temperature: number = BME280_RANGE.temperature.start;
  let humidity: number = BME280_RANGE.humidity.start;
  let pressure: number = BME280_RANGE.pressure.start;
  let regs = new Uint8Array(256);
  let humOsrs = 0; // osrs_h as ctrl_meas last latched it
  let data = RESET_DATA.slice();
  let pointer = 0;
  let sampledAt: number | null = null;

  const noise = (span: number) => (ctx.random() * 2 - 1) * span;
  const mode = () => regs[REG.ctrlMeas] & 3;

  /** One measurement of the world as the registers now say, as the eight data bytes. */
  const measure = (): number[] => {
    const oT = (regs[REG.ctrlMeas] >> 5) & 7;
    const oP = (regs[REG.ctrlMeas] >> 2) & 7;
    const filtered = ((regs[REG.config] >> 2) & 7) !== 0;
    const raw = rawFor(
      TRIMMING,
      clamp(temperature + noise(NOISE_C), BME280_RANGE.temperature.min, BME280_RANGE.temperature.max),
      clamp(pressure + noise(NOISE_HPA), BME280_RANGE.pressure.min, BME280_RANGE.pressure.max),
      clamp(humidity + noise(NOISE_RH), BME280_RANGE.humidity.min, BME280_RANGE.humidity.max),
    );
    const bits = (osrs: number) => (filtered ? 20 : 15 + Math.min(osrs, 5));
    const adcT = oT === 0 ? SKIPPED_20 : quantise(raw.adcT, bits(oT));
    const adcP = oP === 0 ? SKIPPED_20 : quantise(raw.adcP, bits(oP));
    const adcH = humOsrs === 0 ? SKIPPED_16 : raw.adcH;
    return [
      (adcP >> 12) & 0xff, (adcP >> 4) & 0xff, (adcP & 0x0f) << 4,
      (adcT >> 12) & 0xff, (adcT >> 4) & 0xff, (adcT & 0x0f) << 4,
      (adcH >> 8) & 0xff, adcH & 0xff,
    ];
  };

  /** The data bytes at time t: normal mode takes one sample per moment, so a burst reads one sample. */
  const sample = (t: number): number[] => {
    if (mode() === 3 && sampledAt !== t) {
      sampledAt = t;
      data = measure();
    }
    return data;
  };

  const powerOn = () => {
    regs = new Uint8Array(256);
    regs[REG.id] = BME280_ID;
    humOsrs = 0;
    data = RESET_DATA.slice();
    sampledAt = null;
  };
  powerOn();

  const writeReg = (reg: number, value: number) => {
    if (reg === REG.reset) {
      if (value === SOFT_RESET) powerOn();
      return;
    }
    if (reg !== REG.ctrlHum && reg !== REG.ctrlMeas && reg !== REG.config) return; // read only or reserved
    regs[reg] = value & 0xff;
    sampledAt = null; // a new setting shows in the very next read
    if (reg === REG.ctrlMeas) {
      humOsrs = regs[REG.ctrlHum] & 7; // ctrl_hum takes effect now
      const m = value & 3;
      if (m === 1 || m === 2) {
        data = measure(); // one measurement, then back to sleep
        regs[REG.ctrlMeas] &= ~3;
      }
    }
  };

  const readReg = (reg: number): number => {
    if (reg >= DATA_FIRST && reg <= DATA_LAST) return data[reg - DATA_FIRST];
    if (reg >= CALIB_LOW_FIRST && reg < CALIB_LOW_FIRST + CALIB_LOW.length) return CALIB_LOW[reg - CALIB_LOW_FIRST];
    if (reg >= CALIB_HIGH_FIRST && reg < CALIB_HIGH_FIRST + CALIB_HIGH.length) return CALIB_HIGH[reg - CALIB_HIGH_FIRST];
    if (reg === REG.reset) return 0;
    return regs[reg];
  };

  return {
    type: "bme280",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      const r = BME280_RANGE;
      return [
        { id: "temperature", kind: "range", min: r.temperature.min, max: r.temperature.max, step: r.temperature.step, value: temperature, unit: "degC" },
        { id: "humidity", kind: "range", min: r.humidity.min, max: r.humidity.max, step: r.humidity.step, value: humidity, unit: "%" },
        { id: "pressure", kind: "range", min: r.pressure.min, max: r.pressure.max, step: r.pressure.step, value: pressure, unit: "hPa" },
      ];
    },
    setScene(id, value) {
      if (typeof value !== "number" || !Number.isFinite(value)) return;
      sampledAt = null; // the very next normal-mode read shows it; a forced measurement already taken stays
      if (id === "temperature") temperature = clamp(value, BME280_RANGE.temperature.min, BME280_RANGE.temperature.max);
      else if (id === "humidity") humidity = clamp(value, BME280_RANGE.humidity.min, BME280_RANGE.humidity.max);
      else if (id === "pressure") pressure = clamp(value, BME280_RANGE.pressure.min, BME280_RANGE.pressure.max);
    },
    write: at.write,
    read: () => null,
    i2c: {
      get address() {
        return at.now();
      },
      write(bytes) {
        if (!bytes.length) return;
        pointer = bytes[0] & 0xff;
        for (const b of bytes.slice(1)) {
          writeReg(pointer, b);
          pointer = (pointer + 1) & 0xff;
        }
      },
      read(count, register, t) {
        if (register !== undefined) pointer = register & 0xff;
        sample(t);
        const out: number[] = [];
        for (let i = 0; i < Math.min(count, READ_MAX); i++) {
          out.push(readReg(pointer));
          pointer = (pointer + 1) & 0xff;
        }
        return out;
      },
    },
    tick() {},
    visual: () => ({ kind: "climate", celsius: temperature, humidity, hpa: pressure }),
  };
};
