// The BME280's trimming parameters and compensation, from Bosch Sensortec's
// "BME280 Data sheet" (BST-BME280-DS002, rev. 1.23):
// - 4.2.2 Table 16: the trimming words in 0x88..0xA1 and 0xE1..0xE7.
// - 8.1 "Compensation formulas in double precision floating point".
// This file is the one copy of the maths. The device model builds its raw
// registers by inverting `compensate`; the Serial Monitor shell and the
// scripted Python helpers read the device and call it, as the sketch and the
// helper source do in C and Python.
//
// The trimming values are made up (as every simulated reading is): plausible
// ones for a real chip. The temperature and pressure words are the example
// values Bosch prints for the BMP280.

export type Trimming = {
  T1: number; T2: number; T3: number;
  P1: number; P2: number; P3: number; P4: number; P5: number; P6: number; P7: number; P8: number; P9: number;
  H1: number; H2: number; H3: number; H4: number; H5: number; H6: number;
};

export const TRIMMING: Trimming = {
  T1: 27504, T2: 26435, T3: -1000,
  P1: 36477, P2: -10685, P3: 3024, P4: 2855, P5: 140, P6: -7, P7: 15500, P8: -14600, P9: 6000,
  H1: 75, H2: 366, H3: 0, H4: 316, H5: 50, H6: 30,
};

/** The BME280's address (SDO high or open), then the one it takes with SDO wired to GND; hosts try them in that order. */
export const CLIMATE_ADDRESSES = [0x77, 0x76] as const;

export const CALIB_LOW = 0x88; // calib00..calib25, 26 bytes
export const CALIB_LOW_LENGTH = 26;
export const CALIB_HIGH = 0xe1; // calib26..calib32, 7 bytes
export const CALIB_HIGH_LENGTH = 7;
/** The raw word a skipped channel reads (20 bits for temperature and pressure, 16 for humidity). */
export const SKIPPED_20 = 0x80000;
export const SKIPPED_16 = 0x8000;

const le16 = (v: number) => [v & 0xff, (v >> 8) & 0xff];

/** The two calibration blocks as the chip stores them (Table 16). */
export function trimmingBytes(t: Trimming = TRIMMING): { low: number[]; high: number[] } {
  const low = [
    ...le16(t.T1), ...le16(t.T2), ...le16(t.T3),
    ...le16(t.P1), ...le16(t.P2), ...le16(t.P3), ...le16(t.P4), ...le16(t.P5),
    ...le16(t.P6), ...le16(t.P7), ...le16(t.P8), ...le16(t.P9),
    0, // 0xA0 is reserved
    t.H1 & 0xff,
  ];
  const high = [
    ...le16(t.H2),
    t.H3 & 0xff,
    (t.H4 >> 4) & 0xff, // 0xE4: dig_H4 [11:4]
    (t.H4 & 0x0f) | ((t.H5 & 0x0f) << 4), // 0xE5: dig_H5 [3:0] over dig_H4 [3:0]
    (t.H5 >> 4) & 0xff, // 0xE6: dig_H5 [11:4]
    t.H6 & 0xff,
  ];
  return { low, high };
}

const s16 = (lo: number, hi: number) => (((hi << 8) | lo) << 16) >> 16;
const u16 = (lo: number, hi: number) => (hi << 8) | lo;
const s8 = (v: number) => (v << 24) >> 24;

/** The trimming words from the two blocks read at 0x88 (26 bytes) and 0xE1 (7 bytes), as Bosch's driver does. */
export function parseTrimming(low: number[], high: number[]): Trimming {
  const b = (i: number) => low[i] & 0xff;
  const h = (i: number) => high[i] & 0xff;
  return {
    T1: u16(b(0), b(1)), T2: s16(b(2), b(3)), T3: s16(b(4), b(5)),
    P1: u16(b(6), b(7)), P2: s16(b(8), b(9)), P3: s16(b(10), b(11)), P4: s16(b(12), b(13)), P5: s16(b(14), b(15)),
    P6: s16(b(16), b(17)), P7: s16(b(18), b(19)), P8: s16(b(20), b(21)), P9: s16(b(22), b(23)),
    H1: b(25),
    H2: s16(h(0), h(1)),
    H3: h(2),
    H4: (s8(h(3)) << 4) | (h(4) & 0x0f),
    H5: (s8(h(5)) << 4) | (h(4) >> 4),
    H6: s8(h(6)),
  };
}

export type Compensated = {
  /** °C. */
  celsius: number;
  /** Pa. */
  pa: number;
  /** %RH, clamped to 0..100 as the formula does. */
  humidity: number;
  /** The fine temperature the pressure and humidity formulas take. */
  tFine: number;
};

/** The fine temperature and °C for a raw temperature word (formula 8.1, BME280_compensate_T_double). */
export function compensateTemperature(t: Trimming, adcT: number): { celsius: number; tFine: number } {
  const var1 = (adcT / 16384.0 - t.T1 / 1024.0) * t.T2;
  const var2 = (adcT / 131072.0 - t.T1 / 8192.0) * (adcT / 131072.0 - t.T1 / 8192.0) * t.T3;
  return { celsius: (var1 + var2) / 5120.0, tFine: Math.trunc(var1 + var2) };
}

/** Pa for a raw pressure word at the fine temperature `tFine` (BME280_compensate_P_double). */
export function compensatePressure(t: Trimming, adcP: number, tFine: number): number {
  let var1 = tFine / 2.0 - 64000.0;
  let var2 = (var1 * var1 * t.P6) / 32768.0;
  var2 = var2 + var1 * t.P5 * 2.0;
  var2 = var2 / 4.0 + t.P4 * 65536.0;
  var1 = ((t.P3 * var1 * var1) / 524288.0 + t.P2 * var1) / 524288.0;
  var1 = (1.0 + var1 / 32768.0) * t.P1;
  if (var1 === 0.0) return 0; // the datasheet's guard against dividing by zero
  let p = 1048576.0 - adcP;
  p = ((p - var2 / 4096.0) * 6250.0) / var1;
  var1 = (t.P9 * p * p) / 2147483648.0;
  var2 = (p * t.P8) / 32768.0;
  return p + (var1 + var2 + t.P7) / 16.0;
}

/** %RH for a raw humidity word at the fine temperature `tFine` (bme280_compensate_H_double). */
export function compensateHumidity(t: Trimming, adcH: number, tFine: number): number {
  let v = tFine - 76800.0;
  v = (adcH - (t.H4 * 64.0 + (t.H5 / 16384.0) * v)) * ((t.H2 / 65536.0) * (1.0 + ((t.H6 / 67108864.0) * v) * (1.0 + (t.H3 / 67108864.0) * v)));
  v = v * (1.0 - (t.H1 * v) / 524288.0);
  return v > 100.0 ? 100.0 : v < 0.0 ? 0.0 : v;
}

/** The three readings for the three raw words. */
export function compensate(t: Trimming, adcT: number, adcP: number, adcH: number): Compensated {
  const { celsius, tFine } = compensateTemperature(t, adcT);
  return { celsius, pa: compensatePressure(t, adcP, tFine), humidity: compensateHumidity(t, adcH, tFine), tFine };
}

/** The integer in [lo, hi] whose `f` is nearest `target`, for an `f` that rises (or, with `rising` false, falls) with x. */
function nearest(f: (x: number) => number, lo: number, hi: number, target: number, rising: boolean): number {
  let a = lo;
  let b = hi;
  while (b - a > 1) {
    const mid = Math.floor((a + b) / 2);
    if (f(mid) < target === rising) a = mid;
    else b = mid;
  }
  return Math.abs(f(a) - target) <= Math.abs(f(b) - target) ? a : b;
}

/**
 * The raw words a chip with trimming `t` would read in air at `celsius`,
 * `hpa` and `rh` (%): the compensation run backwards by bisection (each
 * formula is monotonic in its raw word). Pressure and humidity depend on the
 * temperature word through t_fine, so that one is found first.
 */
export function rawFor(t: Trimming, celsius: number, hpa: number, rh: number): { adcT: number; adcP: number; adcH: number } {
  const adcT = nearest((x) => compensateTemperature(t, x).celsius, 0, 0xfffff, celsius, true);
  const { tFine } = compensateTemperature(t, adcT);
  const adcP = nearest((x) => compensatePressure(t, x, tFine), 0, 0xfffff, hpa * 100, false);
  const adcH = nearest((x) => compensateHumidity(t, x, tFine), 0, 0xffff, rh, true);
  return { adcT, adcP, adcH };
}

/** The bus a host reads the chip over (the shells' side of the device). */
export type ClimateBus = {
  write(bytes: number[]): void;
  /** `count` bytes from `register`; fewer when nothing answers. */
  read(count: number, register: number): number[];
};

/** ctrl_hum: humidity x1. ctrl_meas: temperature x1, pressure x1, forced mode (the Adafruit library's own recipe, minus its filter). */
export const FORCED_CTRL_HUM = 0x01;
export const FORCED_CTRL_MEAS = 0x25;

export type Climate = { celsius: number; humidity: number; hpa: number };

/**
 * What a host does to read the weather: the calibration, one forced
 * measurement, the eight data bytes 0xF7..0xFE, the datasheet's maths. The
 * generated Arduino sketch and the Python helpers do the same in their own
 * language; null when the chip does not answer.
 */
export function readClimate(bus: ClimateBus): Climate | null {
  const low = bus.read(CALIB_LOW_LENGTH, CALIB_LOW);
  const high = bus.read(CALIB_HIGH_LENGTH, CALIB_HIGH);
  if (low.length !== CALIB_LOW_LENGTH || high.length !== CALIB_HIGH_LENGTH) return null;
  const trim = parseTrimming(low, high);
  bus.write([0xf2, FORCED_CTRL_HUM]);
  bus.write([0xf4, FORCED_CTRL_MEAS]);
  const d = bus.read(8, 0xf7);
  if (d.length !== 8) return null;
  const adcP = (d[0] << 12) | (d[1] << 4) | (d[2] >> 4);
  const adcT = (d[3] << 12) | (d[4] << 4) | (d[5] >> 4);
  const adcH = (d[6] << 8) | d[7];
  const c = compensate(trim, adcT, adcP, adcH);
  return { celsius: c.celsius, humidity: c.humidity, hpa: c.pa / 100 };
}
