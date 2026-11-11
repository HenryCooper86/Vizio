// The DHT22's data frame, the one copy of the maths. The sensor answers a
// read with 40 bits, five bytes (the Adafruit DHT guide and the AM2302 data
// sheet agree): humidity ×10 as a 16-bit big-endian number, temperature ×10 as
// a 16-bit big-endian number whose top bit is the sign (set means below zero),
// and the low byte of the sum of the first four. The device model builds the
// frame, the Serial Monitor shell and the scripted helpers decode it, and the
// Python and C sources carry the same arithmetic as code.

/** "read no more than once every 2 seconds" (the part's description): a read sooner gets the last values. */
export const DHT_MIN_INTERVAL_MS = 2000;

/** The five bytes for a temperature (°C) and a humidity (% RH), each rounded to a tenth. */
export function dhtFrame(celsius: number, humidity: number): number[] {
  const h = Math.max(0, Math.min(0xffff, Math.round(humidity * 10)));
  const mag = Math.min(0x7fff, Math.round(Math.abs(celsius) * 10));
  const t = (celsius < 0 && mag > 0 ? 0x8000 : 0) | mag;
  const bytes = [h >> 8, h & 0xff, t >> 8, t & 0xff];
  return [...bytes, bytes.reduce((a, b) => a + b, 0) & 0xff];
}

/** The reading in a frame, or null when it is not five bytes or its checksum is wrong. */
export function dhtDecode(frame: readonly number[]): { celsius: number; humidity: number } | null {
  if (frame.length !== 5) return null;
  if (((frame[0] + frame[1] + frame[2] + frame[3]) & 0xff) !== frame[4]) return null;
  const humidity = ((frame[0] << 8) | frame[1]) / 10;
  const raw = ((frame[2] & 0x7f) << 8) | frame[3];
  return { celsius: (frame[2] & 0x80 ? -raw : raw) / 10, humidity };
}

/**
 * Python lines that turn `data` (five bytes) into `(celsius, humidity)` and
 * raise OSError for a bad checksum; `pad` indents them.
 */
export function dhtDecodePython(pad: string): string[] {
  return [
    "if (data[0] + data[1] + data[2] + data[3]) & 0xFF != data[4]:",
    "    raise OSError('DHT22 checksum error')",
    "humidity = ((data[0] << 8) | data[1]) / 10",
    "celsius = (((data[2] & 0x7F) << 8) | data[3]) / 10",
    "if data[2] & 0x80:",
    "    celsius = -celsius",
    "return (celsius, humidity)",
  ].map((l) => pad + l);
}
