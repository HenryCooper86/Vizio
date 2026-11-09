// The theme choice: an icon button with a three-row menu in the desktop top
// bar, and the same three rows inside More on a phone.
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { obstacleCar } from "../examples/obstacleCar";
import { LangProvider } from "../i18n/LangProvider";
import { strayEnglish } from "../i18n/testing";
import { THEME_KEY } from "./theme";
import { ThemeProvider } from "./ThemeProvider";
import { NARROW } from "./useMedia";

afterEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  vi.unstubAllGlobals();
});

const noHash = { getHash: () => "", clearHash: vi.fn() };
const store = { saveDesign: () => ({ ok: true as const }) };

function app(lang: "en" | "zh" = "en") {
  return render(
    <ThemeProvider>
      <LangProvider initial={lang}>
        <App initial={obstacleCar(lang)} store={store} {...noHash} />
      </LangProvider>
    </ThemeProvider>,
  );
}

function stubNarrow() {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === NARROW,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

/** Visible text plus every aria-label and title inside `el` (and on it). */
function words(el: Element): string {
  const attrs = [el, ...el.querySelectorAll("*")].flatMap((e) => [e.getAttribute("aria-label"), e.getAttribute("title")]);
  return [el.textContent, ...attrs].filter(Boolean).join(" | ");
}

const bar = () => within(screen.getByRole("banner"));
const radios = (menu: HTMLElement) => within(menu).getAllByRole("menuitemradio");
const checked = (menu: HTMLElement) => radios(menu).filter((r) => r.getAttribute("aria-checked") === "true");

describe("desktop theme button", () => {
  it("sits in the top bar next to the language group, named for the current choice", () => {
    app();
    const btn = bar().getByRole("button", { name: "Theme: Match system" });
    expect(btn).toHaveAttribute("aria-haspopup", "menu");
    expect(btn).toHaveAttribute("aria-expanded", "false");
    // Beside the language group.
    const lang = bar().getByRole("group", { name: "Language / 语言" });
    const siblings = [...lang.parentElement!.children];
    const at = siblings.indexOf(lang);
    expect([siblings[at - 1], siblings[at + 1]].some((s) => s?.contains(btn))).toBe(true);
  });

  it("opens a menu of three radio rows with exactly one checked", () => {
    app();
    fireEvent.click(bar().getByRole("button", { name: "Theme: Match system" }));
    const menu = screen.getByRole("menu", { name: "Theme" });
    expect(radios(menu).map((r) => r.textContent)).toEqual(["Light", "Dark", "Match system"]);
    expect(checked(menu).map((r) => r.textContent)).toEqual(["Match system"]);
  });

  it("choosing Dark sets the theme, remembers it and closes the menu", () => {
    app();
    fireEvent.click(bar().getByRole("button", { name: "Theme: Match system" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Dark" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
    expect(screen.queryByRole("menu", { name: "Theme" })).toBeNull();
    const btn = bar().getByRole("button", { name: "Theme: Dark" });
    expect(btn).toHaveFocus();
    fireEvent.click(btn);
    expect(checked(screen.getByRole("menu", { name: "Theme" })).map((r) => r.textContent)).toEqual(["Dark"]);
  });

  it("Escape closes the menu and returns focus to the button", () => {
    app();
    const btn = bar().getByRole("button", { name: "Theme: Match system" });
    fireEvent.click(btn);
    const menu = screen.getByRole("menu", { name: "Theme" });
    expect(menu.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("menu", { name: "Theme" })).toBeNull();
    expect(btn).toHaveFocus();
  });

  it("ArrowDown, ArrowUp, Home and End move focus between the rows", () => {
    app();
    fireEvent.click(bar().getByRole("button", { name: "Theme: Match system" }));
    const rows = radios(screen.getByRole("menu", { name: "Theme" }));
    expect(rows[2]).toHaveFocus();
    fireEvent.keyDown(rows[2]!, { key: "ArrowDown" });
    expect(rows[0]).toHaveFocus();
    fireEvent.keyDown(rows[0]!, { key: "ArrowUp" });
    expect(rows[2]).toHaveFocus();
    fireEvent.keyDown(rows[2]!, { key: "Home" });
    expect(rows[0]).toHaveFocus();
    fireEvent.keyDown(rows[0]!, { key: "End" });
    expect(rows[2]).toHaveFocus();
  });

  it("a click outside closes the menu", () => {
    app();
    fireEvent.click(bar().getByRole("button", { name: "Theme: Match system" }));
    expect(screen.getByRole("menu", { name: "Theme" })).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu", { name: "Theme" })).toBeNull();
  });

  it("is in Chinese, with no English left", () => {
    app("zh");
    const btn = bar().getByRole("button", { name: "主题：跟随系统" });
    fireEvent.click(btn);
    const menu = screen.getByRole("menu", { name: "主题" });
    expect(radios(menu).map((r) => r.textContent)).toEqual(["浅色", "深色", "跟随系统"]);
    expect(strayEnglish(words(btn))).toEqual([]);
    expect(strayEnglish(words(menu))).toEqual([]);
  });
});

describe("phone: Theme in More", () => {
  it("More holds a Theme group with the same three rows", () => {
    stubNarrow();
    app();
    expect(bar().queryByRole("button", { name: /^Theme/ })).toBeNull();
    fireEvent.click(bar().getByRole("button", { name: "More" }));
    const more = screen.getByRole("menu", { name: "More" });
    const group = within(more).getByRole("group", { name: "Theme" });
    expect(radios(group).map((r) => r.textContent)).toEqual(["Light", "Dark", "Match system"]);
    expect(checked(group).map((r) => r.textContent)).toEqual(["Match system"]);
  });

  it("choosing Dark in More sets the theme and closes More", () => {
    stubNarrow();
    app();
    fireEvent.click(bar().getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Dark" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(screen.queryByRole("menu", { name: "More" })).toBeNull();
    fireEvent.click(bar().getByRole("button", { name: "More" }));
    expect(checked(screen.getByRole("group", { name: "Theme" })).map((r) => r.textContent)).toEqual(["Dark"]);
  });

  it("returns focus to More after a pick", () => {
    stubNarrow();
    app();
    const more = bar().getByRole("button", { name: "More" });
    fireEvent.click(more);
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Dark" }));
    expect(more).toHaveFocus();
  });

  it("is in Chinese, with no English left", () => {
    stubNarrow();
    app("zh");
    fireEvent.click(bar().getByRole("button", { name: "更多" }));
    const group = within(screen.getByRole("menu", { name: "更多" })).getByRole("group", { name: "主题" });
    expect(radios(group).map((r) => r.textContent)).toEqual(["浅色", "深色", "跟随系统"]);
    expect(strayEnglish(words(group))).toEqual([]);
  });
});
