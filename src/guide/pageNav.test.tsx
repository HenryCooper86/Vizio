// The reference pages' "On this page" list can be put away in a wide window (R174).

import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GUIDE } from "../i18n/guide";
import { LangProvider } from "../i18n/LangProvider";
import { STAGE } from "../i18n/stage";
import { ThemeProvider } from "../ui/ThemeProvider";
import { NARROW } from "../ui/useMedia";
import { Guide } from "./Guide";

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

const page = (lang: "en" | "zh" = "en") =>
  render(
    <ThemeProvider>
      <LangProvider initial={lang}>
        <Guide />
      </LangProvider>
    </ThemeProvider>,
  );
const nav = () => screen.getByRole("navigation", { name: GUIDE.en.navLabel });
const layout = () => document.querySelector(".guide-layout")!;

describe("the section list", () => {
  it("is put away by its button, which then brings it back, with focus following", () => {
    page();
    expect(nav().querySelectorAll("a").length).toBeGreaterThan(5);
    fireEvent.click(screen.getByRole("button", { name: STAGE.en.pageNav.hide }));
    expect(layout()).toHaveClass("is-nav-hidden");
    expect(nav().querySelectorAll("a")).toHaveLength(0);
    const show = screen.getByRole("button", { name: STAGE.en.pageNav.show });
    expect(show).toHaveFocus();
    expect(show).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(show);
    expect(layout()).not.toHaveClass("is-nav-hidden");
    expect(nav().querySelectorAll("a").length).toBeGreaterThan(5);
    expect(screen.getByRole("button", { name: STAGE.en.pageNav.hide })).toHaveFocus();
  });

  it("is remembered, for both pages", () => {
    page();
    fireEvent.click(screen.getByRole("button", { name: STAGE.en.pageNav.hide }));
    expect(localStorage.getItem("vizio-maker-v1:page-nav-hidden")).toBe("on");
  });

  it("opens put away when it was left so", () => {
    localStorage.setItem("vizio-maker-v1:page-nav-hidden", "on");
    page();
    expect(layout()).toHaveClass("is-nav-hidden");
  });

  it("stays a fold in a narrow window, whatever was chosen", () => {
    localStorage.setItem("vizio-maker-v1:page-nav-hidden", "on");
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === NARROW, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
    page();
    expect(layout()).not.toHaveClass("is-nav-hidden");
    expect(nav().querySelector("details")).not.toBeNull();
    expect(screen.queryByRole("button", { name: STAGE.en.pageNav.show })).toBeNull();
  });

  it("names its button in Chinese", () => {
    page("zh");
    expect(screen.getByRole("button", { name: STAGE.zh.pageNav.hide })).toBeInTheDocument();
  });
});
