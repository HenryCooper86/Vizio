import { describe, expect, it } from "vitest";
import { strayEnglish } from "./testing";

describe("strayEnglish", () => {
  it("flags English words", () => {
    expect(strayEnglish("连接 the Connect 引脚")).toEqual(["the", "Connect"]);
  });
  it("allows part names, pin labels, units and acronyms", () => {
    expect(strayEnglish("Arduino Uno R3 的 D9 接 5V 和 GND，120 mA")).toEqual([]);
  });
  it("allows extra words", () => {
    expect(strayEnglish("连接 foo", ["foo"])).toEqual([]);
  });
});
