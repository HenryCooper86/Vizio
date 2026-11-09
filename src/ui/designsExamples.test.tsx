// The Designs dialog's Examples section: every example listed with its
// title, board and blurb; Open saves a fresh copy and opens it; Chinese.

import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EXAMPLES } from "../examples";
import { EXAMPLE_TEXT } from "../i18n/examples";
import { LangProvider } from "../i18n/LangProvider";
import { PART_TEXT_NAMES, strayEnglish } from "../i18n/testing";
import { getPart } from "../parts/catalog";
import { storeFor } from "../storage/store";
import { DesignsDialog } from "./DesignsDialog";
import type { Design } from "../design/types";
import type { LoadResult } from "./useDesign";

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  localStorage.clear();
});

type OnOpen = (d: Design, discardPending?: boolean, dropEdits?: boolean) => LoadResult;

function mount(lang: "en" | "zh" = "en", onOpenDesign = vi.fn<OnOpen>(() => ({ ok: true }))) {
  const store = storeFor();
  render(
    <LangProvider initial={lang}>
      <DesignsDialog store={store} open currentId="none" onOpenDesign={onOpenDesign} onRenameCurrent={() => {}} onDeletedCurrent={() => {}} onNotice={() => {}} onClose={() => {}} />
    </LangProvider>,
  );
  return { store, onOpenDesign };
}

describe("Designs → Examples", () => {
  it("lists every example with its title, board and blurb", () => {
    mount();
    const section = screen.getByRole("region", { name: "Examples" });
    const rows = within(section).getAllByRole("listitem");
    expect(rows.map((r) => r.getAttribute("data-example"))).toEqual(EXAMPLES.map((e) => e.id));
    for (const ex of EXAMPLES) {
      const row = rows.find((r) => r.getAttribute("data-example") === ex.id)!;
      expect(row.textContent).toContain(EXAMPLE_TEXT.en[ex.id].title);
      expect(row.textContent).toContain(EXAMPLE_TEXT.en[ex.id].blurb);
      expect(row.textContent).toContain(getPart(ex.board)!.name);
    }
  });

  it("Open saves a fresh copy named by the title and opens it", async () => {
    const { store, onOpenDesign } = mount();
    expect(store.listDesigns()).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Open the Obstacle-avoiding car example" }));
    expect(onOpenDesign).toHaveBeenCalledTimes(1);
    const opened = onOpenDesign.mock.calls[0][0];
    expect(opened.name).toBe("Obstacle-avoiding car");
    expect(store.listDesigns().map((d) => d.id)).toEqual([opened.id]);
    // The dialog closed with the open; opening the example again (a fresh dialog) makes another copy, not the same design.
    cleanup();
    const again = mount("en");
    await userEvent.click(screen.getByRole("button", { name: "Open the Obstacle-avoiding car example" }));
    expect(again.store.listDesigns()).toHaveLength(2);
    expect(again.onOpenDesign.mock.calls[0][0].id).not.toBe(opened.id);
  });

  it("a refused open leaves no copy behind", async () => {
    const { store } = mount("en", vi.fn<OnOpen>(() => ({ ok: false, reason: "unsaved" })));
    await userEvent.click(screen.getByRole("button", { name: "Open the Obstacle-avoiding car example" }));
    expect(store.listDesigns()).toEqual([]);
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("speaks Chinese: titles, blurbs and the hint, with no stray English beyond part names", () => {
    mount("zh");
    const section = screen.getByRole("region", { name: "示例" });
    const nodes: string[] = [];
    const walk = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) nodes.push(walk.currentNode.textContent ?? "");
    const text = [...nodes, ...[...section.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label") ?? "")].join(" ");
    expect(text).toContain("避障小车");
    const boards = EXAMPLES.map((e) => getPart(e.board)!.name);
    // Product and chip names stay as printed in Chinese text (the spec allows brand names).
    const brands = ["Arduino", "Uno", "Nano", "Pico", "RDK", "Camera Module 3", "OLED", "UART", "LD19", "HC-SR04", "MPU-6050", "L298N", "A4988", "TB6612FNG", "TCRT5000", "STS3215", "NEMA", "Echo"];
    expect(strayEnglish(text, [...PART_TEXT_NAMES, ...boards, ...brands])).toEqual([]);
  });
});
