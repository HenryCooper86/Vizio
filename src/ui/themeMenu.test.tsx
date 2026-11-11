// The theme choice: an icon button in the desktop top bar that moves to the
// next choice at each press, and three rows inside More on a phone.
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
  it("sits in the top bar next to the language button, named for the current choice, and opens no menu", () => {
    app();
    const btn = bar().getByRole("button", { name: "Theme: Match system" });
    expect(btn).not.toHaveAttribute("aria-haspopup");
    expect(btn).toHaveAttribute("title", "Theme: Match system. Press for Light.");
    const lang = document.querySelector("[data-lang-btn]")!;
    expect(btn.nextElementSibling === lang || btn.nextElementSibling?.nextElementSibling === lang).toBe(true);
    fireEvent.click(btn);
    expect(screen.queryByRole("menu", { name: "Theme" })).toBeNull();
  });

  it("each press moves to the next choice, Light, Dark, Match system, and remembers it", () => {
    app();
    fireEvent.click(bar().getByRole("button", { name: "Theme: Match system" }));
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(localStorage.getItem(THEME_KEY)).toBe("light");
    fireEvent.click(bar().getByRole("button", { name: "Theme: Light" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
    fireEvent.click(bar().getByRole("button", { name: "Theme: Dark" }));
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(localStorage.getItem(THEME_KEY)).toBe("system");
    expect(bar().getByRole("button", { name: "Theme: Match system" })).toBeInTheDocument();
  });

  it("keeps focus on the button, so the keyboard can press again", () => {
    app();
    const btn = bar().getByRole("button", { name: "Theme: Match system" });
    btn.focus();
    fireEvent.click(btn);
    expect(bar().getByRole("button", { name: "Theme: Light" })).toHaveFocus();
  });

  it("is in Chinese, with no English left", () => {
    app("zh");
    const btn = bar().getByRole("button", { name: "主题：跟随系统" });
    expect(btn).toHaveAttribute("title", "主题：跟随系统。点按切换为浅色。");
    expect(strayEnglish(words(btn))).toEqual([]);
    fireEvent.click(btn);
    expect(strayEnglish(words(bar().getByRole("button", { name: "主题：浅色" })))).toEqual([]);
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
