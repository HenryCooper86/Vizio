// The PCA9685's register map and PWM arithmetic, from NXP's "PCA9685 Product
// data sheet" (Rev. 4, 16 April 2015):
// - 7.3 Table 4: MODE1 0x00, MODE2 0x01, LEDn_ON_L/H and LEDn_OFF_L/H at
//   0x06 + 4n, ALL_LED_ON/OFF 0xFA..0xFD, PRE_SCALE 0xFE.
// - 7.3.5 Equation 1: prescale value = round(osc_clock / (4096 x update_rate)) - 1,
//   with the 25 MHz internal oscillator; the hardware forces a minimum of 3.
// This file is the one copy of the maths. The device model (pca9685.ts) turns
// the registers into each output's drive with it; the Serial Monitor sketch
// and shell, and the Python helpers' source and their native twins, write a
// servo's channel with it, so all of them agree on the counts.

import { SERVO_PULSE_US } from "./servo";

/** The address with A0..A5 open (Adafruit's board has them pulled low). */
export const PCA9685_ADDRESS = 0x40;
/** The internal oscillator, in Hz (7.3.5). */
export const OSC_HZ = 25_000_000;
/** Counts in one PWM period: 12 bits. */
export const STEPS = 4096;

export const REG = { MODE1: 0x00, MODE2: 0x01, LED0: 0x06, LAST_LED: 0x45, ALL_LED: 0xfa, PRE_SCALE: 0xfe, TEST: 0xff } as const;
export const MODE1 = { RESTART: 0x80, EXTCLK: 0x40, AI: 0x20, SLEEP: 0x10, ALLCALL: 0x01 } as const;
export const MODE2 = { INVRT: 0x10, OCH: 0x08, OUTDRV: 0x04, OUTNE: 0x03 } as const;
/** Bit 4 of LEDn_ON_H (full on) and LEDn_OFF_H (full off). */
export const FULL = 0x10;

/** Power-on values (Tables 5, 6 and 8): MODE1 asleep with ALLCALL, MODE2 totem pole, PRE_SCALE 0x1E (200 Hz). */
export const MODE1_POWER_ON = MODE1.SLEEP | MODE1.ALLCALL; // 0x11
export const MODE2_POWER_ON = MODE2.OUTDRV; // 0x04
export const PRESCALE_POWER_ON = 0x1e;
export const PRESCALE_MIN = 3;

/** The output frequency a PRE_SCALE value gives, in Hz. */
export const freqOf = (prescale: number): number => OSC_HZ / (STEPS * (prescale + 1));
/** Equation 1: the PRE_SCALE value for a frequency, at least 3. */
export const prescaleFor = (hz: number): number => Math.max(PRESCALE_MIN, Math.round(OSC_HZ / (STEPS * hz)) - 1);

/** Servo frames: 50 Hz, so PRE_SCALE 121 (an actual 50.03 Hz). */
export const SERVO_HZ = 50;
export const SERVO_PRESCALE = prescaleFor(SERVO_HZ);
/**
 * MODE1 while setting the frequency (asleep, auto-increment) and after (awake). ALLCALL is cleared: left on, the
 * chip also answers at the all-call address, 0x70, which is the HT16K33 display's, and its text would drive the servos.
 */
export const MODE1_SETUP = MODE1.SLEEP | MODE1.AI; // 0x30
export const MODE1_RUN = MODE1.AI; // 0x20

/** The pulse widths the helpers give 0° and 180°: the SG90's, which every console servo path uses (R106). */
export const SERVO_US = SERVO_PULSE_US.sg90;

/**
 * Counts of high time for a pulse of `us` microseconds: one count is
 * (prescale + 1) / 25 µs, rounded to the nearest (half up). For a whole `us`
 * this is the sketch's `(us * 25 + 61) / 122` in integers.
 */
export const countsFor = (us: number, prescale: number = SERVO_PRESCALE): number => Math.floor((us * (OSC_HZ / 1e6)) / (prescale + 1) + 0.5);
/** The pulse width in µs that `counts` of high time make. */
export const pulseUsOf = (counts: number, prescale: number): number => (counts * (prescale + 1)) / (OSC_HZ / 1e6);

/** The register of channel `n`'s LEDn_ON_L. */
export const ledReg = (n: number): number => REG.LED0 + 4 * n;

/** What `servo_driver` raises for a channel or angle out of range, in the helper source and its native alike. */
export const SERVO_DRIVER_RANGE = "channel is 0 to 15 and angle 0 to 180";

/** What the Python helpers and their natives send: a register write and a one-byte register read. */
export type PcaBus = { write(bytes: number[]): void; read(register: number): number };

/**
 * The Python helpers' `servo_driver(channel, angle)`, step for step: set 50 Hz
 * if the chip is asleep or at another frequency (PRE_SCALE is writable only
 * asleep), then the channel's ON = 0 and OFF = the pulse's counts. `angle` is
 * 0..180 and `channel` 0..15, checked by the caller. `wait` is the 1 ms the
 * helper sleeps for the oscillator.
 */
export function writeServoChannel(bus: PcaBus, channel: number, angle: number, wait: (ms: number) => void): number {
  if (bus.read(REG.PRE_SCALE) !== SERVO_PRESCALE || bus.read(REG.MODE1) & MODE1.SLEEP) {
    bus.write([REG.MODE1, MODE1_SETUP]);
    bus.write([REG.PRE_SCALE, SERVO_PRESCALE]);
    bus.write([REG.MODE1, MODE1_RUN]);
    wait(1);
  }
  const us = SERVO_US.min + (angle * (SERVO_US.max - SERVO_US.min)) / 180;
  const off = countsFor(us);
  bus.write([ledReg(channel), 0, 0, off & 0xff, off >> 8]);
  return off;
}

const hex = (n: number) => `0x${n.toString(16).toUpperCase().padStart(2, "0")}`;

/**
 * The Python lines of `servo_driver`'s body, the source twin of
 * `writeServoChannel`: `api` "machine" writes with MicroPython's
 * `i2c.writeto_mem` / `readfrom_mem` (an `i2c` in scope), "smbus" with
 * smbus2 on `bus` (inside the caller's `with SMBus(...) as bus:`). `pad`
 * indents them; `a` is the chip's address, or the name that holds it; `check` false leaves out the range check, for a program whose
 * own constants are in range.
 */
export function servoDriverPython(api: "machine" | "smbus", pad: string, check = true, a = hex(PCA9685_ADDRESS)): string[] {
  const rd = (reg: number) => (api === "machine" ? `i2c.readfrom_mem(${a}, ${hex(reg)}, 1)[0]` : `bus.read_byte_data(${a}, ${hex(reg)})`);
  const wr = (reg: number, v: string) => (api === "machine" ? `i2c.writeto_mem(${a}, ${hex(reg)}, bytes([${v}]))` : `bus.write_byte_data(${a}, ${hex(reg)}, ${v})`);
  const block =
    api === "machine"
      ? `i2c.writeto_mem(${a}, ${hex(REG.LED0)} + 4 * channel, bytes([0, 0, off & 0xFF, off >> 8]))`
      : `bus.write_i2c_block_data(${a}, ${hex(REG.LED0)} + 4 * channel, [0, 0, off & 0xFF, off >> 8])`;
  const span = SERVO_US.max - SERVO_US.min;
  return [
    ...(check ? ["if channel < 0 or channel > 15 or angle < 0 or angle > 180:", `    raise ValueError('${SERVO_DRIVER_RANGE}')`] : []),
    `if ${rd(REG.PRE_SCALE)} != ${SERVO_PRESCALE} or ${rd(REG.MODE1)} & ${hex(MODE1.SLEEP)}:`,
    `    ${wr(REG.MODE1, hex(MODE1_SETUP))}  # MODE1: sleep (PRE_SCALE is writable only asleep), auto-increment`,
    `    ${wr(REG.PRE_SCALE, String(SERVO_PRESCALE))}  # PRE_SCALE: round(25 MHz / (4096 x ${SERVO_HZ} Hz)) - 1`,
    `    ${wr(REG.MODE1, hex(MODE1_RUN))}  # wake, auto-increment on`,
    `    ${api === "machine" ? "time.sleep_ms(1)" : "time.sleep(0.001)"}  # the oscillator takes up to 500 us to start`,
    `us = ${SERVO_US.min} + angle * ${span} / 180  # ${SERVO_US.min} to ${SERVO_US.max} us is 0 to 180 degrees`,
    `off = int(us * 25 / ${SERVO_PRESCALE + 1} + 0.5)  # one count is ${SERVO_PRESCALE + 1} / 25 MHz = ${pulseUsOf(1, SERVO_PRESCALE).toFixed(2)} us`,
    `${block}  # LEDn_ON = 0, LEDn_OFF = off`,
  ].map((l) => pad + l);
}
