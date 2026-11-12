import { describe, expect, it } from "vitest";
import { addPart, addWire, setSetting } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { strayEnglish } from "../i18n/testing";
import { obstacleCar } from "../examples/obstacleCar";
import { runChecks } from "../checks";
import { assistantContext, CONTEXT_MAX, systemPrompt, trimHistory } from "./context";

describe("assistantContext", () => {
  const d = obstacleCar("en");
  it("lists the name, parts, every pin row and every warning", () => {
    // break the design so a warning exists
    const broken = addPart(d, "tt-gear-motor", { x: 0, y: 900 }).design;
    const text = assistantContext(broken, "en");
    expect(text).toContain(d.name);
    for (const p of d.parts) expect(text).toContain(p.name);
    const ws = runChecks(broken, "en");
    expect(ws.length).toBeGreaterThan(0);
    for (const w of ws) {
      expect(text).toContain(w.what);
      expect(text).toContain(w.why);
      expect(text).toContain(w.fix);
    }
    expect(text).toContain("## Power budget");
    expect(text).toContain("## Wiring");
    expect(text).toContain(" -> ");
  });
  it("names non-default settings", () => {
    let x = newDesign("t");
    const r = addPart(x, "arduino-uno-r3", { x: 0, y: 0 });
    x = setSetting(r.design, r.partId!, "usb", false);
    expect(assistantContext(x, "en")).toMatch(/Powered by USB: off/i);
  });
  it("stays within the cap, trimming pin rows first with a note", () => {
    const base = obstacleCar("en");
    const big: Design = { ...base, wires: Array.from({ length: 2000 }, (_, i) => ({ ...base.wires[i % base.wires.length], id: `w${i}` })) };
    const text = assistantContext(big, "en");
    expect(text.length).toBeLessThanOrEqual(CONTEXT_MAX);
    expect(text).toMatch(/wiring rows were left out/);
    expect(text).toContain("## Warnings");
    expect(assistantContext(base, "en")).not.toMatch(/left out/);
  });
  it("is in Chinese for zh, with no stray English", () => {
    const text = assistantContext(obstacleCar("zh"), "zh");
    expect(text).toContain("## 警告");
    expect(text).toContain("## 接线");
    expect(text).toContain("设计名称");
    expect(strayEnglish(assistantContext(newDesign("空"), "zh"))).toEqual([]);
    expect(strayEnglish(text)).toEqual([]);
  });
  it("handles an empty design", () => {
    const text = assistantContext(newDesign("Empty"), "en");
    expect(text).toContain("(no parts yet)");
    expect(text).toContain("(no warnings)");
  });
});

describe("systemPrompt", () => {
  it("has the instructions and the context; Chinese adds the answer-in line", () => {
    const d = obstacleCar("en");
    const en = systemPrompt(d, "en");
    expect(en).toContain("cannot change the design");
    expect(en).toContain(d.name);
    expect(en).not.toContain("Simplified Chinese");
    const zh = systemPrompt(obstacleCar("zh"), "zh");
    expect(zh).toContain("Answer in Simplified Chinese");
    expect(zh).toContain("设计名称");
  });
});

describe("trimHistory", () => {
  it("keeps the last 20 and cuts each to 4,000 chars", () => {
    const h = Array.from({ length: 24 }, (_, i) => ({ role: (i % 2 ? "assistant" : "user") as "user" | "assistant", content: `${i}`.padEnd(5000, "x") }));
    const t = trimHistory(h);
    expect(t).toHaveLength(20);
    expect(t[0].content.startsWith("4")).toBe(true);
    expect(t.every((m) => m.content.length === 4000)).toBe(true);
    expect(t[0].role).toBe("user");
    expect(trimHistory([])).toEqual([]);
  });
  it("starts with a user message and never splits a surrogate pair", () => {
    const h = Array.from({ length: 21 }, (_, i) => ({ role: (i % 2 ? "assistant" : "user") as "user" | "assistant", content: "a" }));
    const t = trimHistory(h); // last 20 start with an assistant message
    expect(t[0].role).toBe("user");
    const emoji = trimHistory([{ role: "user", content: "😀".repeat(4001) }]);
    expect(Array.from(emoji[0].content)).toHaveLength(4000);
    expect(emoji[0].content.endsWith("😀")).toBe(true);
  });
});
