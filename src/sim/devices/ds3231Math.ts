// The DS3231's clock, the one copy: the BCD register layout, the calendar the
// chip keeps and the steps a host takes to read or set it (write the pointer,
// read or write seven bytes). The device model, the Serial Monitor shell and
// the scripted helpers run the functions here; the sketch and the Python
// helper source carry the same steps as code (`rtcPython`). Registers are
// from Maxim's DS3231 data sheet (19-5170, Rev 10, 3/15), "Address Map",
// Figure 1, and "Clock and Calendar":
// - 00h seconds, 01h minutes, 02h hours, 03h day of week (1-7, user defined),
//   04h date, 05h month and century (bit 7), 06h year 00-99: all BCD.
// - Hours: "Bit 6 of the hours register is defined as the 12- or 24-hour mode
//   select bit. When high, the 12-hour mode is selected. In the 12-hour mode,
//   bit 5 is the AM/PM bit with logic-high being PM. In the 24-hour mode, bit
//   5 is the 20-hour bit (20-23 hours)."
// - "The century bit (bit 7 of the month register) is toggled when the years
//   register overflows from 99 to 00. The day-of-week register increments at
//   midnight."
// - Leap years: the chip counts February as 29 days in every year that divides
//   by 4 ("Leap-year compensation valid up to 2100"), so this does too.

/** "slave address 1101000" (Figures 3 and 4): 0x68, fixed. */
export const DS3231_ADDRESS = 0x68;

export const DS3231_REG = { seconds: 0x00, control: 0x0e, status: 0x0f, aging: 0x10, tempHigh: 0x11, tempLow: 0x12 } as const;
/** The last register: "when the address pointer reaches the end of the register space (12h), it wraps around to location 00h". */
export const DS3231_LAST_REG = 0x12;
/** Power-on values, from "Control Register (0Eh)" (EOSC 0, BBSQW 0, CONV 0, RS2 and RS1 1, INTCN 1, A2IE 0, A1IE 0) and "Status Register (0Fh)" (OSF 1, EN32kHz 1). */
export const DS3231_POR = { control: 0x1c, status: 0x88 } as const;
/** The status register's bits: OSF stays 1 until written 0; "EN32kHz" is writable; BSY and the alarm flags are not set here. */
export const DS3231_STATUS = { osf: 0x80, en32k: 0x08 } as const;
/** "0.25 degrees C per count" in the 10-bit temperature word ("00011001 01b = +25.25 C"). */
export const DS3231_DEGREES_PER_COUNT = 0.25;
/** The simulation's own knob span (the data sheet's industrial range is -40 to +85 C), not a figure about the part. */
export const DS3231_SIM_TEMP = { min: -40, max: 85, step: 0.25, start: 22 } as const;

/**
 * The time registers as the chip holds them. The data sheet says "the
 * registers' state is not defined when power is first applied"; this
 * simulation's own choice is 2000-01-01 00:00:00 (a Saturday: 7, with 1
 * Sunday), counting from the simulation's clock.
 */
export interface RawClock {
  second: number;
  minute: number;
  /** 0-23 whatever the mode: the mode only changes how register 02h shows it. */
  hour: number;
  mode12: boolean;
  /** 1-7, as written; it only steps forward at midnight. */
  weekday: number;
  date: number;
  month: number;
  /** The year register, 00-99. */
  year: number;
  /** The century bit. */
  century: 0 | 1;
}

export const POWER_ON_CLOCK: Readonly<RawClock> = {
  second: 0, minute: 0, hour: 0, mode12: false, weekday: 7, date: 1, month: 1, year: 0, century: 0,
};

export const bcdOf = (n: number): number => ((Math.floor(n / 10) % 10) << 4) | (n % 10);
export const binOf = (b: number): number => (b >> 4) * 10 + (b & 0x0f);

const isLeap = (year: number) => year % 4 === 0; // the chip's rule, see above
export const daysInMonth = (fullYear: number, month: number): number =>
  month === 2 ? (isLeap(fullYear) ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31;

const fullYear = (c: RawClock) => 2000 + c.year + 100 * c.century;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** The clock `seconds` later. A field that holds something illogical ("illogical time and date entries result in undefined operation") is clamped first. */
export function advanceClock(c: RawClock, seconds: number): RawClock {
  const out = { ...c };
  if (!(seconds >= 1)) return out;
  seconds = Math.floor(seconds);
  out.month = clamp(out.month, 1, 12);
  out.date = clamp(out.date, 1, daysInMonth(fullYear(out), out.month));
  const day = (clamp(out.hour, 0, 23) * 60 + clamp(out.minute, 0, 59)) * 60 + clamp(out.second, 0, 59) + seconds;
  let days = Math.floor(day / 86400);
  const rest = day % 86400;
  out.hour = Math.floor(rest / 3600);
  out.minute = Math.floor((rest % 3600) / 60);
  out.second = rest % 60;
  // A whole 200-year cycle (the century bit toggles) is 73048 days: skip them.
  days %= 73048;
  while (days-- > 0) {
    out.weekday = (clamp(out.weekday, 1, 7) % 7) + 1;
    if (++out.date > daysInMonth(fullYear(out), out.month)) {
      out.date = 1;
      if (++out.month > 12) {
        out.month = 1;
        if (++out.year > 99) {
          out.year = 0;
          out.century = out.century === 0 ? 1 : 0;
        }
      }
    }
  }
  return out;
}

/** The seven bytes of registers 00h-06h. */
export function clockBytes(c: RawClock): number[] {
  const h12 = c.hour % 12 === 0 ? 12 : c.hour % 12;
  const hours = c.mode12 ? 0x40 | (c.hour >= 12 ? 0x20 : 0) | bcdOf(h12) : bcdOf(c.hour);
  return [bcdOf(c.second), bcdOf(c.minute), hours, c.weekday & 7, bcdOf(c.date), (c.century << 7) | bcdOf(c.month), bcdOf(c.year)];
}

/** Register `reg` (00h-06h) written with `value` into the clock: only that field changes. */
export function writeClockRegister(c: RawClock, reg: number, value: number): RawClock {
  const out = { ...c };
  value &= 0xff;
  switch (reg) {
    case 0x00: out.second = binOf(value & 0x7f); break;
    case 0x01: out.minute = binOf(value & 0x7f); break;
    case 0x02:
      out.mode12 = (value & 0x40) !== 0;
      out.hour = out.mode12 ? (binOf(value & 0x1f) % 12) + (value & 0x20 ? 12 : 0) : binOf(value & 0x3f);
      break;
    case 0x03: out.weekday = value & 7; break;
    case 0x04: out.date = binOf(value & 0x3f); break;
    case 0x05: out.month = binOf(value & 0x1f); out.century = value & 0x80 ? 1 : 0; break;
    case 0x06: out.year = binOf(value); break;
  }
  return out;
}

/** "2026-11-23 14:05:09" from the seven bytes a host read (in either hour mode), or null when there are not seven. */
export function clockText(bytes: number[]): string | null {
  if (bytes.length !== 7) return null;
  const c = bytes.reduce((acc, b, reg) => writeClockRegister(acc, reg, b), { ...POWER_ON_CLOCK });
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(fullYear(c), 4)}-${pad(c.month)}-${pad(c.date)} ${pad(c.hour)}:${pad(c.minute)}:${pad(c.second)}`;
}

/** The day of the week, 1 for Sunday as the data sheet's example has it (Sakamoto's method). */
export function weekdayOf(year: number, month: number, date: number): number {
  const t = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4];
  const y = year - (month < 3 ? 1 : 0);
  return ((y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) + t[month - 1] + date) % 7) + 1;
}

/** The bytes to write from register 00h (the pointer first) for these six numbers, 24-hour mode, as `rtc_set`'s source builds them; nothing is checked. */
export function setBytes(year: number, month: number, date: number, hour: number, minute: number, second: number): number[] {
  return [DS3231_REG.seconds, bcdOf(second), bcdOf(minute), bcdOf(hour), weekdayOf(year, month, date), bcdOf(date), bcdOf(month), bcdOf(year - 2000)];
}

/** "YYYY-MM-DD HH:MM:SS" (2000 to 2099) as the bytes to write from register 00h, 24-hour mode; null when it is not a real date and time. */
export function setBytesFor(text: string): number[] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number);
  if (y < 2000 || y > 2099 || mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo) || h > 23 || mi > 59 || s > 59) return null;
  return setBytes(y, mo, d, h, mi, s);
}

/** The I²C a host talks through. */
export type RtcBus = { write(bytes: number[]): void; read(count: number, register: number | undefined): number[] };

/** One reading as the helpers and the sketch take it: set the pointer to 00h, read seven bytes. Null when the chip did not answer. */
export function readClock(bus: RtcBus): string | null {
  bus.write([DS3231_REG.seconds]);
  return clockText(bus.read(7, undefined));
}

/** Set the clock: the pointer and seven bytes in one write. False when the text is not a date and time. */
export function setClock(bus: RtcBus, text: string): boolean {
  const bytes = setBytesFor(text);
  if (!bytes) return false;
  bus.write(bytes);
  return true;
}

/**
 * The Python lines of the two helpers' bodies, the source twin of the two
 * functions above: `api` "machine" talks with MicroPython's
 * `i2c.readfrom_mem` / `writeto_mem` (an `i2c` in scope), "smbus" with smbus2
 * on `bus` (inside the caller's `with SMBus(...) as bus:`). `pad` indents them.
 * `rtc_time` returns "YYYY-MM-DD HH:MM:SS"; `rtc_set` takes the six numbers.
 */
export function rtcTimePython(api: "machine" | "smbus", pad: string): string[] {
  const a = "0x" + DS3231_ADDRESS.toString(16);
  const lines = [
    api === "machine" ? `d = i2c.readfrom_mem(${a}, 0x00, 7)  # registers 00h-06h, all BCD` : `d = bus.read_i2c_block_data(${a}, 0x00, 7)  # registers 00h-06h, all BCD`,
    "from_bcd = lambda v: (v >> 4) * 10 + (v & 0x0F)",
    "if d[2] & 0x40:  # 12-hour mode: bit 5 is PM",
    "    hour = from_bcd(d[2] & 0x1F) % 12 + (12 if d[2] & 0x20 else 0)",
    "else:  # 24-hour mode: bit 5 is the 20-hour bit",
    "    hour = from_bcd(d[2] & 0x3F)",
    "year = 2000 + from_bcd(d[6]) + (100 if d[5] & 0x80 else 0)  # bit 7 of the month register is the century",
    `return "%04d-%02d-%02d %02d:%02d:%02d" % (year, from_bcd(d[5] & 0x1F), from_bcd(d[4] & 0x3F), hour, from_bcd(d[1] & 0x7F), from_bcd(d[0] & 0x7F))`,
  ];
  return lines.map((l) => pad + l);
}

export function rtcSetPython(api: "machine" | "smbus", pad: string): string[] {
  const a = "0x" + DS3231_ADDRESS.toString(16);
  const lines = [
    "to_bcd = lambda n: ((n // 10) << 4) | (n % 10)",
    "t = (0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4)",
    "y = year - (1 if month < 3 else 0)",
    "weekday = (y + y // 4 - y // 100 + y // 400 + t[month - 1] + day) % 7 + 1  # 1 is Sunday",
    "regs = [to_bcd(second), to_bcd(minute), to_bcd(hour), weekday, to_bcd(day), to_bcd(month), to_bcd(year - 2000)]  # 24-hour mode",
    api === "machine" ? `i2c.writeto_mem(${a}, 0x00, bytes(regs))  # the pointer, then registers 00h-06h` : `bus.write_i2c_block_data(${a}, 0x00, regs)  # the pointer, then registers 00h-06h`,
  ];
  return lines.map((l) => pad + l);
}
