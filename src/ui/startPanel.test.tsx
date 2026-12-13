// The start panel on an empty design: three ways to begin and a link to the guide.

import { CHALLENGE_LEAD } from "../i18n/challengesLead";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import App from "../App";
import { newDesign } from "../design/schema";
import { LangProvider } from "../i18n/LangProvider";
import { strayEnglish } from "../i18n/testing";
import { UI } from "../i18n/ui";
import { setTestParts } from "../parts/catalog";
import { encodeShare } from "../share/share";
import { saveDesign, setLastOpened } from "../storage/store";
import { writeTutorial } from "../tutorial/memory";

beforeEach(() => localStorage.clear());
afterEach(() => setTestParts(null));

const noHash = { getHash: () => "", clearHash: () => {} };
const okStore = { saveDesign: () => ({ ok: true as const }) };

function app(lang: "en" | "zh" = "en", props: Partial<Parameters<typeof App>[0]> = {}) {
  return render(
    <LangProvider initial={lang}>
      <App {...noHash} store={okStore} {...props} />
    </LangProvider>,
  );
}

function openEmpty() {
  const d = newDesign("Empty");
  saveDesign(d);
  setLastOpened(d.id);
  writeTutorial({ answer: "dismissed" }); // the first-visit offer is answered
  return d;
}

describe("the start panel", () => {
  it("shows for an empty editable design, with its buttons in Tab order and a guide link", async () => {
    openEmpty();
    app();
    const panel = screen.getByRole("region", { name: UI.en.start.title });
    const buttons = [...panel.querySelectorAll("button")].map((b) => b.textContent);
    expect(buttons).toEqual([UI.en.start.board, UI.en.start.example, UI.en.start.tutorial, CHALLENGE_LEAD.en.startButton]);
    const link = screen.getByRole("link", { name: UI.en.start.guideLink });
    expect(link).toHaveAttribute("href", "guide.html");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });

  it("goes as soon as a part is added", async () => {
    openEmpty();
    app();
    expect(screen.queryByRole("region", { name: UI.en.start.title })).not.toBeNull();
    await userEvent.click(document.querySelector('[data-part-type="arduino-uno-r3"]')!);
    expect(screen.queryByRole("region", { name: UI.en.start.title })).toBeNull();
  });

  it("is not shown for a read-only design", async () => {
    const url = await encodeShare(newDesign("Shared"), "http://x/");
    const hash = url.slice(url.indexOf("#"));
    render(
      <LangProvider initial="en">
        <App getHash={() => hash} clearHash={() => {}} />
      </LangProvider>,
    );
    await screen.findByText(/read-only|Viewing/i);
    expect(screen.queryByRole("region", { name: UI.en.start.title })).toBeNull();
  });

  it("is not shown while a tutorial runs", () => {
    const d = openEmpty();
    writeTutorial({ answer: "started", running: d.id });
    app();
    expect(screen.getByRole("region", { name: "Tutorial" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: UI.en.start.title })).toBeNull();
  });

  it("Pick a board opens the parts drawer where the library is a drawer", async () => {
    openEmpty();
    app();
    await userEvent.click(screen.getByRole("button", { name: UI.en.start.board }));
    expect(document.querySelector(".library")).toHaveClass("is-open");
  });

  it("Pick a board focuses the library's search where the library is always visible", async () => {
    openEmpty();
    app();
    // The Parts button is hidden at wide widths; jsdom has no stylesheet, so hide it by hand.
    (screen.getByRole("button", { name: "Parts" }) as HTMLElement).style.display = "none";
    window.dispatchEvent(new Event("resize"));
    await userEvent.click(screen.getByRole("button", { name: UI.en.start.board }));
    expect(screen.getByRole("searchbox", { name: UI.en.library.search })).toHaveFocus();
  });

  it("Open an example opens the Examples gallery", async () => {
    openEmpty();
    app();
    await userEvent.click(screen.getByRole("button", { name: UI.en.start.example }));
    expect(screen.getByRole("dialog", { name: UI.en.topBar.examples })).toBeInTheDocument();
  });

  it("Take the tutorial opens the tutorials list", async () => {
    openEmpty();
    app();
    await userEvent.click(screen.getByRole("button", { name: UI.en.start.tutorial }));
    expect(document.querySelector(".tutorials-dialog")).toHaveAttribute("open");
  });

  it("is in Chinese, with no stray English", () => {
    openEmpty();
    app("zh");
    const panel = screen.getByRole("region", { name: UI.zh.start.title });
    expect(panel.textContent).toContain(UI.zh.start.board);
    expect(strayEnglish(panel.textContent ?? "")).toEqual([]);
  });
});
