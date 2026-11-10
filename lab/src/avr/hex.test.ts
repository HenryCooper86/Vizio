// @vitest-environment node
import { describe, expect, it } from "vitest";
import { HexError, parseHex, toHex } from "./hex";

describe("Intel HEX", () => {
  it("reads data records at their addresses; unwritten flash is erased (0xFF)", () => {
    // Two records as avr-objcopy writes them, the second at 0x0010.
    const text = [":020000000C945E", ":02001000FECF21", ":00000001FF", ""].join(
      "\r\n",
    );
    const { flash, size } = parseHex(text);
    expect([...flash.subarray(0, 2)]).toEqual([0x0c, 0x94]);
    expect([...flash.subarray(0x10, 0x12)]).toEqual([0xfe, 0xcf]);
    expect(flash[2]).toBe(0xff);
    expect(size).toBe(0x12);
  });

  it("follows extended linear and segment addresses", () => {
    const text = [":020000021000EC", ":0100000042BD", ":00000001FF"].join("\n"); // segment 0x1000 → 0x10000
    expect(() => parseHex(text)).toThrow(/doesn't fit/);
    const big = parseHex(text, 0x20000);
    expect(big.flash[0x10000]).toBe(0x42);
    expect(
      parseHex([":020000040000FA", ":0100000042BD", ":00000001FF"].join("\n"))
        .flash[0],
    ).toBe(0x42);
    expect(() =>
      parseHex([":020000040001F9", ":0100000042BD", ":00000001FF"].join("\n")),
    ).toThrow(/doesn't fit/);
  });

  it("refuses a bad checksum, a missing end record, a stray line and an unknown record type", () => {
    expect(() => parseHex(":020000000C945F\n:00000001FF\n")).toThrow(HexError);
    expect(() => parseHex(":020000000C945F\n:00000001FF\n")).toThrow(
      /line 1: checksum error/,
    );
    expect(() => parseHex(":020000000C945E\n")).toThrow(/end-of-file/);
    expect(() => parseHex("hello\n:00000001FF\n")).toThrow(/line 1/);
    expect(() => parseHex(":00000007F9\n:00000001FF\n")).toThrow(
      /unknown record type 7/,
    );
    expect(() => parseHex(":0300000001F0\n:00000001FF\n")).toThrow(/length/);
  });

  it("round-trips the tests' writer", () => {
    const bytes = Uint8Array.from({ length: 40 }, (_, i) => (i * 7) & 0xff);
    const { flash, size } = parseHex(toHex(bytes));
    expect(size).toBe(40);
    expect([...flash.subarray(0, 40)]).toEqual([...bytes]);
  });
});
