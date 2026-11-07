// Wire names in Chinese: no space between Chinese characters, one next to Latin.

import { describe, expect, it } from "vitest";
import { UI } from "./ui";

const { card, diagram } = UI.zh;

describe("Chinese wire names", () => {
  it("fromToName: no gap beside a Chinese-starting label, a gap beside a Latin one", () => {
    expect(card.fromToName("信号", "D9")).toBe("从信号到 D9");
    expect(card.fromToName("D9", "信号")).toBe("从 D9 到信号");
    expect(card.fromToName("舵机 1 G", "GND")).toBe("从舵机 1 G 到 GND");
    expect(card.fromToName("GP0（1 脚）", "D9")).toBe("从 GP0（1 脚）到 D9");
  });

  it("wireAdded follows the same spacing", () => {
    expect(diagram.wireAdded("信号", "D9")).toBe("已添加导线：从信号到 D9。");
    expect(diagram.wireAdded("D9", "信号")).toBe("已添加导线：从 D9 到信号。");
    expect(diagram.wireAdded("GP0（1 脚）", "D9")).toBe("已添加导线：从 GP0（1 脚）到 D9。");
  });

  it("English is unchanged", () => {
    expect(UI.en.card.fromToName("D9", "5V")).toBe("from D9 to 5V");
    expect(UI.en.diagram.wireAdded("D9", "5V")).toBe("Wire added from D9 to 5V.");
  });
});
