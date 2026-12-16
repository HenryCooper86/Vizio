// @vitest-environment node
import { describe, expect, it } from "vitest";
import { PIXELS_SPI_PY } from "../../src/sim/devices/pixelPython";
import { Ws2812SpiDecoder } from "./ws2812Spi";

/** The bytes PIXELS_SPI_PY sends for these colours, worked out the same way (110 / 100 per bit, 120 zeros, padded to bytes). */
function encode(colours: [number, number, number][]): number[] {
  let bits = "";
  for (const [r, g, b] of colours) for (const byte of [g, r, b]) bits += byte.toString(2).padStart(8, "0");
  let stream = [...bits].map((x) => (x === "1" ? "110" : "100")).join("") + "0".repeat(120);
  stream += "0".repeat((8 - (stream.length % 8)) % 8);
  const out: number[] = [];
  for (let i = 0; i < stream.length; i += 8) out.push(parseInt(stream.slice(i, i + 8), 2));
  return out;
}

describe("the WS2812B decoder", () => {
  it("is the encoding the starter program's helper shows (2.4 MHz, 110 and 100, 120 zeros)", () => {
    const src = PIXELS_SPI_PY.join("\n");
    expect(src).toContain("'110' if bit == '1' else '100'");
    expect(src).toContain("'0' * 120");
    expect(src).toContain("max_speed_hz = 2400000");
    expect(src).toContain("for byte in (g, r, b)");
  });

  it("reads three LEDs back, green first, whole frame in one write", () => {
    const frames: [number, number, number][][] = [];
    const d = new Ws2812SpiDecoder((c) => frames.push(c));
    const want: [number, number, number][] = [[255, 0, 0], [0, 128, 7], [1, 2, 254]];
    d.feed(encode(want), 2400000);
    expect(frames).toEqual([want]);
  });

  it("reads a frame split across writes, in pieces of any size", () => {
    const frames: [number, number, number][][] = [];
    const d = new Ws2812SpiDecoder((c) => frames.push(c));
    const want: [number, number, number][] = [[10, 20, 30], [40, 50, 60], [200, 100, 0], [3, 3, 3]];
    const bytes = encode(want);
    for (let i = 0; i < bytes.length; i += 5) d.feed(bytes.slice(i, i + 5), 2400000);
    expect(frames).toEqual([want]);
  });

  it("sends two frames, each latched by its own reset", () => {
    const frames: [number, number, number][][] = [];
    const d = new Ws2812SpiDecoder((c) => frames.push(c));
    d.feed(encode([[1, 2, 3]]), 2400000);
    d.feed(encode([[4, 5, 6], [7, 8, 9]]), 2400000);
    expect(frames).toEqual([[[1, 2, 3]], [[4, 5, 6], [7, 8, 9]]]);
  });

  it("reads bit lengths by time, so another clock with the same times gives the same colours", () => {
    // At 4.8 MHz a 1 is 4 high bits and a 0 is 2 (0.83 us and 0.42 us), and 50 us is 240 low bits.
    let bits = "";
    for (const byte of [0, 255, 0]) bits += byte.toString(2).padStart(8, "0");
    let s = [...bits].map((x) => (x === "1" ? "11110000" : "11000000")).join("") + "0".repeat(240);
    s += "0".repeat((8 - (s.length % 8)) % 8);
    const bytes: number[] = [];
    for (let i = 0; i < s.length; i += 8) bytes.push(parseInt(s.slice(i, i + 8), 2));
    const frames: [number, number, number][][] = [];
    new Ws2812SpiDecoder((c) => frames.push(c)).feed(bytes, 4800000);
    expect(frames).toEqual([[[255, 0, 0]]]);
  });

  it("a pause between writes latches a frame sent without its trailing low, and drops a part-LED", () => {
    const frames: [number, number, number][][] = [];
    const d = new Ws2812SpiDecoder((c) => frames.push(c));
    const bytes = encode([[9, 8, 7], [6, 5, 4]]);
    const noTail = bytes.slice(0, bytes.length - 15); // 120 low bits are 15 bytes
    d.pause(2400000);
    d.feed(noTail, 2400000);
    expect(frames).toEqual([]);
    d.pause(2400000);
    expect(frames).toEqual([[[9, 8, 7], [6, 5, 4]]]);
    d.feed(noTail.slice(0, 5), 2400000); // under one LED's 24 bits
    d.pause(2400000);
    expect(frames.length).toBe(1);
    d.feed(noTail, 2400000);
    d.pause(2400000);
    expect(frames[1]).toEqual([[9, 8, 7], [6, 5, 4]]);
  });

  it("does nothing without a clock rate, and ignores a short low (under the reset time)", () => {
    const frames: unknown[] = [];
    const d = new Ws2812SpiDecoder((c) => frames.push(c));
    d.feed(encode([[1, 2, 3]]), 0);
    d.feed(encode([[1, 2, 3]]).slice(0, 12), 2400000); // the data and 28 low bits: no reset yet
    expect(frames).toEqual([]);
  });
});
