import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newDesign } from "../design/schema";
import { BottomPanel } from "./BottomPanel";

const KEY = "vizio-maker-v1:panel";
const HEIGHT = "vizio-maker-v1:panel-height";

type Extra = Partial<React.ComponentProps<typeof BottomPanel>>;
const panel = (extra: Extra = {}) => (
  <BottomPanel
    design={newDesign("x")}
    selection={null}
    readOnly={false}
    currency="usd"
    onCurrency={() => {}}
    onSelect={() => {}}
    onApply={() => {}}
    {...extra}
  />
);
const withConsole = (extra: Extra = {}) =>
  panel({ hasConsole: true, console: <p>console body</p>, ...extra });
const tab = (name: string) => screen.getByRole("tab", { name });
const selected = () =>
  screen
    .getAllByRole("tab")
    .find((t) => t.getAttribute("aria-selected") === "true")?.textContent;

beforeEach(() => {
  localStorage.clear();
  Object.defineProperty(window, "innerHeight", {
    value: 1000,
    configurable: true,
    writable: true,
  });
});
afterEach(cleanup);

describe("the bottom panel", () => {
  it("lists three tabs without a board and four with one (five with the 3D view)", () => {
    const r = render(panel());
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Pin table",
      "Parts list",
      "Power",
    ]);
    expect(screen.queryByText("console body")).toBeNull();
    r.unmount();
    render(withConsole());
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Pin table",
      "Parts list",
      "Power",
      "Console",
    ]);
  });

  it("switches tabs by click and keeps the console mounted, hidden", async () => {
    render(withConsole());
    expect(selected()).toBe("Pin table");
    expect(screen.getByText("console body")).not.toBeVisible();
    await userEvent.click(tab("Console"));
    expect(screen.getByText("console body")).toBeVisible();
    expect(
      screen.getByRole("tabpanel", { name: "Console" }),
    ).toBeInTheDocument();
    await userEvent.click(tab("Power"));
    expect(screen.getByText("console body")).not.toBeVisible();
    expect(screen.getByRole("tabpanel", { name: "Power" })).toBeInTheDocument();
  });

  it("arrow keys, Home and End move focus only; Enter or Space selects", async () => {
    render(withConsole());
    tab("Pin table").focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(tab("Parts list")).toHaveFocus();
    expect(tab("Parts list")).toHaveAttribute("tabindex", "0");
    expect(tab("Pin table")).toHaveAttribute("tabindex", "-1");
    expect(selected()).toBe("Pin table");
    await userEvent.keyboard("{End}");
    expect(tab("Console")).toHaveFocus();
    expect(selected()).toBe("Pin table");
    expect(screen.getByText("console body")).not.toBeVisible();
    await userEvent.keyboard("{ArrowRight}");
    expect(tab("Pin table")).toHaveFocus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(tab("Console")).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(selected()).toBe("Console");
    await userEvent.keyboard("{Home}");
    expect(tab("Pin table")).toHaveFocus();
    expect(selected()).toBe("Console");
    await userEvent.keyboard(" ");
    expect(selected()).toBe("Pin table");
  });

  it("collapses to the tab bar, remembers it, and a tab click expands", async () => {
    const r = render(panel());
    const btn = screen.getByRole("button", { name: "Collapse panel" });
    expect(btn).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(btn);
    expect(
      screen.getByRole("button", { name: "Expand panel" }),
    ).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("tabpanel")).toBeNull();
    expect(screen.queryByRole("separator")).toBeNull();
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({
      tab: "pins",
      collapsed: true,
    });
    r.unmount();
    render(panel());
    expect(screen.queryByRole("tabpanel")).toBeNull();
    await userEvent.click(tab("Power"));
    expect(screen.getByRole("tabpanel", { name: "Power" })).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({
      tab: "power",
      collapsed: false,
    });
  });

  it("remembers the tab, and falls back to the pin table when the console is gone", async () => {
    const r = render(withConsole());
    await userEvent.click(tab("Console"));
    r.unmount();
    const again = render(withConsole());
    expect(selected()).toBe("Console");
    again.unmount();
    render(panel());
    expect(selected()).toBe("Pin table");
  });

  it("ignores unreadable stored state", () => {
    localStorage.setItem(KEY, "{nope");
    render(panel());
    expect(selected()).toBe("Pin table");
    cleanup();
    localStorage.setItem(
      KEY,
      JSON.stringify({ tab: "elsewhere", collapsed: true }),
    );
    render(panel());
    expect(selected()).toBe("Pin table");
    expect(screen.getByRole("tabpanel")).toBeInTheDocument();
  });

  it("reports when the Console tab is selected and expanded, and follows a request", async () => {
    const seen: boolean[] = [];
    const { rerender } = render(
      withConsole({ onConsoleActive: (a) => seen.push(a), consoleRequest: 0 }),
    );
    expect(seen.at(-1)).toBe(false);
    rerender(
      withConsole({ onConsoleActive: (a) => seen.push(a), consoleRequest: 1 }),
    );
    expect(selected()).toBe("Console");
    expect(seen.at(-1)).toBe(true);
    await userEvent.click(
      screen.getByRole("button", { name: "Collapse panel" }),
    );
    expect(seen.at(-1)).toBe(false);
    rerender(
      withConsole({ onConsoleActive: (a) => seen.push(a), consoleRequest: 2 }),
    );
    expect(seen.at(-1)).toBe(true);
    expect(
      screen.getByRole("button", { name: "Collapse panel" }),
    ).toBeInTheDocument();
    // A further press while the console shows collapses the panel: the button toggles.
    rerender(
      withConsole({ onConsoleActive: (a) => seen.push(a), consoleRequest: 3 }),
    );
    expect(seen.at(-1)).toBe(false);
    expect(
      screen.getByRole("button", { name: "Expand panel" }),
    ).toBeInTheDocument();
  });

  it("forgets a remembered Console tab when the board goes, so a new board doesn't reopen it", () => {
    localStorage.setItem(KEY, JSON.stringify({ tab: "console", collapsed: false }));
    const { rerender } = render(withConsole());
    expect(selected()).toBe("Console");
    rerender(panel({ hasConsole: false }));
    expect(selected()).toBe("Pin table");
    expect(JSON.parse(localStorage.getItem(KEY) ?? "{}").tab).toBe("pins");
    rerender(withConsole());
    expect(selected()).toBe("Pin table");
  });

  it("lists the 3D tab after Console, keeps its view mounted while hidden, and reports when it shows", async () => {
    const seen: boolean[] = [];
    render(withConsole({ hasSim3d: true, sim3d: <p>arm view</p>, onSim3dActive: (a) => seen.push(a) }));
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Pin table", "Parts list", "Power", "Console", "3D"]);
    expect(screen.getByText("arm view")).not.toBeVisible();
    await userEvent.click(tab("3D"));
    expect(screen.getByText("arm view")).toBeVisible();
    expect(screen.getByRole("tabpanel", { name: "3D" })).toBeInTheDocument();
    expect(screen.getByText("console body")).toBeVisible(); // beside the view (R160)
    expect(seen.at(-1)).toBe(true);
    await userEvent.click(tab("Console"));
    expect(screen.getByText("arm view")).not.toBeVisible();
    expect(seen.at(-1)).toBe(false);
    await userEvent.click(tab("3D"));
    await userEvent.click(screen.getByRole("button", { name: "Collapse panel" }));
    expect(seen.at(-1)).toBe(false);
  });

  it("the 3D tab's Larger view makes the panel its tallest and back, pressed while it is", async () => {
    localStorage.setItem(HEIGHT, "300");
    render(withConsole({ hasSim3d: true, sim3d: <p>arm view</p> }));
    expect(screen.queryByRole("button", { name: "Larger view" })).toBeNull();
    await userEvent.click(tab("3D"));
    const larger = screen.getByRole("button", { name: "Larger view" });
    const section = screen.getByRole("region", { name: /Pin table/ });
    expect(larger).toHaveAttribute("aria-pressed", "false");
    // A panel too short to show an arm opens the tab at 380 px (R160).
    expect(section).toHaveStyle({ height: "380px" });
    await userEvent.click(larger);
    expect(section).toHaveStyle({ height: "800px" });
    expect(larger).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(larger);
    expect(section).toHaveStyle({ height: "380px" });
  });

  it("with no height of the maker's own, the 3D tab opens at 55% of the window, leaves it when the tab is left, and a drag makes the height theirs (R193)", async () => {
    localStorage.removeItem(HEIGHT);
    render(withConsole({ hasSim3d: true, sim3d: <p>arm view</p> }));
    const section = screen.getByRole("region", { name: /Pin table/ });
    expect(section).toHaveStyle({ height: "220px" });
    await userEvent.click(tab("3D"));
    expect(section).toHaveStyle({ height: `${Math.round(window.innerHeight * 0.55)}px` });
    expect(localStorage.getItem(HEIGHT)).toBeNull();
    await userEvent.click(tab("Power"));
    expect(section).toHaveStyle({ height: "220px" });
    await userEvent.click(tab("3D"));
    // The maker moves the handle: that height is stored, and wins from then on.
    const handle = screen.getByRole("separator");
    handle.focus();
    await userEvent.keyboard("{ArrowDown}");
    const own = localStorage.getItem(HEIGHT);
    expect(Number(own)).toBe(Math.round(window.innerHeight * 0.55) - 24);
    await userEvent.click(tab("Power"));
    await userEvent.click(tab("3D"));
    expect(section).toHaveStyle({ height: `${own}px` });
  });

  it("the real board's monitor raises the panel the same way, and gives the height back (R223)", async () => {
    localStorage.removeItem(HEIGHT);
    const { rerender } = render(withConsole({ consoleTall: false }));
    const section = screen.getByRole("region", { name: /Pin table/ });
    await userEvent.click(tab("Console"));
    expect(section).toHaveStyle({ height: "220px" });
    rerender(withConsole({ consoleTall: true }));
    expect(section).toHaveStyle({ height: `${Math.round(window.innerHeight * 0.55)}px` });
    expect(localStorage.getItem(HEIGHT)).toBeNull();
    await userEvent.click(tab("Power"));
    expect(section).toHaveStyle({ height: "220px" });
    await userEvent.click(tab("Console"));
    rerender(withConsole({ consoleTall: false }));
    expect(section).toHaveStyle({ height: "220px" });
    // A height the maker chose is never overruled.
    localStorage.setItem(HEIGHT, "220");
    rerender(withConsole({ consoleTall: true }));
    expect(section).toHaveStyle({ height: "220px" });
  });

  it("shows the console beside the 3D view, until its button is pressed off, and remembers that (R160)", async () => {
    const seen: [boolean, boolean][] = [];
    render(withConsole({ hasSim3d: true, sim3d: <p>arm view</p>, onConsoleActive: (a, b) => seen.push([a, b]) }));
    expect(screen.queryByRole("button", { name: "Console beside" })).toBeNull();
    await userEvent.click(tab("3D"));
    expect(selected()).toBe("3D");
    expect(screen.getByText("console body")).toBeVisible();
    expect(screen.getByText("arm view")).toBeVisible();
    expect(document.querySelector(".bottom-panel")).toHaveClass("is-split");
    expect(seen.at(-1)).toEqual([true, true]);
    const beside = screen.getByRole("button", { name: "Console beside" });
    expect(beside).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(beside);
    expect(beside).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("console body")).not.toBeVisible();
    expect(document.querySelector(".bottom-panel")).not.toHaveClass("is-split");
    expect(seen.at(-1)).toEqual([false, false]);
    expect(localStorage.getItem("vizio-maker-v1:panel-beside")).toBe("0");
    // The Console tab is the console alone, never "beside".
    await userEvent.click(tab("Console"));
    expect(seen.at(-1)).toEqual([true, false]);
    cleanup();
    render(withConsole({ hasSim3d: true, sim3d: <p>arm view</p> }));
    await userEvent.click(tab("3D"));
    expect(screen.getByRole("button", { name: "Console beside" })).toHaveAttribute("aria-pressed", "false");
  });

  it("a narrow window keeps the console and the 3D view as separate tabs", async () => {
    const width = window.innerWidth;
    Object.defineProperty(window, "innerWidth", { value: 800, configurable: true, writable: true });
    try {
      render(withConsole({ hasSim3d: true, sim3d: <p>arm view</p> }));
      await userEvent.click(tab("3D"));
      expect(screen.queryByRole("button", { name: "Console beside" })).toBeNull();
      expect(screen.getByText("console body")).not.toBeVisible();
    } finally {
      Object.defineProperty(window, "innerWidth", { value: width, configurable: true, writable: true });
    }
  });

  it("forgets a remembered 3D tab when the board goes", () => {
    localStorage.setItem(KEY, JSON.stringify({ tab: "sim3d", collapsed: false }));
    const { rerender } = render(withConsole({ hasSim3d: true }));
    expect(selected()).toBe("3D");
    rerender(panel({ hasConsole: false, hasSim3d: false }));
    expect(selected()).toBe("Pin table");
    expect(JSON.parse(localStorage.getItem(KEY) ?? "{}").tab).toBe("pins");
  });

  it("points aria-controls only at a panel that exists", () => {
    render(withConsole());
    const tabs = screen.getAllByRole("tab");
    for (const t of tabs) {
      const c = t.getAttribute("aria-controls");
      if (c) expect(document.getElementById(c)).not.toBeNull();
    }
    expect(tabs.filter((t) => t.getAttribute("aria-controls")).length).toBe(2);
  });

  it("caps the height at 60 % of a phone-width window", () => {
    Object.defineProperty(window, "innerWidth", { value: 390, configurable: true, writable: true });
    localStorage.setItem(HEIGHT, "900");
    render(panel());
    expect(screen.getByRole("separator").getAttribute("aria-valuemax")).toBe("600");
    Object.defineProperty(window, "innerWidth", { value: 1280, configurable: true, writable: true });
  });

  it("raises a short panel to 60 % when Console is selected on a phone, and leaves a taller one and a desktop alone", async () => {
    const width = (n: number) => Object.defineProperty(window, "innerWidth", { value: n, configurable: true, writable: true });
    width(390);
    localStorage.setItem(HEIGHT, "220");
    const r = render(withConsole());
    const section = screen.getByRole("region", { name: /Pin table/ });
    expect(section).toHaveStyle({ height: "220px" });
    await userEvent.click(tab("Console"));
    expect(section).toHaveStyle({ height: "600px" });
    expect(localStorage.getItem(HEIGHT)).toBe("600");
    r.unmount();
    width(1280);
    localStorage.setItem(HEIGHT, "220");
    render(withConsole());
    await userEvent.click(tab("Console"));
    expect(screen.getByRole("region", { name: /Pin table/ })).toHaveStyle({ height: "220px" });
  });

  it("allows 80 % of the window, and a double-click on the handle toggles it and the remembered height", async () => {
    localStorage.setItem(HEIGHT, "300");
    render(panel());
    const handle = screen.getByRole("separator");
    const section = screen.getByRole("region", { name: /Pin table/ });
    expect(handle).toHaveAttribute("aria-valuemax", "800");
    expect(section).toHaveStyle({ height: "300px" });
    fireEvent.doubleClick(handle);
    expect(section).toHaveStyle({ height: "800px" });
    fireEvent.doubleClick(handle);
    expect(section).toHaveStyle({ height: "300px" });
    // The arrow keys still resize, and the new height is what a double-click returns to.
    handle.focus();
    await userEvent.keyboard("{ArrowUp}");
    expect(localStorage.getItem(HEIGHT)).toBe("324");
    fireEvent.doubleClick(handle);
    fireEvent.doubleClick(handle);
    expect(section).toHaveStyle({ height: "324px" });
  });

  it("works without storage", async () => {
    const get = vi
      .spyOn(Storage.prototype, "getItem")
      .mockImplementation(() => {
        throw new Error("blocked");
      });
    const set = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("blocked");
      });
    render(panel());
    await userEvent.click(tab("Parts list"));
    expect(selected()).toBe("Parts list");
    get.mockRestore();
    set.mockRestore();
  });
});
