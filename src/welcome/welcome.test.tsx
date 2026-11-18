// The overview page: its structure, the counts it states against the app's
// own data, its Chinese, and where its buttons go.

import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { RULE_ORDER } from "../checks/types";
import { LANG_KEY } from "../i18n/lang";
import { LangProvider } from "../i18n/LangProvider";
import { WELCOME } from "../i18n/welcome";
import { CATALOG } from "../parts/catalog";
import { ThemeProvider } from "../ui/ThemeProvider";
import { EDITOR_HREF, GUIDE_HREF, PARTS_HREF, Welcome } from "./Welcome";

beforeEach(() => localStorage.clear());

function show() {
  return render(
    <ThemeProvider>
      <LangProvider initial="en" title={{ en: WELCOME.en.docTitle, zh: WELCOME.zh.docTitle }}>
        <Welcome />
      </LangProvider>
    </ThemeProvider>,
  );
}

describe("the overview page", () => {
  it("has one main heading, the screenshot with its description, and a heading for every section", () => {
    show();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(WELCOME.en.title);
    expect(screen.getByRole("img", { name: WELCOME.en.shotAlt })).toBeInTheDocument();
    const h2 = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(h2).toEqual([WELCOME.en.checks.title, WELCOME.en.route.title, WELCOME.en.limits.title, WELCOME.en.close]);
  });

  it("states the app's own counts: twelve checks, and the catalog's number of parts", () => {
    expect(RULE_ORDER).toHaveLength(12);
    expect(WELCOME.en.checks.title).toMatch(/^Twelve /);
    expect(WELCOME.zh.checks.title).toMatch(/^十二/);
    const { container } = show();
    const first = container.querySelector("[data-route] li")!;
    expect(first).toHaveTextContent(`${CATALOG.length} parts with real pinouts`);
  });

  it("sends its buttons to the editor, the guide and the parts reference", () => {
    show();
    const main = screen.getByRole("main");
    for (const link of within(main).getAllByRole("link", { name: WELCOME.en.openEditor })) expect(link).toHaveAttribute("href", EDITOR_HREF);
    for (const link of within(main).getAllByRole("link", { name: WELCOME.en.readGuide })) expect(link).toHaveAttribute("href", GUIDE_HREF);
    expect(within(screen.getByRole("banner")).getByRole("link", { name: WELCOME.en.partsLink })).toHaveAttribute("href", PARTS_HREF);
  });

  it("switches to Chinese with one press, sets the title and remembers the choice", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: WELCOME.en.langSwitch }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(WELCOME.zh.title);
    expect(document.title).toBe(WELCOME.zh.docTitle);
    expect(localStorage.getItem(LANG_KEY)).toBe("zh");
  });

  it("says the same things in both languages: the same number of checks, steps and limits", () => {
    expect(WELCOME.zh.checks.cards).toHaveLength(WELCOME.en.checks.cards.length);
    expect(WELCOME.zh.route.steps(1)).toHaveLength(WELCOME.en.route.steps(1).length);
    expect(WELCOME.zh.limits.items).toHaveLength(WELCOME.en.limits.items.length);
  });

  it("shows everything without a script to reveal it: nothing is marked ready in a browser with no observer", () => {
    show();
    expect(document.documentElement.dataset.revealReady).toBeUndefined();
  });
});
