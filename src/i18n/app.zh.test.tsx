// The whole app in Chinese: no stray English across the main states, the
// language switch keeping the maker's work, and data names staying as typed.

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import App from "../App";
import { addPart } from "../design/commands";
import { builder } from "../checks/testing";
import { runChecks } from "../checks";
import { obstacleCar } from "../examples/obstacleCar";
import { setTestParts } from "../parts/catalog";
import { saveDesign, setLastOpened } from "../storage/store";
import { writeTutorial } from "../tutorial/memory";
import { RULE_FIXTURES } from "./checks/fixtures";
import { namesIn } from "./checks/messageTests";
import { LangProvider } from "./LangProvider";
import { DEFAULT_DESIGN_NAME, TUTORIAL_NAME } from "./names";
import { COMMUNITY_PARTS } from "../parts/community";
import { PART_TEXT_NAMES, strayEnglish } from "./testing";
import type { Design } from "../design/types";

beforeEach(() => localStorage.clear());
afterEach(() => setTestParts(null));

const noHash = { getHash: () => "", clearHash: () => {} };
const okStore = { saveDesign: () => ({ ok: true as const }) };
// Allowed leftovers: brand and product names, the product name, key names
// (Esc, Ctrl, Shift, as printed on keyboards), and the language switch's own
// label ("Language / 语言", bilingual on purpose so an English reader can find it).
// The community parts are their sharers' own words, like a maker's own parts: the dialog (in the page even while closed)
// shows each one's name, description, pin labels and credit as written.
const COMMUNITY_TEXT = COMMUNITY_PARTS.flatMap(({ part, by }) => [part.name, part.description ?? "", by, ...part.pins.map((p) => p.label)]).filter(Boolean);
const EXTRA = [...PART_TEXT_NAMES, ...COMMUNITY_TEXT, "Vizio", "Wokwi", "GitHub", "Esc", "Ctrl", "Shift", "Language"];

/**
 * Every text node (a space apart), plus every aria-label, title and placeholder.
 * A part box wraps its name over two lines or cuts it short
 * ("ultrasonic se…"), so its name lines are left out; the whole name is in the box's aria-label.
 */
function words(el: Element): string {
  const texts: string[] = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const text = walk.currentNode;
    const inBox = text.parentElement?.closest("[data-part]");
    if (inBox && (text.textContent?.endsWith("…") || text.parentElement?.getAttribute("font-weight") === "600")) continue;
    texts.push(text.textContent ?? "");
  }
  const attrs = [el, ...el.querySelectorAll("*")].flatMap((e) =>
    ["aria-label", "title", "placeholder"].map((a) => e.getAttribute(a)),
  );
  return [texts.join(" "), ...attrs].filter(Boolean).join(" | ");
}

const page = () => words(document.body);
const noEnglish = (where: string, extra: string[] = []) => {
  const stray = strayEnglish(page(), [...EXTRA, ...extra]);
  const text = page();
  const seen = [...new Set(stray)].map((w) => {
    const spots = [...text.matchAll(new RegExp(`(?<![A-Za-z])${w}`, "g"))].map((m) => m.index!);
    return `${w}: ${spots.map((at) => `...${text.slice(Math.max(0, at - 40), at + 40)}...`).join(" // ")}`;
  });
  expect(stray, `${where}: ${seen.slice(0, 2).join(" ## ")}`).toEqual([]);
};

function app(props: Parameters<typeof App>[0], lang: "zh" | "en" = "zh") {
  return render(
    <LangProvider initial={lang}>
      <App {...noHash} store={okStore} {...props} />
    </LangProvider>,
  );
}

/** Every string value anywhere inside `x`. */
function allStrings(x: unknown): string[] {
  if (typeof x === "string") return [x];
  if (Array.isArray(x)) return x.flatMap(allStrings);
  if (x && typeof x === "object") return Object.values(x).flatMap(allStrings);
  return [];
}

describe("the whole app in Chinese", () => {
  it("the example car, with each bottom tab open", async () => {
    app({ initial: obstacleCar("zh") });
    noEnglish("car");
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(5); // the car has a board: Console and 3D too
    for (const tab of tabs) {
      await userEvent.click(tab);
      noEnglish(`car, tab ${tab.textContent}`);
    }
  });

  it("the tutorial at each step 1 to 6 and the finish card", async () => {
    const b = builder();
    const states: Design[] = [];
    const snap = () => states.push({ ...b.design, name: TUTORIAL_NAME.zh });
    snap(); // step 1: nothing yet
    const uno = b.add("arduino-uno-r3");
    snap(); // step 2: the board
    const hc = b.add("hc-sr04");
    snap(); // step 3: the sensor
    b.wire([hc, "vcc"], [uno, "5v"]);
    snap(); // step 4
    b.wire([hc, "trig"], [uno, "d9"]);
    b.wire([hc, "echo"], [uno, "d10"]);
    snap(); // step 5: GND still open
    b.wire([hc, "gnd"], [uno, "gnd1"]);
    snap(); // step 6: no warnings
    expect(states).toHaveLength(6);
    for (const [i, d] of states.entries()) {
      localStorage.clear();
      saveDesign(d);
      setLastOpened(d.id);
      writeTutorial({ answer: "started", running: d.id });
      const { unmount } = app({});
      const card = screen.getByRole("region", { name: "教程" });
      expect(card.textContent, `step ${i + 1}`).toContain(`第 ${i + 1} 步，共 6 步`);
      noEnglish(`tutorial step ${i + 1}`);
      if (i === 5) {
        await userEvent.click(within(card).getByRole("button", { name: "下一步" }));
        expect(screen.getByRole("region", { name: "教程" }).textContent).toContain("完成了");
        noEnglish("tutorial finish card");
      }
      unmount();
    }
  });

  it("the offer, before the tutorial starts", async () => {
    app({});
    await screen.findByRole("region", { name: "教程" });
    noEnglish("offer");
  });

  for (const f of RULE_FIXTURES) {
    it(`warnings open and each selected: ${f.rule}, ${f.name}`, async () => {
      setTestParts(f.testParts ?? null);
      const d = f.build();
      const names = namesIn(d, "zh");
      // Test parts have no Chinese text: every string in them stays as the test wrote it.
      const testNames = (f.testParts ?? []).flatMap((p) => allStrings(p));
      const extra = [...names.parts, ...names.labels, ...testNames];
      app({ initial: d });
      const count = runChecks(d, "zh").length;
      expect(count).toBeGreaterThan(0);
      await userEvent.click(document.querySelector(".warn-badge") as HTMLElement);
      const list = screen.getByRole("region", { name: "警告" });
      noEnglish("list open", extra);
      // Each row is a warning's button, with its Learn more link and its Ask the assistant button beside it.
      const items = within(list).getAllByRole("button").filter((b) => b.classList.contains("warn-item"));
      expect(items).toHaveLength(count);
      expect(list.querySelectorAll("[data-ask-assistant]")).toHaveLength(count);
      for (const item of items) {
        await userEvent.click(item);
        noEnglish("a warning selected", extra);
      }
    });
  }
});

describe("switching language mid-edit", () => {
  it("keeps the design, undo history, selection and pending wire, and re-renders the warnings", async () => {
    // The car plus a lone sensor, which raises an unfinished to-do the switch must re-word.
    const car = addPart(obstacleCar("zh"), "hc-sr04", { x: 900, y: 900 }).design;
    const driver = car.parts.find((p) => p.type === "l298n")!.id;
    const todo = (lang: "en" | "zh") =>
      runChecks(car, lang).find((w) => w.rule === "unfinished" && w.what.includes("HC-SR04"))!.what;
    expect(todo("en")).not.toBe(todo("zh"));
    const { container } = app({ initial: car });
    const wires = () => container.querySelectorAll("[data-wire]").length;
    const before = wires();
    const pinBtn = (name: string) => screen.getByRole("button", { name });
    const user = userEvent.setup();

    // A change: one keyboard-made wire.
    act(() => pinBtn("Arduino Uno R3 的引脚 D9").focus());
    await user.keyboard("{Enter}");
    act(() => pinBtn("L298N motor driver 的引脚 ENA").focus());
    await user.keyboard(" ");
    expect(wires()).toBe(before + 1);

    // A selected part, then a pending wire.
    const body = container.querySelector(`[data-part="${driver}"] [data-body]`)!;
    fireEvent.pointerDown(body, { clientX: 300, clientY: 300, pointerId: 1, button: 0, isPrimary: true });
    fireEvent.pointerUp(body, { clientX: 300, clientY: 300, pointerId: 1, button: 0, isPrimary: true });
    expect(document.querySelector(".selection-card")).not.toBeNull();
    act(() => pinBtn("Arduino Uno R3 的引脚 D2").focus());
    await user.keyboard("{Enter}");
    const announce = () => document.querySelector("[data-announce]")!.textContent;
    expect(announce()).toContain("选择另一个引脚");
    const hasSelection = !!document.querySelector(".selection-card");
    expect(hasSelection).toBe(true);
    expect(document.querySelectorAll("[data-pending]")).toHaveLength(1);

    const group = screen.getByRole("banner"); // the one language button is named for the language it switches to
    await user.click(within(group).getByRole("button", { name: "EN" }));
    expect(document.documentElement.lang).toBe("en");
    expect(wires()).toBe(before + 1);
    expect(screen.getByRole("button", { name: "Undo" })).toBeEnabled();
    expect(!!document.querySelector(".selection-card")).toBe(hasSelection);
    expect(document.querySelectorAll("[data-pending]")).toHaveLength(1);
    // The warnings re-render in English: a count in the badge, and the to-do worded as runChecks(d, "en") has it.
    const badge = () => document.querySelector(".warn-badge") as HTMLElement;
    expect(badge().textContent).toMatch(/\d/);
    expect(badge().textContent).not.toMatch(/[一-鿿]/);
    await user.click(badge());
    const listEn = screen.getByRole("region", { name: "Warnings" });
    expect(within(listEn).getByText(todo("en"))).toBeInTheDocument();
    expect(listEn.textContent).not.toMatch(/[一-鿿]/);
    await user.click(badge());

    await user.click(within(screen.getByRole("banner")).getByRole("button", { name: "中文" }));
    expect(document.documentElement.lang).toBe("zh-CN");
    expect(wires()).toBe(before + 1);
    expect(screen.getByRole("button", { name: "撤销" })).toBeEnabled();
    expect(badge().textContent).toMatch(/\d/);
    await user.click(badge());
    const listZh = screen.getByRole("region", { name: "警告" });
    expect(within(listZh).getByText(todo("zh"))).toBeInTheDocument();
    expect(strayEnglish(listZh.textContent!, [...EXTRA, ...namesIn(car).parts, ...namesIn(car, "zh").labels])).toEqual([]);
    await user.click(badge());
    expect(!!document.querySelector(".selection-card")).toBe(hasSelection);
    expect(document.querySelectorAll("[data-pending]")).toHaveLength(1);
    // The pending wire still finishes, and undo takes each wire back one step at a time.
    act(() => pinBtn("L298N motor driver 的引脚 IN3").focus());
    await user.keyboard(" ");
    expect(wires()).toBe(before + 2);
    await user.click(screen.getByRole("button", { name: "撤销" }));
    expect(wires()).toBe(before + 1);
    await user.click(screen.getByRole("button", { name: "撤销" }));
    expect(wires()).toBe(before);
  });
});

describe("a design created in Chinese, then viewed in English", () => {
  it("keeps its name and shows every other string in English", async () => {
    app({});
    // First visit in Chinese opens the example; make a new design to get the default name.
    await userEvent.click(screen.getByRole("button", { name: "设计" }));
    await userEvent.click(screen.getByRole("button", { name: "新建设计" }));
    const nameBox = screen.getByRole("textbox", { name: "设计名称" });
    expect(nameBox).toHaveValue(DEFAULT_DESIGN_NAME.zh);
    expect(DEFAULT_DESIGN_NAME.zh).toBe("未命名机器人");
    await userEvent.click(within(screen.getByRole("banner")).getByRole("button", { name: "EN" }));
    expect(screen.getByRole("textbox", { name: "Design name" })).toHaveValue("未命名机器人");
    // Everything but that name is English: no Chinese left outside the name box.
    // (the name box, the designs-list entry, and the switch's own 中文 / 语言 are left out by element).
    const rest = document.body.cloneNode(true) as HTMLElement;
    rest.querySelectorAll('input[aria-label="Design name"], [data-lang-btn], [role="dialog"]').forEach((e) => e.remove());
    expect(words(rest)).not.toMatch(/[一-鿿]/);
  });
});
