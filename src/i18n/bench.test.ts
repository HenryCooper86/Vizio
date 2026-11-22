import { describe, expect, it } from "vitest";
import { BENCH, type BenchLeftOut } from "./bench";
import { CONSOLE } from "./console";
import { strayEnglish } from "./testing";

// Every message, with its parameters filled, in one string.
function texts(m: Record<string, unknown>): string[] {
  const out: string[] = [];
  const left: BenchLeftOut[] = [
    { kind: "led", label: "RX", why: "crowded" },
    { kind: "button", label: "BOOTSEL", why: "place" },
    { kind: "hole", label: "49, 4.8 mm", why: "place" },
    { kind: "led", label: "PWR", why: "edge" },
  ];
  for (const [k, v] of Object.entries(m)) {
    if (typeof v === "string") out.push(v);
    else if (k === "leftOut") for (const l of left) out.push((v as (x: BenchLeftOut) => string)(l));
    else if (k === "outside") out.push((v as (...a: string[]) => string)("71.6", "58.3", "32.1"));
    else if (k === "noBody") out.push((v as (s: string) => string)("Arduino Uno R3"));
    else if (k === "artCredit") out.push((v as (w: unknown[]) => string)([{ work: "Arduino UNO R3", by: "Arduino", licence: "CC BY-SA 4.0" }]));
    else if (k === "picked") for (const est of [true, false]) out.push((v as (...a: unknown[]) => string)("Arduino Uno R3", "68.6", "53.3", "15", est));
    else if (typeof v === "function") out.push((v as (n: number) => string)(3), (v as (n: number) => string)(1));
    else if (v && typeof v === "object") out.push(...texts(v as Record<string, unknown>));
  }
  return out;
}

describe("the bench's text (R165)", () => {
  it("has every English message in Chinese, and no English left in it", () => {
    expect(Object.keys(BENCH.zh).sort()).toEqual(Object.keys(BENCH.en).sort());
    for (const t of texts(BENCH.zh as unknown as Record<string, unknown>)) expect(strayEnglish(t, ["STL", "LED", "RX", "PWR", "BOOTSEL", "Arduino", "Uno", "CAD", "UNO", "CC", "BY-SA", "Shift", "Escape"]), t).toEqual([]);
  });

  it("the console's pin states too", () => {
    const p = CONSOLE.zh.pins;
    const all = [p.title, p.high, p.low, p.pwm("25", "490"), p.input("high"), p.input("low"), p.input(null), p.analog("2.50"), ...Object.values(p.bus)];
    for (const t of all) expect(strayEnglish(t, ["PWM", "SDA", "SCL", "SPI"]), t).toEqual([]);
  });

  it("puts a space between a Latin label and the Chinese after it", () => {
    expect(BENCH.zh.leftOut({ kind: "led", label: "RX", why: "crowded" })).toBe("RX 上方没有导光柱：会和旁边的挤在一起。");
    expect(BENCH.zh.leftOut({ kind: "led", label: "PWR", why: "edge" })).toBe("PWR 上方没有导光柱：离外壳的壁太近。");
    expect(BENCH.en.leftOut({ kind: "led", label: "PWR", why: "edge" })).toBe("No light pipe over PWR: it is too close to the case's wall.");
  });
});
