// WS2812B strips in the scripted Python REPLs. The strip's one-wire bit
// stream cannot be a pin level, so the REPLs hand the colours the code set
// to the device's `setPixels` (the same path the Serial Monitor takes).
//
//   Pico 2     the real `neopixel` module: NeoPixel(pin, n) [i] = (r, g, b) .fill() .write()
//   Pi 5, RDK  `pixels(colours)`: a list of (r, g, b), as the real helper in the shown code sends it over SPI

import type { Device, SimBoard } from "../types";
import { NONE, PyError, asInt, cls, fn, instance, int, list, module, parseArgs, type PyValue } from "./eval";

/** The strip a board pin reaches (a live device with `setPixels`), or null. */
export function stripOn(board: SimBoard, boardPin: string | null): Device | null {
  if (!boardPin) return null;
  return board.devices.find((d) => d.device?.setPixels && d.pins.some((p) => p.boardPin.boardPin === boardPin))?.device ?? null;
}

/**
 * A tuple or list of `size` whole numbers (a colour: red, green, blue, and white on an RGBW strip). With
 * `wrap` each is stored the way a MicroPython bytearray stores it, modulo 256 (the real neopixel module
 * does not check); without it a value outside 0..255 is an error, as the shown `pixels()` code raises.
 */
export function colourOf(v: PyValue | undefined, size = 3, wrap = false): number[] {
  if (!v || v.k !== "list") throw new PyError("TypeError", "a colour is a tuple of numbers, such as (255, 0, 0)");
  if (v.v.length !== size) throw new PyError("ValueError", `a colour needs ${size} values`);
  const c = v.v.map((x) => asInt(x, "colour"));
  if (wrap) return c.map((x) => ((x % 256) + 256) % 256);
  if (c.some((x) => x < 0 || x > 255)) throw new PyError("ValueError", "bytes value out of range");
  return c;
}

export const colourValue = (c: readonly number[]): PyValue => list(c.map(int), true);

/** The colours of the strip as the device shows them now. */
export function currentColours(dev: Device): [number, number, number][] {
  const v = dev.visual(0);
  return v.kind === "pixels" ? v.colours : [];
}

/** The real MicroPython `neopixel` module over the strip a pin reaches. */
export function neopixelModule(board: SimBoard, boardPinOf: (v: PyValue | undefined) => string | null, markOutput: (v: PyValue | undefined) => void): PyValue {
  const NeoPixel = cls("NeoPixel", (args, kw) => {
    const [pin, nv, bppv] = parseArgs("NeoPixel", args, kw, ["pin", "n", "bpp", "timing"], 2);
    const bp = boardPinOf(pin);
    markOutput(pin);
    const n = asInt(nv, "n");
    if (n < 0) throw new PyError("ValueError", "negative length");
    if (n > 4096) throw new PyError("MemoryError", "");
    const bpp = bppv ? asInt(bppv, "bpp") : 3;
    if (bpp !== 3 && bpp !== 4) throw new PyError("ValueError", "bpp must be 3 or 4");
    const buf: number[][] = Array.from({ length: n }, () => new Array<number>(bpp).fill(0));
    const at = (i: number): number => {
      const k = i < 0 ? i + n : i;
      if (k < 0 || k >= n) throw new PyError("IndexError", "index out of range");
      return k;
    };
    return instance(
      "NeoPixel",
      {
        fill: (a, k) => {
          const [c] = parseArgs("fill", a, k, ["pixel"], 1);
          const v = colourOf(c, bpp, true);
          for (let i = 0; i < n; i++) buf[i] = [...v];
          return NONE;
        },
        // The module's buffer goes to the strip only now, as on a real board.
        write: () => {
          stripOn(board, bp)?.setPixels?.(buf);
          return NONE;
        },
      },
      { n: { get: () => int(n) }, bpp: { get: () => int(bpp) } },
      undefined,
      {
        length: () => n,
        getItem: (i) => colourValue(buf[at(i)]),
        setItem: (i, v) => void (buf[at(i)] = colourOf(v, bpp, true)),
      },
    );
  });
  return module("neopixel", { NeoPixel });
}

export const WS2812B = "ws2812b-strip";

/**
 * `pixels(colours)` for the Linux boards (Pi 5, RDK): a list of (r, g, b), LED 0
 * first. The real helper in the shown code clocks the strip's bit stream out
 * of the SPI MOSI pin (a Linux board has no other way that works on both
 * boards: the Pi 5 cannot bit-bang at 800 kHz, and Hobot.GPIO has no
 * NeoPixel driver). So it exists only for a strip whose DIN is on that pin; a
 * strip anywhere else raises the error that says so. LEDs the list does not
 * reach keep their colour, as they do on a real strip (the stream stops).
 *
 * `mosi` is the MOSI pin's `SetupPin.number`; `where` names it for the error
 * and the code comment; `busLine` is the helper's `SPI_BUS = ...` line.
 */
export function addPixelsHelper(
  board: SimBoard,
  natives: Record<string, PyValue>,
  src: string[],
  opts: { mosi: string; where: string; busLine: string },
): void {
  const strip = board.devices.find((d) => d.part.type === WS2812B && d.pins.some((p) => p.devicePin === "din"));
  const din = strip?.pins.find((p) => p.devicePin === "din")?.boardPin;
  if (!strip || !din) return;
  natives.pixels = fn("pixels", (a, k) => {
    const [cv] = parseArgs("pixels", a, k, ["colours"], 1);
    if (!cv || cv.k !== "list") throw new PyError("TypeError", "pixels() takes a list of (red, green, blue) tuples");
    const given = cv.v.map((c) => colourOf(c));
    if (din.number !== opts.mosi) throw new PyError("RuntimeError", `the strip's DIN is on pin ${din.number}, not ${opts.where}: only the SPI MOSI pin can drive a WS2812B strip from this board`);
    const dev = strip.device;
    if (!dev?.setPixels) throw new PyError("OSError", "[Errno 2] No such file or directory: '/dev/spidev0.0'");
    const now = currentColours(dev);
    dev.setPixels(now.map((c, i) => given[i] ?? c));
    return NONE;
  });
  src.push(
    opts.busLine,
    "",
    "def pixels(colours):",
    `    # WS2812B strip on ${opts.where}: each data bit goes out as three SPI bits at 2.4 MHz (1 = 110, 0 = 100); 50 us of low latches the colours`,
    "    import spidev",
    "    bits = ''",
    "    for r, g, b in colours:",
    "        for byte in (g, r, b):  # the strip takes green, red, blue",
    "            if not 0 <= byte <= 255:",
    "                raise ValueError('bytes value out of range')",
    "            bits += format(byte, '08b')",
    "    stream = ''.join('110' if bit == '1' else '100' for bit in bits) + '0' * 120",
    "    stream += '0' * (-len(stream) % 8)",
    "    spi = spidev.SpiDev()",
    "    spi.open(SPI_BUS, 0)",
    "    spi.max_speed_hz = 2400000",
    "    spi.xfer2([int(stream[i:i + 8], 2) for i in range(0, len(stream), 8)])",
    "    spi.close()",
    "",
  );
}
