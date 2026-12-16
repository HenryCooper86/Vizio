// A WS2812B strip clocked from an SPI MOSI pin (R209): the Linux boards' `pixels()` helper (src/sim/devices/pixelPython.ts)
// sends each strip bit as three SPI bits at 2.4 MHz (110 or 100), then a long low. The strip has only a DIN pin, so no
// SCK reaches it; the bridge feeds the bytes of an `spi.transfer` that carries its `hz` to this decoder, which reads the
// line as the strip does: by how long the line stays high.
//
// Timing from Worldsemi's WS2812B data sheet, https://cdn-shop.adafruit.com/datasheets/WS2812B.pdf ("Data transfer time"):
// T0H 0.4 us, T1H 0.8 us (each +-150 ns), RES, "low voltage time", above 50 us. A high nearer T1H than T0H is a 1; a low of 50 us
// or more ends the frame. 24 bits to an LED, green, red, blue, each MSB first ("Composition of 24bit data").

export const T0H_S = 0.4e-6;
export const T1H_S = 0.8e-6;
export const RESET_S = 50e-6;
/** Bits in one LED's data. */
const LED_BITS = 24;

export class Ws2812SpiDecoder {
  private bits: number[] = [];
  private high = 0;
  private low = 0;

  constructor(private readonly onFrame: (colours: [number, number, number][]) => void) {}

  /** Bytes sent MSB first at `hz` bits a second (mode 0, as the bridge's SPI port); ignored without a usable `hz`. */
  feed(bytes: ArrayLike<number>, hz: number): void {
    if (!(hz > 0) || !Number.isFinite(hz)) return;
    const resetBits = Math.ceil(RESET_S * hz - 1e-9);
    const mid = (T0H_S + T1H_S) / 2;
    for (let i = 0; i < bytes.length; i++) {
      for (let k = 7; k >= 0; k--) {
        if ((bytes[i] >> k) & 1) {
          this.high++;
          this.low = 0;
          continue;
        }
        if (this.high > 0) {
          this.bits.push(this.high / hz > mid ? 1 : 0);
          this.high = 0;
        }
        this.low++;
        if (this.low === resetBits) this.latch();
      }
    }
  }

  /**
   * The line rested low between two writes: a program on a Linux board takes far longer than the 50 us reset between
   * one `spi.transfer` and the next, so a frame sent without its own trailing low still shows, as on a real strip.
   * (A strip of at most 60 LEDs is 540 bytes at 2.4 MHz, so one frame never spans the bridge's 8192-byte pieces.)
   */
  pause(hz: number): void {
    // A write that ended high: the line falls when it ends, so that bit is read by the high time it had.
    if (this.high > 0 && hz > 0) this.bits.push(this.high / hz > (T0H_S + T1H_S) / 2 ? 1 : 0);
    this.high = 0;
    this.low = 0;
    if (this.bits.length >= LED_BITS) this.latch();
    else this.bits = [];
  }

  private latch(): void {
    const colours: [number, number, number][] = [];
    for (let at = 0; at + LED_BITS <= this.bits.length; at += LED_BITS) {
      const byte = (from: number) => this.bits.slice(at + from, at + from + 8).reduce((v, b) => (v << 1) | b, 0);
      const g = byte(0);
      const r = byte(8);
      const b = byte(16);
      colours.push([r, g, b]);
    }
    this.bits = [];
    if (colours.length) this.onFrame(colours);
  }
}
