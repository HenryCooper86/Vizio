// A WS2812B strip from a Linux board: the one copy of the Python that clocks
// its bit stream out of the SPI MOSI pin, which the scripted shells show as
// `pixels(colours)` and the starter program sends its colours with. A Linux
// board cannot bit-bang at 800 kHz, and Hobot.GPIO has no NeoPixel driver.
// Each data bit is three SPI bits at 2.4 MHz (1 = 110, 0 = 100); 50 us of low
// latches the colours.

/** The body of a function taking `colours`, a list of (r, g, b); `SPI_BUS` and `spidev` are the caller's. */
export const PIXELS_SPI_PY: readonly string[] = [
  "bits = ''",
  "for r, g, b in colours:",
  "    for byte in (g, r, b):  # the strip takes green, red, blue",
  "        if not 0 <= byte <= 255:",
  "            raise ValueError('bytes value out of range')",
  "        bits += format(byte, '08b')",
  "stream = ''.join('110' if bit == '1' else '100' for bit in bits) + '0' * 120",
  "stream += '0' * (-len(stream) % 8)",
  "spi = spidev.SpiDev()",
  "spi.open(SPI_BUS, 0)",
  "spi.max_speed_hz = 2400000",
  "spi.xfer2([int(stream[i:i + 8], 2) for i in range(0, len(stream), 8)])",
  "spi.close()",
];
