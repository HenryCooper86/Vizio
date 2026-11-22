import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import { noiseFor } from "../noise";
import type { DeviceContext } from "../types";
import { clockLabel, ds3231 } from "./ds3231";
import { POWER_ON_CLOCK, advanceClock, clockBytes, clockText, daysInMonth, readClock, rtcSetPython, rtcTimePython, setBytesFor, setClock, weekdayOf } from "./ds3231Math";

const ctx = (): DeviceContext => ({
  partId: "r",
  part: { id: "r", type: "ds3231", name: "", x: 0, y: 0, settings: {} },
  def: getPart("ds3231")!,
  random: noiseFor("d", "r"),
  fixedLevel: () => null,
  neighbour: () => null,
});

const SEC = 1000;
const DAY = 86400 * SEC;
/** A device set to `text` at t = 0, with the helpers' own bus. */
function started(text?: string) {
  const m = ds3231(ctx());
  if (text) expect(setClock({ write: (b) => m.i2c!.write(b, 0), read: () => [] }, text)).toBe(true);
  const at = (t: number) => ({ write: (b: number[]) => m.i2c!.write(b, t), read: (n: number, r: number | undefined) => m.i2c!.read(n, r, t) });
  return { m, at, now: (t: number) => readClock(at(t)) };
}

describe("DS3231 device", () => {
  it("answers at 0x68", () => {
    expect(ds3231(ctx()).i2c!.address).toBe(0x68);
  });

  it("powers on reading 2000-01-01 00:00:00 with the control and status registers at their power-on values", () => {
    const { m, now } = started();
    expect(now(0)).toBe("2000-01-01 00:00:00");
    expect(m.i2c!.read(2, 0x0e, 0)).toEqual([0x1c, 0x88]); // control 0x1C, status 0x88: OSF and EN32kHz
    expect(m.i2c!.read(1, 0x10, 0)).toEqual([0]); // aging offset
    expect(m.i2c!.read(7, 0, 0)[3]).toBe(7); // a Saturday, 1 being Sunday
  });

  it("counts the simulation's own milliseconds, one second a second", () => {
    const { now } = started("2026-11-23 14:05:09");
    expect(now(0)).toBe("2026-11-23 14:05:09");
    expect(now(999)).toBe("2026-11-23 14:05:09");
    expect(now(1000)).toBe("2026-11-23 14:05:10");
    expect(now(51 * SEC)).toBe("2026-11-23 14:06:00");
    expect(now(DAY)).toBe("2026-11-24 14:05:09");
  });

  it("reads BCD, with the weekday stepping at midnight", () => {
    const { m } = started("2026-11-23 14:05:09"); // a Monday: 2
    expect(m.i2c!.read(7, 0, 0)).toEqual([0x09, 0x05, 0x14, 2, 0x23, 0x11, 0x26]);
    expect(m.i2c!.read(7, 0, 10 * 3600 * SEC)[3]).toBe(3);
    expect(weekdayOf(2000, 1, 1)).toBe(7);
    expect(weekdayOf(2024, 2, 29)).toBe(5); // a Thursday
  });

  it("rolls over month ends, leap years and the year", () => {
    expect(started("2026-01-31 23:59:59").now(SEC)).toBe("2026-02-01 00:00:00");
    expect(started("2026-02-28 23:59:59").now(SEC)).toBe("2026-03-01 00:00:00");
    expect(started("2024-02-28 23:59:59").now(SEC)).toBe("2024-02-29 00:00:00");
    expect(started("2024-02-29 23:59:59").now(SEC)).toBe("2024-03-01 00:00:00");
    expect(started("2026-04-30 23:59:59").now(SEC)).toBe("2026-05-01 00:00:00");
    expect(started("2026-12-31 23:59:59").now(SEC)).toBe("2027-01-01 00:00:00");
    expect(started("2000-02-28 12:00:00").now(DAY)).toBe("2000-02-29 12:00:00");
    expect(started("2000-01-01 00:00:00").now(366 * DAY)).toBe("2001-01-01 00:00:00");
    expect([daysInMonth(2024, 2), daysInMonth(2026, 2), daysInMonth(2026, 9), daysInMonth(2026, 12)]).toEqual([29, 28, 30, 31]);
  });

  it("toggles the century bit when the year goes from 99 to 00", () => {
    const { m, now } = started("2099-12-31 23:59:59");
    expect(m.i2c!.read(7, 0, 0)[5]).toBe(0x12);
    expect(m.i2c!.read(7, 0, SEC)[5]).toBe(0x81); // January, century bit set
    expect(m.i2c!.read(7, 0, SEC)[6]).toBe(0x00);
    expect(now(SEC)).toBe("2100-01-01 00:00:00");
  });

  it("keeps the 12-hour mode a host writes: bit 6, with bit 5 the PM bit", () => {
    const { m } = started("2026-11-23 14:05:09");
    m.i2c!.write([0x02, 0x40 | 0x20 | 0x02], 0); // 12-hour mode, PM, 2 o'clock
    expect(m.i2c!.read(1, 0x02, 0)).toEqual([0x62]);
    expect(clockText(m.i2c!.read(7, 0, 0))).toBe("2026-11-23 14:05:09");
    m.i2c!.write([0x02, 0x40 | 0x12], 0); // 12 AM: midnight
    expect(clockText(m.i2c!.read(7, 0, 0))).toBe("2026-11-23 00:05:09");
    m.i2c!.write([0x02, 0x40 | 0x20 | 0x12], 0); // 12 PM: noon
    expect(clockText(m.i2c!.read(7, 0, 0))).toBe("2026-11-23 12:05:09");
    m.i2c!.write([0x02, 0x23], 0); // 24-hour mode: bit 5 is the 20-hour bit
    expect(clockText(m.i2c!.read(7, 0, 0))).toBe("2026-11-23 23:05:09");
    expect(m.i2c!.read(1, 0x02, 0)).toEqual([0x23]);
  });

  it("writing one register changes only that field; writing the seconds register restarts the second", () => {
    const { m, now } = started("2026-11-23 14:05:09");
    m.i2c!.write([0x01, 0x30], 600);
    expect(now(600)).toBe("2026-11-23 14:30:09");
    // 600 ms of the second had run; the seconds write restarts it.
    m.i2c!.write([0x00, 0x20], 900);
    expect(now(1899)).toBe("2026-11-23 14:30:20");
    expect(now(1900)).toBe("2026-11-23 14:30:21");
  });

  it("the address pointer is set by a write, goes up with every byte and wraps from 12h to 00h", () => {
    const { m } = started("2026-11-23 14:05:09");
    m.i2c!.write([0x11], 0);
    expect(m.i2c!.read(3, undefined, 0)).toEqual([m.i2c!.read(1, 0x11, 0)[0], m.i2c!.read(1, 0x12, 0)[0], 0x09]);
    m.i2c!.write([0x12], 0);
    const wrapped = m.i2c!.read(2, undefined, 0);
    expect(wrapped[1]).toBe(0x09);
    // A write past the end wraps too: bytes written from 12h go to 12h (read only) and then 00h.
    m.i2c!.write([0x12, 0xff, 0x45], 0);
    expect(m.i2c!.read(1, 0, 0)).toEqual([0x45]);
  });

  it("a read copies the time at its start: a burst across a second reads one moment", () => {
    const { m } = started("2026-11-23 14:05:59");
    expect(clockText(m.i2c!.read(7, 0, 999))).toBe("2026-11-23 14:05:59");
    expect(clockText(m.i2c!.read(7, 0, 1000))).toBe("2026-11-23 14:06:00");
  });

  it("OSF stays set until code writes 0; EN32kHz is a plain bit; the alarm flags cannot be written to 1", () => {
    const { m } = started();
    m.i2c!.write([0x0f, 0xff], 0);
    expect(m.i2c!.read(1, 0x0f, 0)).toEqual([0x88]); // 1s leave OSF as it was; alarm flags stay 0
    m.i2c!.write([0x0f, 0x08], 0); // OSF cleared, EN32kHz kept
    expect(m.i2c!.read(1, 0x0f, 0)).toEqual([0x08]);
    m.i2c!.write([0x0f, 0x00], 0);
    expect(m.i2c!.read(1, 0x0f, 0)).toEqual([0x00]);
    m.i2c!.write([0x0f, 0x80], 0); // OSF cannot be written back to 1
    expect(m.i2c!.read(1, 0x0f, 0)).toEqual([0x00]);
  });

  it("keeps the alarm, control and aging registers as written; CONV reads 0 once the conversion is done", () => {
    const { m } = started();
    m.i2c!.write([0x07, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77], 0);
    expect(m.i2c!.read(7, 0x07, 0)).toEqual([0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77]);
    m.i2c!.write([0x0e, 0x3c, 0x08, 0x85], 0); // CONV set; the status write is 0x08; the aging offset 0x85 is at 10h
    expect(m.i2c!.read(1, 0x0e, 0)).toEqual([0x1c]);
    m.i2c!.write([0x10, 0x85], 0);
    expect(m.i2c!.read(1, 0x10, 0)).toEqual([0x85]);
  });

  it("reports the temperature knob as a 10-bit two's complement count of 0.25 C", () => {
    const { m } = started();
    const temp = (c: number) => {
      m.setScene("temperature", c);
      const [hi, lo] = m.i2c!.read(2, 0x11, 0);
      return { hi, lo };
    };
    expect(temp(25.25)).toEqual({ hi: 0b00011001, lo: 0b01000000 }); // the data sheet's "00011001 01b = +25.25 C"
    expect(temp(22)).toEqual({ hi: 22, lo: 0 });
    expect(temp(-10.5)).toEqual({ hi: 0xf5, lo: 0x80 }); // -42 counts
    expect(temp(0)).toEqual({ hi: 0, lo: 0 });
    expect(temp(200).hi).toBe(85); // clamped to the knob's span
    expect(m.scene[0]).toMatchObject({ id: "temperature", unit: "degC", value: 85 });
    m.i2c!.write([0x11, 0x77], 0); // read only
    expect(m.i2c!.read(1, 0x11, 0)).toEqual([85]);
  });

  it("the visual shows the date and time it holds", () => {
    const { m } = started("2026-11-23 14:05:09");
    expect(m.visual(2 * SEC)).toEqual({ kind: "clock", text: "2026-11-23 14:05:11" });
    expect(clockLabel(POWER_ON_CLOCK as never)).toBe("2000-01-01 00:00:00");
  });

  it("an address past 12h reads 0xFF, and the first byte of a write past it moves no register", () => {
    const { m } = started("2026-11-23 14:05:09");
    expect(m.i2c!.read(1, 0x40, 0)).toEqual([0xff]);
    m.i2c!.write([0x40, 0x01], 0);
    expect(clockText(m.i2c!.read(7, 0, 0))).toBe("2026-11-23 14:05:09");
  });
});

describe("DS3231 clock maths", () => {
  it("validates what setclock takes", () => {
    expect(setBytesFor("2026-11-23 14:05:09")).toEqual([0, 0x09, 0x05, 0x14, 2, 0x23, 0x11, 0x26]);
    for (const bad of ["2026-02-30 00:00:00", "2026-13-01 00:00:00", "1999-12-31 23:59:59", "2100-01-01 00:00:00", "2026-11-23 24:00:00", "2026-11-23 14:60:00", "2026-11-23 14:05:60", "2026-11-23", "x"])
      expect(setBytesFor(bad), bad).toBeNull();
    expect(setBytesFor("2024-02-29 00:00:00")).not.toBeNull();
    expect(setBytesFor("2023-02-29 00:00:00")).toBeNull();
  });

  it("advances an illogical date by clamping it first", () => {
    const c = advanceClock({ ...POWER_ON_CLOCK, month: 2, date: 31, year: 26 }, 1);
    expect([c.month, c.date, c.second]).toEqual([2, 28, 1]);
    expect(clockBytes(POWER_ON_CLOCK as never)[6]).toBe(0);
  });

  it("the helpers' Python source carries the same steps", () => {
    const get = rtcTimePython("machine", "").join("\n");
    expect(get).toContain("i2c.readfrom_mem(0x68, 0x00, 7)");
    expect(get).toContain("& 0x40");
    expect(get).toContain("& 0x80");
    const set = rtcSetPython("smbus", "").join("\n");
    expect(set).toContain("bus.write_i2c_block_data(0x68, 0x00, regs)");
    expect(rtcSetPython("machine", "").join("\n")).toContain("i2c.writeto_mem(0x68, 0x00, bytes(regs))");
  });
});
