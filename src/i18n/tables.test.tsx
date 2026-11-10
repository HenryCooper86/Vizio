// The tables in Chinese: the pin table's rows and type words, the parts
// list's cable names, and the power budget's titles, load labels and
// sentences. Every Chinese message is called directly with sample values;
// then the builders run on real designs in both languages, with the same
// figures and no English left.

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { builder } from "../checks/testing";
import type { Design } from "../design/types";
import { obstacleCar } from "../examples/obstacleCar";
import type { Currency } from "../parts/types";
import { CABLE_TYPES } from "../parts/ports";
import { partsList } from "../tables/partsList";
import { pinTable } from "../tables/pinTable";
import { powerBudget, runtimeText } from "../tables/powerBudget";
import {
  canGiveLine,
  ESTIMATE_FOOT,
  estimateFoot,
  overPeakLine,
  POWER_EMPTY_BLOCK,
  POWER_EMPTY_DESIGN,
  POWER_LOOP,
  POWER_SHARED,
  powerEmptyBlock,
  powerEmptyDesign,
  powerLoop,
  powerShared,
  runtimeLine,
  typicalOverLine,
} from "../tables/powerCopy";
import { BottomPanel } from "../ui/BottomPanel";
import { checkModule, type Cases } from "./checks/messageTests";
import { LangProvider } from "./LangProvider";
import { cableTypeName } from "./partText";
import { tablesMessages } from "./tables";
import { UI } from "./ui";
import { PART_TEXT_NAMES, strayEnglish } from "./testing";

const EXTRA = [...PART_TEXT_NAMES, "Vizio"];
const noEnglish = (text: string, where = "") => expect(strayEnglish(text, EXTRA), where).toEqual([]);
const figures = (s: string) => s.match(/\d+(?:[.,]\d+)*/g) ?? [];

/** Every text node and accessible name inside `el`, a space apart. */
function words(el: Element): string {
  const texts: string[] = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) texts.push(walk.currentNode.textContent ?? "");
  const attrs = [...el.querySelectorAll("*")].flatMap((e) => ["aria-label", "title"].map((a) => e.getAttribute(a)));
  return [texts.join(" "), ...attrs].filter(Boolean).join(" | ");
}

/** The bottom panel in Chinese, wide enough to show all three tables side by side. */
function panel(design: Design, currency: Currency = "usd") {
  const old = window.innerWidth;
  window.innerWidth = 1200;
  try {
    return render(
      <LangProvider initial="zh">
        <BottomPanel
          design={design}
          selection={null}
          readOnly={false}
          currency={currency}
          onCurrency={vi.fn()}
          onSelect={vi.fn()}
          onApply={vi.fn()}
        />
      </LangProvider>,
    );
  } finally {
    window.innerWidth = old;
  }
}

const cases: Cases<typeof tablesMessages.zh> = {
  typeCell: [
    { args: ["power"], absent: ["power"] },
    { args: ["ground"], absent: ["ground"] },
    { args: ["signal"], absent: ["signal"] },
  ],
  cable: "text",
  usbTitle: [["Arduino Uno R3"]],
  ownSupplyTitle: [["Raspberry Pi 5"]],
  sharedTitle: [[["6×AA battery pack", "6×AA battery pack 2"]], [["RDK X5", "RDK X5 2", "RDK X5 3"]]],
  itself: [["Arduino Uno R3"], ["左电机"]],
  via: [
    ["TT gear motor", "L298N motor driver", "OUT1"],
    ["左电机", "L298N motor driver", "OUT3"],
  ],
  runtime: [{ args: [3], absent: [3] }, [40], { args: [220], absent: [220] }, { args: [180], absent: [180] }],
  emptyDesign: "text",
  emptyBlock: "text",
  shared: "text",
  loop: "text",
  estimateFoot: "text",
  canGive: [
    [2500, false],
    [800, true],
  ],
  typicalOver: [[true], [false]],
  runtimeLine: [["约 3 小时 40 分钟", 2000, 80]],
  overPeak: [[true], [false]],
  shortRuntimeMark: [[30]],
};

checkModule("tables", tablesMessages.en, tablesMessages.zh, cases);

describe("tables messages: the details", () => {
  it("runtime in Chinese", () => {
    const r = tablesMessages.zh.runtime;
    expect(r(3)).toBe("不到 5 分钟");
    expect(r(40)).toBe("约 40 分钟");
    expect(r(220)).toBe("约 3 小时 40 分钟");
    expect(r(180)).toBe("约 3 小时");
  });

  it("the figures and estimates carry over", () => {
    expect(tablesMessages.zh.canGive(800, true)).toBe("可提供约 800 mA。");
    expect(tablesMessages.zh.canGive(2500, false)).toBe("可提供 2,500 mA。");
    expect(tablesMessages.zh.runtimeLine("约 3 小时 40 分钟", 2000, 80)).toBe(
      "按典型电流可运行约 3 小时 40 分钟（2,000 mAh，可用 80%）。",
    );
  });

  it("the English constants stay under their old names", () => {
    expect(POWER_EMPTY_DESIGN).toBe("Add a battery or power supply to see the power budget.");
    expect(POWER_EMPTY_BLOCK).toBe("Nothing is drawing from this supply yet.");
    expect(POWER_SHARED).toBe("Shared, can't tell how they split.");
    expect(POWER_LOOP).toBe("Part of this supply's load couldn't be followed (a loop in the wiring).");
    expect(ESTIMATE_FOOT).toBe("* estimate");
    expect(runtimeText(220)).toBe("about 3 h 40 min");
    for (const [en, f] of [
      [POWER_EMPTY_DESIGN, powerEmptyDesign],
      [POWER_EMPTY_BLOCK, powerEmptyBlock],
      [POWER_SHARED, powerShared],
      [POWER_LOOP, powerLoop],
      [ESTIMATE_FOOT, estimateFoot],
    ] as const) {
      expect(f("en")).toBe(en);
      expect(f()).toBe(en);
      noEnglish(f("zh"));
    }
  });
});

describe("cable type names", () => {
  it("are the catalog's names in English", () => {
    for (const c of CABLE_TYPES) expect(cableTypeName("en", c.id)).toBe(c.name);
  });

  it("every cable type has Chinese, with no English words and the same figures", () => {
    for (const c of CABLE_TYPES) {
      const z = cableTypeName("zh", c.id);
      expect(z, c.id).not.toBe(c.name);
      noEnglish(z, `${c.id}: ${z}`);
      expect(figures(z), `${c.id}: ${z}`).toEqual(figures(c.name));
    }
  });

  it("uses the glossary", () => {
    expect(cableTypeName("zh", "pi-5-camera-cable")).toBe("标准转迷你摄像头线缆");
    expect(cableTypeName("zh", "rdk-camera-ribbon-22")).toBe("22 针摄像头排线");
    expect(cableTypeName("zh", "bus-servo-cable")).toBe("3 针总线舵机线缆");
    expect(cableTypeName("zh", "seeed-mini-fakra-4in1-cable")).toBe("Seeed Mini-Fakra 4 合 1 线缆");
  });

  it("are no longer protected as English phrases", () => {
    expect(strayEnglish("Standard–Mini camera cable")).toEqual(["Standard", "Mini", "camera", "cable"]);
  });
});

/** Raspberry Pi 5 with a Camera Module 3 on CAM/DISP 0: one cable the parts list buys. */
function piCamera() {
  const b = builder();
  const pi = b.add("raspberry-pi-5");
  const cam = b.add("pi-camera-module-3");
  b.cable([pi, "cam0"], [cam, "cam"]);
  return b.design;
}

describe("pin table in Chinese", () => {
  it("the example car's rows are the English rows, word for word, with the same types", () => {
    const car = obstacleCar();
    const en = pinTable(car);
    const zh = pinTable(car, "zh");
    expect(zh).toEqual(en); // part names and pin labels only, no words
  });

  it("a cable row names its ports and its cable type in Chinese", () => {
    const d = piCamera();
    const [row] = pinTable(d, "zh");
    expect(row).toMatchObject({
      kind: "cable",
      from: "Raspberry Pi 5 CAM/DISP 0",
      to: "Raspberry Pi Camera Module 3 摄像头连接器",
      name: "标准转迷你摄像头线缆",
    });
    expect(pinTable(d)[0]).toMatchObject({
      to: "Raspberry Pi Camera Module 3 Camera connector",
      name: "Standard–Mini camera cable",
    });
  });

  it("a cable with no cable type between its ports is 线缆", () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5");
    const x3 = b.add("rdk-x3");
    b.cable([pi, "cam0"], [x3, "cam"]); // 22-pin to 24-pin: no cable joins them
    expect(pinTable(b.design, "zh")[0]).toMatchObject({ kind: "cable", name: "线缆" });
    expect(pinTable(b.design)[0]).toMatchObject({ kind: "cable", name: "Cable" });
  });

  it("the on-screen table names each wire type in Chinese", () => {
    const { container, unmount } = panel(obstacleCar("zh"));
    const types = [...container.querySelectorAll(".pin-table tbody .type-cell")].map((c) => c.textContent);
    expect(new Set(types)).toEqual(new Set(["电源", "GND（地）", "信号"]));
    unmount();
  });
});

describe("parts list in Chinese", () => {
  it("names a bought cable in Chinese; parts keep their names; every figure is the same", () => {
    const d = piCamera();
    for (const currency of ["usd", "cny"] as const) {
      const en = partsList(d, currency);
      const zh = partsList(d, currency, "zh");
      expect(zh.total).toBe(en.total);
      expect(zh.estimate).toBe(en.estimate);
      expect(zh.rows.map((r) => ({ ...r, name: "" }))).toEqual(en.rows.map((r) => ({ ...r, name: "" })));
      expect(zh.rows.map((r) => r.name)).toEqual([
        "Raspberry Pi 5",
        "Raspberry Pi Camera Module 3",
        "标准转迷你摄像头线缆",
      ]);
    }
  });
});

describe("power budget in Chinese", () => {
  it("the example car: same figures, Chinese titles and labels", () => {
    const car = obstacleCar("zh");
    const en = powerBudget(car);
    const zh = powerBudget(car, "zh");
    const strip = (bs: typeof en) =>
      bs.map((b) => ({ ...b, title: "", loads: b.loads.map((l) => ({ ...l, label: "" })) }));
    expect(strip(zh)).toEqual(strip(en));
    for (const b of zh) {
      noEnglish(b.title);
      for (const l of b.loads) noEnglish(l.label);
    }
    const labels = zh.flatMap((b) => b.loads.map((l) => l.label));
    expect(labels).toContain("Arduino Uno R3 VIN");
    expect(labels.some((l) => l.includes("，经由 L298N motor driver 的 OUT"))).toBe(true);
    // Every sentence the block shows.
    for (const b of zh) {
      const lines = [canGiveLine, runtimeLine, typicalOverLine, overPeakLine].map((f) =>
        b.canGiveMa === undefined && f === canGiveLine
          ? ""
          : b.runtimeMin === undefined && f === runtimeLine
            ? ""
            : f(b, "zh"),
      );
      for (const line of lines) noEnglish(line);
    }
  });

  it("a board on USB, a board on its own supply, a shared supply and a board's own draw", () => {
    const b = builder();
    b.add("arduino-uno-r3"); // USB by default
    b.add("raspberry-pi-5");
    const en = powerBudget(b.design);
    const zh = powerBudget(b.design, "zh");
    expect(zh.map((x) => x.typicalMa)).toEqual(en.map((x) => x.typicalMa));
    for (const x of zh) noEnglish(x.title);
    expect(zh.map((x) => x.title)[0]).toBe("USB（来自电脑或充电器）：Arduino Uno R3");
    for (const x of zh) for (const l of x.loads) noEnglish(l.label);
  });

  it("the on-screen budget for the example car has no English", async () => {
    const { container, unmount } = panel(obstacleCar("zh"), "cny");
    await userEvent.click(screen.getByRole("tab", { name: "电源预算" }));
    expect(container.querySelector(".power-view")).not.toBeNull();
    noEnglish(words(container));
    unmount();
  });
});

describe("ground wording has one source (final review)", () => {
  it("the pin table, the wire card title and the tables all say GND（地）", () => {
    const word = UI.zh.pinTable.typeWord;
    expect(word.ground).toBe("GND（地）");
    expect(UI.zh.card.wireTitle).toEqual({ power: "电源导线", ground: "GND（地）导线", signal: "信号导线" });
    for (const t of ["power", "ground", "signal"] as const) expect(tablesMessages.zh.typeCell(t)).toBe(word[t]);
  });

  it("a supply outside the design is an 独立电源", () => {
    expect(tablesMessages.zh.ownSupplyTitle("RDK X5")).toBe("独立电源（不在本设计中）：RDK X5");
  });
});
