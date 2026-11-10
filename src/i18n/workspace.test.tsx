// The workspace in Chinese: library, selection cards, warnings-panel chrome,
// bottom panels' chrome and the diagram, with no stray English. Warning text
// (Tasks 5–6) and the table builders' copy (Task 7) are not checked here.

import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import type { Warning } from "../checks/types";
import { addCable, addPart, renamePart, setPrice } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { obstacleCar } from "../examples/obstacleCar";
import { CATALOG } from "../parts/catalog";
import { defaultSettings, resolvePins, type PartDef, type SettingValues } from "../parts/types";
import { BottomPanel } from "../ui/BottomPanel";
import { Diagram } from "../ui/Diagram";
import { CATEGORY_ORDER, Library } from "../ui/Library";
import { describePin, SelectionCard } from "../ui/SelectionCard";
import type { Selection } from "../ui/useDesign";
import { WarningsPanel } from "../ui/WarningsPanel";
import { LangProvider } from "./LangProvider";
import { categoryLabel, pinLabelText } from "./partText";
import { PART_TEXT_NAMES, strayEnglish } from "./testing";
import { UI, type UiMessages } from "./ui";

afterEach(() => vi.unstubAllGlobals());

const zh = (ui: React.ReactElement) => render(<LangProvider initial="zh">{ui}</LangProvider>);
// Allowed leftovers: brand and product names inside part descriptions, the
// product name and the Escape key's name.
const EXTRA = [...PART_TEXT_NAMES, "Vizio", "Esc"];
const noEnglish = (text: string, where = "") => expect(strayEnglish(text, EXTRA), where).toEqual([]);

/** A part box cuts a long catalog name short ("RDK X5 Camera RS80…"): stands for the whole name. */
function uncut(text: string): string {
  if (!text.endsWith("…")) return text;
  const stem = text.slice(0, -1);
  return CATALOG.find((p) => p.name.startsWith(stem))?.name ?? text;
}

/**
 * Every text node inside `el`, a space apart (textContent runs neighbours'
 * text together; a part name the part box wraps over two lines stays whole),
 * plus every aria-label, title and placeholder.
 */
function words(el: Element): string {
  const texts: string[] = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) texts.push(uncut(walk.currentNode.textContent ?? ""));
  const attrs = [el, ...el.querySelectorAll("*")].flatMap((e) =>
    ["aria-label", "title", "placeholder"].map((a) => e.getAttribute(a)),
  );
  return [texts.join(" "), ...attrs].filter(Boolean).join(" | ");
}

/** A design with each part placed once. */
function withParts(types: string[]): { design: Design; ids: string[] } {
  let d = newDesign("测试");
  const ids: string[] = [];
  types.forEach((t, i) => {
    const r = addPart(d, t, { x: (i % 4) * 320, y: Math.floor(i / 4) * 360 });
    d = r.design;
    ids.push(r.partId!);
  });
  return { design: d, ids };
}

/** RDK X5 with an X5 camera on CAM1, its adapter on USB-C, and a second camera not plugged in. */
function x5Design() {
  const { design, ids } = withParts(["rdk-x5", "rdk-x5-camera-rs800w", "rdk-x5-power-adapter", "rdk-x5-camera-rs800w"]);
  const [x5, cam, power, cam2] = ids;
  // A second copy gets a numbered name, which the part box cuts short; the maker's own name is data.
  let d = renamePart(design, cam2, "备用摄像头");
  d = addCable(d, { part: x5, port: "cam1" }, { part: cam, port: "cam" }).design;
  d = addCable(d, { part: power, port: "usb" }, { part: x5, port: "usb" }).design;
  return { design: d, x5, cam, power, cam2 };
}

function card(design: Design, selection: Selection, readOnly = false) {
  const r = zh(
    <SelectionCard design={design} selection={selection} readOnly={readOnly} onApply={vi.fn()} onSelect={vi.fn()} />,
  );
  const el = r.container.querySelector(".selection-card");
  expect(el, JSON.stringify(selection)).not.toBeNull();
  const text = words(el!);
  r.unmount();
  return text;
}

function variants(part: PartDef): SettingValues[] {
  const base = defaultSettings(part);
  const out: SettingValues[] = [base];
  for (const s of part.settings ?? []) {
    if (s.type === "boolean") out.push({ ...base, [s.id]: !s.default });
    else if (s.type === "choice") for (const o of s.options) out.push({ ...base, [s.id]: o.value });
    else out.push({ ...base, [s.id]: s.min }, { ...base, [s.id]: s.max });
  }
  return out;
}

describe("Chinese library", () => {
  it("has Chinese chrome, categories and tooltips", () => {
    zh(<Library open onClose={vi.fn()} onAdd={vi.fn()} />);
    const lib = screen.getByRole("complementary", { name: "元件库" });
    noEnglish(words(lib));
    const headings = within(lib).getAllByRole("heading", { level: 2 }).slice(1).map((h) => h.textContent);
    expect(headings).toEqual(CATEGORY_ORDER.map((c) => categoryLabel("zh", c)));
    expect(within(lib).getAllByRole("button").filter((b) => b.title)).toHaveLength(CATALOG.length);
  });

  it("says so in Chinese when nothing matches", async () => {
    zh(<Library open onClose={vi.fn()} onAdd={vi.fn()} />);
    await userEvent.type(screen.getByRole("searchbox", { name: "搜索元件" }), "无此元件");
    const lib = screen.getByRole("complementary", { name: "元件库" });
    expect(lib.querySelector(".empty")).toHaveTextContent("没有与“无此元件”匹配的元件。");
    noEnglish(words(lib));
  });
});

describe("Chinese selection cards", () => {
  it("every catalog part's card, editable and read-only", () => {
    const { design, ids } = withParts(CATALOG.map((p) => p.id));
    for (const id of ids) {
      noEnglish(card(design, { kind: "part", id }), id);
      noEnglish(card(design, { kind: "part", id }, true), `${id} read-only`);
    }
  });

  it("the example car's part, pin and wire cards", () => {
    const car = obstacleCar("zh");
    for (const p of car.parts) {
      noEnglish(card(car, { kind: "part", id: p.id }), p.type);
      const def = CATALOG.find((x) => x.id === p.type)!;
      for (const pin of resolvePins(def, p.settings).filter((x) => !x.port))
        noEnglish(card(car, { kind: "pin", ref: { part: p.id, pin: pin.id } }), `${p.type} ${pin.id}`);
    }
    for (const w of car.wires) noEnglish(card(car, { kind: "wire", id: w.id }), w.id);
  });

  it("the RDK X5's port and cable cards", () => {
    const { design, x5, cam } = x5Design();
    for (const port of ["usb", "cam1", "cam2", "poe"]) {
      const text = card(design, { kind: "port", ref: { part: x5, port } });
      noEnglish(text, port);
    }
    expect(card(design, { kind: "port", ref: { part: x5, port: "cam2" } })).toContain("未连接线缆");
    expect(card(design, { kind: "port", ref: { part: cam, port: "cam" } })).toContain("已连接到 RDK X5 CAM1");
    expect(card(design, { kind: "port", ref: { part: x5, port: "usb" } })).toContain("USB-C 电源");
    for (const c of design.cables) noEnglish(card(design, { kind: "cable", id: c.id }), c.id);
    noEnglish(card(design, { kind: "part", id: x5 }));
  });

  it("a number setting shows its unit once in Chinese", () => {
    const { design, ids } = withParts(["lm2596"]);
    zh(<SelectionCard design={design} selection={{ kind: "part", id: ids[0] }} readOnly={false} onApply={vi.fn()} onSelect={vi.fn()} />);
    expect(screen.getByRole("spinbutton", { name: "输出电压（V）" })).toBeInTheDocument();
  });

  it("a 2S LiPo's capacity shows its unit once in Chinese", () => {
    const { design, ids } = withParts(["lipo-2s"]);
    zh(<SelectionCard design={design} selection={{ kind: "part", id: ids[0] }} readOnly={false} onApply={vi.fn()} onSelect={vi.fn()} />);
    expect(screen.getByRole("spinbutton", { name: "容量（mAh）" })).toBeInTheDocument();
  });

  it("describes every pin of every part in Chinese", () => {
    for (const part of CATALOG)
      for (const v of variants(part)) {
        const pins = resolvePins(part, v);
        for (const pin of pins) {
          const line = describePin(pin, pins, "zh");
          noEnglish(line, `${part.id} ${pin.id}`);
          expect(line.startsWith(`${pinLabelText("zh", pin.label)} · `)).toBe(true);
        }
      }
  });
});

describe("Chinese bottom panel chrome", () => {
  // Text from the table builders and the power copy, which Task 7 translates.
  const BUILT = ".power-line, .power-foot, .parts-note, .power-title, .power-table tbody th";
  const chrome = (el: Element) => {
    const copy = el.cloneNode(true) as Element;
    copy.querySelectorAll(BUILT).forEach((x) => x.remove());
    return words(copy);
  };
  const panel = (design: Design, readOnly = false) =>
    zh(
      <BottomPanel
        design={design}
        selection={null}
        readOnly={readOnly}
        currency="usd"
        onCurrency={vi.fn()}
        onSelect={vi.fn()}
        onApply={vi.fn()}
      />,
    );

  function atWidth<T>(w: number, f: () => T): T {
    const old = window.innerWidth;
    window.innerWidth = w;
    try {
      return f();
    } finally {
      window.innerWidth = old;
    }
  }

  it("wide, for the example car with an edited price", async () => {
    const car = setPrice(obstacleCar("zh"), "l298n", "5").design;
    for (const ro of [false, true]) {
      const r = atWidth(1200, () => panel(car, ro));
      await userEvent.click(screen.getByRole("tab", { name: "元件清单" }));
      const el = screen.getByRole("region", { name: "引脚表、元件清单和电源预算" });
      noEnglish(chrome(el), ro ? "read-only" : "editable");
      expect(el.textContent).toContain("已修改");
      r.unmount();
    }
  });

  it("as tabs, each tab", async () => {
    panel(obstacleCar("zh"));
    for (const name of ["引脚表", "元件清单", "电源预算"]) {
      await userEvent.click(screen.getByRole("tab", { name }));
      noEnglish(chrome(screen.getByRole("region", { name: "引脚表、元件清单和电源预算" })), name);
    }
  });

  it("an empty design's pin table and parts list", async () => {
    panel(newDesign("空"));
    expect(screen.getByText("还没有导线。")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "元件清单" }));
    expect(screen.getByText("还没有元件。")).toBeInTheDocument();
    noEnglish(chrome(screen.getByRole("tabpanel")));
  });
});

describe("Chinese warnings panel chrome", () => {
  const w = (severity: Warning["severity"], n: number): Warning => ({
    id: `x:${n}`,
    rule: severity === "todo" ? "unfinished" : "missing-ground",
    severity,
    what: "示例问题。",
    why: "示例原因。",
    fix: "示例做法。",
    parts: [],
    wires: [],
    estimate: false,
  });

  it("badge, list, tags and footer", async () => {
    zh(<WarningsPanel warnings={[w("problem", 1), w("todo", 2)]} cables={[]} onHighlight={vi.fn()} onSelect={vi.fn()} />);
    const badge = screen.getByRole("button", { name: "1 个问题 · 1 项待完成" });
    await userEvent.click(badge);
    const list = screen.getByRole("region", { name: "警告" });
    expect(list.textContent).toContain("待完成");
    expect(list.textContent).toContain("解决方法：示例做法。");
    noEnglish(words(list));
  });

  it("with nothing to report", async () => {
    zh(<WarningsPanel warnings={[]} cables={[]} onHighlight={vi.fn()} onSelect={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "没有问题" }));
    expect(screen.getByText("没有发现问题。")).toBeInTheDocument();
    noEnglish(words(screen.getByRole("region", { name: "警告" })));
  });
});

describe("Chinese diagram", () => {
  const diagram = (design: Design) => {
    const r = zh(
      <Diagram
        design={design}
        warnings={[]}
        selection={null}
        highlight={null}
        readOnly={false}
        onSelect={vi.fn()}
        onPreview={vi.fn()}
        onCommit={vi.fn()}
        onApply={vi.fn()}
      />,
    );
    const svg = r.container.querySelector("svg[data-canvas]")!;
    const announced = () => document.querySelector("[data-announce]")!.textContent ?? "";
    const press = (sel: string, key = "Enter") => fireEvent.keyDown(svg.querySelector(sel)!, { key });
    return { ...r, svg, announced, press };
  };

  it("the empty state and the canvas name", () => {
    const { svg, container } = diagram(newDesign("空"));
    expect(svg).toHaveAttribute("aria-label", "元件和导线");
    const empty = container.querySelector(".diagram-empty")!;
    expect(empty.textContent).toBe(UI.zh.diagram.empty);
    noEnglish(empty.textContent!);
  });

  it("the app names the diagram region 接线图", () => {
    render(
      <LangProvider initial="zh">
        <App initial={obstacleCar("zh")} store={{ saveDesign: () => ({ ok: true }) }} getHash={() => ""} clearHash={vi.fn()} />
      </LangProvider>,
    );
    expect(screen.getByRole("region", { name: "接线图" })).toBeInTheDocument();
  });

  it("part boxes, pins, ports and cables are named in Chinese", () => {
    noEnglish(words(diagram(obstacleCar("zh")).svg), "car");
    const { svg } = diagram(x5Design().design);
    noEnglish(words(svg), "x5");
    expect(words(svg)).toContain("| USB-C 电源接口 |");
    expect(words(svg)).not.toContain("接口 接口");
  });

  it("wiring by keyboard is announced in Chinese", () => {
    const car = obstacleCar("zh");
    const uno = car.parts.find((p) => p.type === "arduino-uno-r3")!.id;
    const driver = car.parts.find((p) => p.type === "l298n")!.id;
    const { announced, press } = diagram(car);
    const seen: string[] = [];
    const step = (sel: string, want: string, key?: string) => {
      if (key === "Escape") fireEvent.keyDown(window, { key });
      else press(sel);
      expect(announced()).toBe(want);
      seen.push(announced());
    };
    step(`[data-pin="${uno}:d2"]`, UI.zh.diagram.chooseOther("pin"));
    step("", UI.zh.diagram.cancelled("pin"), "Escape");
    step(`[data-pin="${uno}:d2"]`, UI.zh.diagram.chooseOther("pin"));
    step(`[data-pin="${uno}:d2"]`, UI.zh.diagram.cancelled("pin"));
    step(`[data-pin="${uno}:d4"]`, UI.zh.diagram.chooseOther("pin"));
    step(`[data-pin="${driver}:in1"]`, UI.zh.diagram.alreadyConnected);
    step(`[data-pin="${uno}:d2"]`, UI.zh.diagram.chooseOther("pin"));
    step(
      `[data-pin="${driver}:ena"]`,
      UI.zh.diagram.wireAdded("Arduino Uno R3 的引脚 D2", "L298N motor driver 的引脚 ENA"),
    );
    for (const s of seen) noEnglish(s);
  });

  it("cabling by keyboard is announced in Chinese", () => {
    const { design, x5, cam, cam2 } = x5Design();
    const { announced, press } = diagram(design);
    const seen: string[] = [];
    const step = (sel: string, want: string) => {
      press(sel);
      expect(announced()).toBe(want);
      seen.push(announced());
    };
    step(`[data-port="${x5}:cam1"]`, UI.zh.diagram.chooseOther("port"));
    step(`[data-port="${x5}:cam2"]`, UI.zh.diagram.samePart);
    step(`[data-port="${cam2}:cam"]`, UI.zh.diagram.chooseOther("port"));
    step(`[data-port="${x5}:cam1"]`, UI.zh.diagram.busy);
    step(`[data-port="${cam}:cam"]`, UI.zh.diagram.chooseOther("port"));
    step(`[data-pin="${x5}:${resolvePins(CATALOG.find((p) => p.id === "rdk-x5")!, {})[0].id}"]`, UI.zh.diagram.mixed);
    step(`[data-port="${cam2}:cam"]`, UI.zh.diagram.chooseOther("port"));
    step(`[data-port="${x5}:cam2"]`, UI.zh.diagram.cableAdded("备用摄像头 摄像头连接器", "RDK X5 CAM2"));
    for (const s of seen) noEnglish(s);
  });
});

/** Every workspace message, with sample values, as [name, text]. */
function samples(m: UiMessages): [string, string][] {
  const part = "Arduino Uno R3";
  const pin = "D9";
  const other = "L298N motor driver · IN1";
  const out: [string, string][] = [];
  const add = (prefix: string, o: object) => {
    for (const [k, v] of Object.entries(o)) {
      if (typeof v === "string") out.push([`${prefix}.${k}`, v]);
      else if (v && typeof v === "object") add(`${prefix}.${k}`, v);
    }
  };
  for (const k of ["library", "card", "pin", "warnings", "panel", "pinTable", "partsList", "power", "diagram"] as const)
    add(k, m[k]);
  out.push(
    ["library.noMatch", m.library.noMatch("舵机")],
    ["card.numberLabel", m.card.numberLabel("容量", "mAh")],
    ["card.selectWireName", m.card.selectWireName(m.card.toName(other))],
    ["card.deleteWireName", m.card.deleteWireName(m.card.fromToName(pin, other))],
    ["card.toText", m.card.toText(other)],
    ["card.fromToText", m.card.fromToText(pin, other)],
    ["card.pluggedInto", m.card.pluggedInto("RDK X5 CAM1")],
    ["pin.name", m.pin.name(part, pin)],
    ["pin.follows", m.pin.follows("LV")],
    ["pin.logic", m.pin.logic("3.3 V")],
    ["warnings.badge 2,3", m.warnings.badge(2, 3)],
    ["warnings.badge 1,0", m.warnings.badge(1, 0)],
    ["warnings.badge 0,4", m.warnings.badge(0, 4)],
    ["warnings.badge 0,0", m.warnings.badge(0, 0)],
    ["pinTable.freeOn", m.pinTable.freeOn(part, ["D2", "D3"])],
    ["pinTable.freeOn none", m.pinTable.freeOn(part, [])],
    ["partsList.unitPrice", m.partsList.unitPrice(part)],
    ["partsList.resetPrice", m.partsList.resetPrice(part)],
    ["partsList.buyOn", m.partsList.buyOn(part, "JD search")],
    ["diagram.cancelled pin", m.diagram.cancelled("pin")],
    ["diagram.cancelled port", m.diagram.cancelled("port")],
    ["diagram.chooseOther pin", m.diagram.chooseOther("pin")],
    ["diagram.chooseOther port", m.diagram.chooseOther("port")],
    ["diagram.waiting pin", m.diagram.waiting(part, pin, "pin")],
    ["diagram.waiting port", m.diagram.waiting("RDK X5", "CAM1", "port")],
    ["diagram.wireAdded", m.diagram.wireAdded(m.pin.name(part, pin), m.pin.name("L298N motor driver", "IN1"))],
    ["diagram.cableAdded", m.diagram.cableAdded("RDK X5 CAM1", "RDK X5 Camera RS800W 摄像头连接器")],
    ["diagram.selectPart", m.diagram.selectPart(part)],
    ["diagram.port", m.diagram.port("CAM1")],
    ["diagram.cable", m.diagram.cable("RDK X5 CAM1", "RDK X5 Camera RS800W 摄像头连接器")],
  );
  return out;
}

describe("Chinese workspace messages", () => {
  const zhm = samples(UI.zh);
  const enm = new Map(samples(UI.en));
  // Brand-only or label-only messages, the same in both languages.
  const SAME = new Set([
    "pin.caps.pwm", "pin.caps.i2c-sda", "pin.caps.i2c-scl", "card.fromToText", "partsList.cny",
  ]);

  it.each(zhm)("%s: Chinese, non-empty and not the English", (name, text) => {
    expect(text.trim()).not.toBe("");
    noEnglish(text, name);
    if (!SAME.has(name)) expect(text).not.toBe(enm.get(name));
  });

  it("carries every value it is given", () => {
    const zh = UI.zh;
    expect(zh.warnings.badge(2, 3)).toContain("2");
    expect(zh.warnings.badge(2, 3)).toContain("3");
    expect(zh.diagram.waiting("Arduino Uno R3", "D9", "pin")).toContain("Arduino Uno R3 · D9");
    expect(zh.pinTable.freeOn("Arduino Uno R3", ["D2", "D3"])).toBe("Arduino Uno R3：D2、D3");
    expect(zh.diagram.wireAdded("甲", "乙")).toContain("从甲到乙");
    expect(zh.card.numberLabel("容量", "mAh")).toBe("容量（mAh）");
  });
});
