// The exports in Chinese: the CSV files' headers and words, the printable
// summary and the diagram's own words. Every Chinese message is called
// directly with sample values; then each export is made in both languages,
// with the same figures and no English left outside the markup.

import { describe, expect, it, vi } from "vitest";
import { builder } from "../checks/testing";
import { CodedError } from "../design/errors";
import { renameDesign } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { obstacleCar } from "../examples/obstacleCar";
import { partsListCsv, pinTableCsv } from "../export/csv";
import { diagramSvg } from "../export/diagramSvg";
import { summaryHtml } from "../export/summary";
import { CATALOG } from "../parts/catalog";
import { checkModule, type Cases } from "./checks/messageTests";
import { errorText } from "./errors";
import { exportMessages, kicadMessages } from "./export";
import { PART_TEXT_NAMES, strayEnglish } from "./testing";
import { UI } from "./ui";

const EXTRA = [...PART_TEXT_NAMES, "Vizio"];
const noEnglish = (text: string, where = "") => expect(strayEnglish(text, EXTRA), where).toEqual([]);
const figures = (s: string) => (s.match(/\d+(?:[.,]\d+)*/g) ?? []).sort();

const cases: Cases<typeof exportMessages.zh> = {
  csvPart: "text",
  csvQty: "text",
  csvUnit: [["¥ 人民币"], ["美元"]],
  csvLine: [["¥ 人民币"], ["美元"]],
  csvEstimate: "text",
  csvBuy: "text",
  csvTotal: "text",
  csvYes: "text",
  csvFrom: "text",
  csvTo: "text",
  csvType: "text",
  summaryTitle: [["避障小车"], ["小车 2"]],
  lineTotal: "text",
  noBoards: "text",
  problem: "text",
  toFinish: "text",
  emptyDiagram: "text",
  creditMade: [["vizio.bionicloud.net"]],
  creditScan: "text",
};

checkModule("export", exportMessages.en, exportMessages.zh, cases, ["vizio", "bionicloud", "net"]);

const kicadCases: Cases<typeof kicadMessages.zh> = {
  exported: [["2026-12-15"]],
  pinNumbers: "text",
  labels: "text",
  cablesHead: "text",
  cable: [["3 针总线舵机线缆", "总线舵机转接板 舵机 1", "左髋舵机 总线 1"]],
  cableNoPins: "text",
  leftOut: [[["神秘盒子", "旧元件"]]],
  titleComment: "text",
};

checkModule("kicad", kicadMessages.en, kicadMessages.zh, kicadCases);

describe("kicad: the Export menu's item", () => {
  it("is Chinese but for the file type", () => {
    expect(UI.zh.kicadExport.menuItem).not.toBe(UI.en.kicadExport.menuItem);
    expect(strayEnglish(UI.zh.kicadExport.menuItem, ["KiCad", "kicad", "sch"])).toEqual([]);
  });
});

// A Chinese CSV starts with a byte order mark (covered in src/export/export.test.ts).
const rows = (csv: string) => csv.replace(/^\uFEFF/, "").split("\r\n").map((r) => r.split(","));

/** Raspberry Pi 5 with a Camera Module 3 on CAM/DISP 0: a cable the parts list buys, with a ¥ estimate. */
function piCamera(): Design {
  const b = builder();
  const pi = b.add("raspberry-pi-5");
  const cam = b.add("pi-camera-module-3");
  b.cable([pi, "cam0"], [cam, "cam"]);
  return renameDesign(b.design, "摄像头");
}

describe("CSV in Chinese", () => {
  it("the parts list's header row uses the glossary, and every figure is the English one", () => {
    for (const currency of ["usd", "cny"] as const)
      for (const d of [obstacleCar("zh"), piCamera()]) {
        const en = rows(partsListCsv(d, currency));
        const zh = rows(partsListCsv(d, currency, "zh"));
        const money = currency === "cny" ? "¥ 人民币" : "美元";
        expect(zh[0]).toEqual([
          "元件",
          "数量",
          `单价（${money}，约）`,
          `小计（${money}，约）`,
          ...(currency === "cny" ? ["估算"] : []),
          "购买链接",
        ]);
        expect(zh.length).toBe(en.length);
        // Quantity and money columns are the same; the name and the estimate mark are words.
        const last = en[0].length - 1;
        for (let i = 1; i < en.length; i++) {
          expect(zh[i].slice(1, 4), `row ${i}`).toEqual(en[i].slice(1, 4));
          expect(zh[i][last]).toBe(en[i][last]); // the buy link
          if (currency === "cny") expect(zh[i][4]).toBe(en[i][4] === "yes" ? "是" : en[i][4]);
        }
        expect(zh.at(-1)![0]).toBe("合计");
        for (const r of zh) for (const cell of r.slice(0, 1)) noEnglish(cell);
      }
  });

  it("a bought cable is named in Chinese", () => {
    const zh = rows(partsListCsv(piCamera(), "usd", "zh"));
    expect(zh.map((r) => r[0])).toContain("标准转迷你摄像头线缆");
  });

  it("the pin table: Chinese headers and wire types, the same ends", () => {
    const d = obstacleCar("zh");
    const en = rows(pinTableCsv(d));
    const zh = rows(pinTableCsv(d, "zh"));
    expect(zh[0]).toEqual(["起点", "终点", "类型"]);
    const word = { power: "电源", ground: "GND（地）", signal: "信号" } as Record<string, string>;
    for (let i = 1; i < en.length; i++) {
      expect(zh[i].slice(0, 2)).toEqual(en[i].slice(0, 2));
      expect(zh[i][2]).toBe(word[en[i][2]]);
    }
    expect(new Set(zh.slice(1).map((r) => r[2]))).toEqual(new Set(["电源", "GND（地）", "信号"]));
    const cables = rows(pinTableCsv(piCamera(), "zh"));
    expect(cables[1]).toEqual([
      "Raspberry Pi 5 CAM/DISP 0",
      "Raspberry Pi Camera Module 3 摄像头连接器",
      "标准转迷你摄像头线缆",
    ]);
  });

  it("English is unchanged when asked for by name", () => {
    const d = obstacleCar();
    expect(partsListCsv(d, "cny", "en")).toBe(partsListCsv(d, "cny"));
    expect(pinTableCsv(d, "en")).toBe(pinTableCsv(d));
  });
});

/** A part box cuts a long catalog name short ("RDK X5 Camera RS80…"): stands for the whole name. */
function uncut(text: string): string {
  if (!text.endsWith("…")) return text;
  const stem = text.slice(0, -1);
  return CATALOG.find((p) => p.name.startsWith(stem))?.name ?? text;
}

/** The text a reader sees in an HTML or SVG document, a space between nodes, without its styles. */
function readable(markup: string, type: DOMParserSupportedType = "text/html"): string {
  const doc = new DOMParser().parseFromString(markup, type);
  doc.querySelectorAll("style").forEach((s) => s.remove());
  const texts: string[] = [];
  const walk = doc.createTreeWalker(doc.documentElement, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) texts.push(uncut((walk.currentNode.textContent ?? "").trim()));
  return texts.join(" ");
}

/** The summary's text, without its date (which is written differently in each language). */
const summaryText = (html: string) => readable(html.replace(/<p class="date">[^<]*<\/p>/, ""));

describe("summary in Chinese", () => {
  for (const [name, make] of [
    ["the example car", () => obstacleCar("zh")],
    ["a camera on a Pi 5", piCamera],
    ["an empty design", () => newDesign("空")],
  ] as const)
    it(`${name}: Chinese page, the English figures, no English outside the markup`, () => {
      const d = make();
      for (const currency of ["usd", "cny"] as const) {
        const en = summaryHtml(d, currency);
        const zh = summaryHtml(d, currency, "zh");
        expect(zh).toContain('<html lang="zh-CN">');
        expect(zh).toContain(`<title>${d.name}：接线摘要</title>`);
        expect(figures(summaryText(zh))).toEqual(figures(summaryText(en)));
        noEnglish(summaryText(zh), `${name} ${currency}`);
      }
    });

  it("headings and labels use the glossary", () => {
    const zh = summaryHtml(obstacleCar("zh"), "cny", "zh");
    for (const h of ["<h2>引脚表</h2>", "<h2>空闲引脚</h2>", "<h2>元件清单</h2>", "<h2>电源预算</h2>", "<h2>警告</h2>"])
      expect(zh).toContain(h);
    expect(zh).toContain("<th>起点</th><th>终点</th><th>类型</th>");
    expect(zh).toContain("这些检查能发现常见错误，但不能保证设计一定安全。");
    expect(zh).toMatch(/<td>(电源|GND（地）|信号)<\/td>/);
  });

  it("dates in Chinese", () => {
    const zh = summaryHtml(newDesign("空"), "usd", "zh");
    const date = new Date().toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" });
    expect(zh).toContain(`<p class="date">${date}</p>`);
  });

  it("English is unchanged when asked for by name", () => {
    const d = obstacleCar();
    expect(summaryHtml(d, "cny", "en")).toBe(summaryHtml(d, "cny"));
  });
});

describe("diagram export in Chinese", () => {
  it("an empty design says so in Chinese", () => {
    const svg = diagramSvg(newDesign("空"), "zh");
    expect(svg).toContain(exportMessages.zh.emptyDiagram);
    expect(svg).not.toContain("Empty design");
  });

  it("part boxes, ports and cable labels are in Chinese", () => {
    for (const d of [obstacleCar("zh"), piCamera()]) {
      const svg = diagramSvg(d, "zh");
      noEnglish(readable(svg, "image/svg+xml"));
      expect(diagramSvg(d, "en")).toBe(diagramSvg(d));
    }
    expect(diagramSvg(piCamera(), "zh")).toContain("标准转迷你摄像头线缆");
  });

  it("a PNG that fails says so in Chinese", async () => {
    const { diagramPng } = await import("../export/png");
    // An image the browser can't draw.
    vi.stubGlobal(
      "Image",
      class {
        onerror: (() => void) | null = null;
        set src(_: string) {
          queueMicrotask(() => this.onerror?.());
        }
      },
    );
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:x");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const e = await diagramPng(newDesign("x"), "zh").catch((x: unknown) => x);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    expect(e).toBeInstanceOf(CodedError);
    expect((e as CodedError).message).toBe("Couldn't make the PNG. Try the SVG export instead.");
    expect(errorText("zh", (e as CodedError).code, undefined, "")).toBe("无法生成 PNG 图片。请改用 SVG 导出。");
  });
});
