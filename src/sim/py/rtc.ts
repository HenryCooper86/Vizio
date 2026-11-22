// The `rtc_time()` and `rtc_set(year, month, day, hour, minute, second)`
// helpers' native twins, shared by the three scripted Pythons: the clock on a
// DS3231 at 0x68. Their source is `rtcTimePython` / `rtcSetPython`
// (devices/ds3231Math.ts), which each binding wraps in its own I2C API.

import { DS3231_ADDRESS, DS3231_REG, clockText, setBytes } from "../devices/ds3231Math";
import type { Device, SimBoard } from "../types";
import { NONE, asInt, fn, parseArgs, str, type PyError, type PyValue } from "./eval";

export function rtcNatives(board: SimBoard, find: (address: number) => Device["i2c"] | null | undefined, missing: () => PyError): { rtc_time: PyValue; rtc_set: PyValue } {
  return {
    // "YYYY-MM-DD HH:MM:SS": registers 00h-06h, read as the helper's source does.
    rtc_time: fn("rtc_time", () => {
      const i2c = find(DS3231_ADDRESS);
      if (!i2c) throw missing();
      const text = clockText(i2c.read(7, DS3231_REG.seconds, board.now()));
      if (!text) throw missing();
      return str(text);
    }),
    // The pointer and seven bytes in one write, 24-hour mode; nothing is checked, as in the source.
    rtc_set: fn("rtc_set", (a, k) => {
      const v = parseArgs("rtc_set", a, k, ["year", "month", "day", "hour", "minute", "second"], 6).map((x, i) => asInt(x, ["year", "month", "day", "hour", "minute", "second"][i]));
      const i2c = find(DS3231_ADDRESS);
      if (!i2c) throw missing();
      i2c.write(setBytes(v[0], v[1], v[2], v[3], v[4], v[5]).map((b) => b & 0xff), board.now());
      return NONE;
    }),
  };
}
