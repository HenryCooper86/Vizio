// The user guide: its structure, the lists it generates from the app's data,
// the claims it makes about the first wiring, its Chinese, and its theme and
// language buttons (the app's own stored choices).

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { readyParts } from "../checks/ready";
import { SHORT_RUNTIME_MIN } from "../checks/rules/shortRuntime";
import { builder } from "../checks/testing";
import { RULE_ORDER } from "../checks/types";
import { EXAMPLES } from "../examples";
import { RULE_FIXTURES } from "../i18n/checks/fixtures";
import { exampleText } from "../i18n/examples";
import { GUIDE } from "../i18n/guide";
import { LANG_KEY, type Lang } from "../i18n/lang";
import { LangProvider } from "../i18n/LangProvider";
import { PART_TEXT_NAMES, strayEnglish } from "../i18n/testing";
import { tutorialListText } from "../i18n/tutorial";
import { UI } from "../i18n/ui";
import { CATALOG, setTestParts } from "../parts/catalog";
import { FIRST_WIRING, TUTORIALS } from "../tutorial/defs";
import { CATEGORY_ORDER } from "../ui/Library";
import { THEME_KEY } from "../ui/theme";
import { ThemeProvider } from "../ui/ThemeProvider";
import { EDITOR_HREF, Guide } from "./Guide";
import { RULE_KIND, SECTION_IDS, TOOL_IDS, checkAnchor } from "./ids";

beforeEach(() => localStorage.clear());
afterEach(() => setTestParts(null));

function page(lang: Lang = "en") {
  return render(
    <ThemeProvider>
      <LangProvider initial={lang} title={{ en: GUIDE.en.docTitle, zh: GUIDE.zh.docTitle }}>
        <Guide />
      </LangProvider>
    </ThemeProvider>,
  );
}

const section = (id: string) => document.getElementById(id)!;

describe.each(["en", "zh"] as const)("the guide in %s", (lang) => {
  const g = GUIDE[lang];

  it("has one h1, an h2 per section in order, and a named section list", () => {
    page(lang);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(g.title);
    const h2 = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(h2).toEqual(SECTION_IDS.map((id) => g.sections[id]));
    expect(screen.getByRole("navigation", { name: g.navLabel })).toBeInTheDocument();
    expect(document.title).toBe(g.docTitle);
  });

  it("links every section from the list, and every id on the page is unique", async () => {
    page(lang);
    await waitFor(() => expect(document.querySelector("[data-examples]")).not.toBeNull());
    const nav = screen.getByRole("navigation", { name: g.navLabel });
    const targets = within(nav)
      .getAllByRole("link")
      .map((a) => a.getAttribute("href"));
    expect(targets).toEqual(SECTION_IDS.map((id) => `#${id}`));
    for (const id of SECTION_IDS) expect(section(id).tagName).toBe("SECTION");
    const ids = [...document.querySelectorAll("[id]")].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
    // Every in-page link goes somewhere.
    for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')) {
      expect(document.getElementById(a.getAttribute("href")!.slice(1)), a.getAttribute("href")!).not.toBeNull();
    }
  });

  it("lists every catalog part once, under its category, with its glyph", () => {
    page(lang);
    const parts = section("parts");
    const listed = [...parts.querySelectorAll("[data-part-type]")].map((el) => el.getAttribute("data-part-type"));
    expect(listed).toHaveLength(CATALOG.length);
    expect(new Set(listed).size).toBe(CATALOG.length);
    for (const c of CATEGORY_ORDER) {
      const group = parts.querySelector(`[data-category="${c}"]`)!;
      const ids = [...group.querySelectorAll("[data-part-type]")].map((el) => el.getAttribute("data-part-type"));
      expect(ids).toEqual(CATALOG.filter((p) => p.category === c).map((p) => p.id));
    }
    for (const p of CATALOG) {
      const row = parts.querySelector(`[data-part-type="${p.id}"]`)!;
      expect(row.textContent).toContain(p.name);
      expect(row.querySelector("[data-part-icon]")).not.toBeNull();
    }
  });

  it("lists the twelve rules, each once, in the warnings' order", () => {
    page(lang);
    const rules = [...section("warnings").querySelectorAll("[data-rule]")].map((el) => el.getAttribute("data-rule"));
    expect(rules).toEqual([...RULE_ORDER]);
  });

  it("gives each check's row exactly one anchor, derived from its rule", () => {
    page(lang);
    for (const rule of RULE_ORDER) {
      const rows = document.querySelectorAll(`[id="${checkAnchor(rule)}"]`);
      expect(rows).toHaveLength(1);
      expect(rows[0].getAttribute("data-rule")).toBe(rule);
    }
  });

  it("lists every example and every tutorial", async () => {
    page(lang);
    await waitFor(() => expect(document.querySelector("[data-examples]")).not.toBeNull());
    const examples = [...document.querySelectorAll("[data-example]")];
    expect(examples.map((el) => el.getAttribute("data-example"))).toEqual(EXAMPLES.map((e) => e.id));
    for (const [i, e] of EXAMPLES.entries()) expect(examples[i].textContent).toContain(exampleText(lang, e.id).title);
    const tutorials = [...document.querySelectorAll("[data-tutorial]")];
    expect(tutorials.map((el) => el.getAttribute("data-tutorial"))).toEqual(TUTORIALS.map((t) => t.id));
    for (const [i, t] of TUTORIALS.entries()) expect(tutorials[i].textContent).toContain(tutorialListText(lang, t.id).title);
  });

  it("names the top bar's controls and the Export menu's items as the app does", () => {
    page(lang);
    const ui = UI[lang];
    const tools = [...section("toolbar").querySelectorAll("[data-row]")];
    expect(tools.map((el) => el.getAttribute("data-row"))).toEqual([...TOOL_IDS]);
    expect(section("toolbar").textContent).toContain(ui.topBar.showFlow);
    const exportRows = [...section("save-share-export").querySelectorAll("[data-row]")]
      .map((el) => el.querySelector("dt")!.textContent)
      .slice(3);
    const { export: _menu, ...items } = ui.exportMenu;
    expect(exportRows).toEqual(Object.values(items));
  });

  it('points "Open editor" at the app', () => {
    page(lang);
    const links = screen.getAllByRole("link", { name: g.openEditor });
    expect(links.length).toBeGreaterThan(0);
    for (const a of links) expect(a.getAttribute("href")).toBe(EDITOR_HREF);
    expect(EDITOR_HREF).toBe("app");
  });
});

describe("the guide's Chinese", () => {
  // Brand and product names, key caps as printed, code a maker types, and the
  // bilingual language label: as the app's own Chinese tests allow them.
  const EXTRA = [
    ...PART_TEXT_NAMES, "Vizio Lab", "Vizio", "Lab", "Docker", "Linux", "Mac", "Arduino", "MicroPython", "Python",
    "Hobot.GPIO", "gpiozero", "Wokwi", "diagram.json", "KiCad", "kicad", "sch", "Pico", "Chrome", "Edge", "main.py", "main", "py", "help", "Language", "Ctrl", "Shift", "Esc", "Enter", "Tab", "Home", "End", "Page", "Down", "Delete", "Backspace",
  ];

  function words(el: Element): string {
    const texts: string[] = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) texts.push(walk.currentNode.textContent ?? "");
    const attrs = [el, ...el.querySelectorAll("*")].flatMap((e) => ["aria-label", "title", "placeholder"].map((a) => e.getAttribute(a)));
    return [texts.join(" "), ...attrs].filter(Boolean).join(" | ");
  }

  it("has no stray English", async () => {
    page("zh");
    await waitFor(() => expect(document.querySelector("[data-examples]")).not.toBeNull());
    const text = words(document.body);
    const stray = strayEnglish(text, EXTRA);
    const where = [...new Set(stray)].slice(0, 3).map((w) => {
      const at = text.search(new RegExp(`(?<![A-Za-z])${w}`));
      return `${w}: ...${text.slice(Math.max(0, at - 40), at + 40)}...`;
    });
    expect(stray, where.join(" ## ")).toEqual([]);
  });
});

describe("the guide's header buttons", () => {
  it("the theme button moves through Light, Dark and Match system, stored as the app stores it", () => {
    page("en");
    const btn = () => document.querySelector<HTMLButtonElement>("[data-theme-btn]")!;
    expect(btn().getAttribute("aria-label")).toBe(UI.en.topBar.themeButton(UI.en.topBar.themeChoices.system));
    fireEvent.click(btn());
    expect(localStorage.getItem(THEME_KEY)).toBe("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    fireEvent.click(btn());
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    fireEvent.click(btn());
    expect(localStorage.getItem(THEME_KEY)).toBe("system");
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it("the language button switches the guide and the stored language, and is named in the other language", () => {
    page("en");
    const btn = () => document.querySelector<HTMLButtonElement>("[data-lang-btn]")!;
    expect(btn().textContent).toBe("中文");
    expect(btn().getAttribute("lang")).toBe("zh-CN");
    act(() => btn().click());
    expect(localStorage.getItem(LANG_KEY)).toBe("zh");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(GUIDE.zh.title);
    expect(document.documentElement.lang).toBe("zh-CN");
    expect(document.title).toBe(GUIDE.zh.docTitle);
    expect(btn().textContent).toBe("EN");
    act(() => btn().click());
    expect(localStorage.getItem(LANG_KEY)).toBe("en");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(GUIDE.en.title);
  });

  it("starts in the language the app stored", () => {
    localStorage.setItem(LANG_KEY, "zh");
    render(
      <LangProvider>
        <Guide />
      </LangProvider>,
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(GUIDE.zh.title);
  });
});

describe("what the guide says is true", () => {
  it("each rule's kind is what the rule returns for the warning fixtures", () => {
    const seen = new Map<string, Set<string>>();
    for (const f of RULE_FIXTURES) {
      setTestParts(f.testParts ?? null);
      for (const w of runChecks(f.build()).filter((x) => x.rule === f.rule)) {
        if (!seen.has(w.rule)) seen.set(w.rule, new Set());
        seen.get(w.rule)!.add(w.severity);
      }
      setTestParts(null);
    }
    for (const rule of RULE_ORDER) {
      const kind = RULE_KIND[rule];
      const allowed = kind === "both" ? ["problem", "todo"] : [kind];
      expect([...(seen.get(rule) ?? [])].sort(), rule).toEqual(allowed.sort());
    }
  });

  it("the first wiring: one thing to finish before GND, then no warnings and both parts ready", () => {
    const b = builder();
    const ids: Record<string, string> = {};
    for (const [key, type] of Object.entries(FIRST_WIRING.parts)) ids[key] = b.add(type);
    b.wire([ids.sensor, "vcc"], [ids.board, "5v"]);
    b.wire([ids.sensor, "trig"], [ids.board, "d9"]);
    b.wire([ids.sensor, "echo"], [ids.board, "d10"]);
    const before = runChecks(b.design);
    expect(before.map((w) => w.severity)).toEqual(["todo"]);
    expect(UI.en.warnings.badge(0, before.length)).toBe("1 to finish");
    b.wire([ids.sensor, "gnd"], [ids.board, "gnd1"]);
    const after = runChecks(b.design);
    expect(after).toEqual([]);
    expect([...readyParts(b.design, after)].sort()).toEqual(Object.values(ids).sort());
  });

  it("a short battery life is under half an hour", () => {
    expect(SHORT_RUNTIME_MIN).toBe(30);
    expect(GUIDE.en.warnings.rules["short-runtime"].what).toContain("half an hour");
  });
});
