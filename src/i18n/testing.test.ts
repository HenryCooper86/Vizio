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
  it("does not let words inside part names excuse plain English", () => {
    expect(strayEnglish("the motor is wired")).toEqual(["the", "motor", "wired"]);
    expect(strayEnglish("Connect the battery")).toEqual(["Connect", "the", "battery"]);
    expect(strayEnglish("and")).toEqual(["and"]);
  });
  it("protects whole part names and labels", () => {
    expect(strayEnglish("TT gear motor 的 M+ 引脚")).toEqual([]);
    expect(strayEnglish("Arduino Uno R3 · D9")).toEqual([]);
    expect(strayEnglish("6×AA battery pack 的电压")).toEqual([]);
  });
});
