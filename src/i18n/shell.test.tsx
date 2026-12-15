import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { obstacleCar } from "../examples/obstacleCar";
import { saveDesign } from "../storage/store";
import { encodeShare } from "../share/share";
import { WireHint } from "../ui/WireHint";
import { NARROW } from "../ui/useMedia";
import { LangProvider } from "./LangProvider";
import { PART_TEXT_NAMES, strayEnglish } from "./testing";

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

const noHash = { getHash: () => "", clearHash: vi.fn() };
const zh = (ui: React.ReactElement) => render(<LangProvider initial="zh">{ui}</LangProvider>);
// Allowed leftovers: the product name, file formats, key names and the language switch's own bilingual label.
// The Designs dialog's Examples name boards and parts as printed (PART_TEXT_NAMES).
const EXTRA = [...PART_TEXT_NAMES, "Vizio", "Wokwi", "JSON", "CSV", "PNG", "SVG", "Ctrl", "Shift", "Language", "English", "http", "localhost"];
const noEnglish = (text: string) => expect(strayEnglish(text, EXTRA)).toEqual([]);

/** Visible text plus every aria-label and title inside `el` (and on it). */
function words(el: Element): string {
  const attrs = [el, ...el.querySelectorAll("*")].flatMap((e) => [e.getAttribute("aria-label"), e.getAttribute("title")]);
  return [el.textContent, ...attrs].filter(Boolean).join(" | ");
}

function stubNarrow() {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === NARROW,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

describe("Chinese shell", () => {
  it("the top bar has no English", () => {
    zh(<App initial={obstacleCar("zh")} store={{ saveDesign: () => ({ ok: true }) }} {...noHash} />);
    noEnglish(words(screen.getByRole("banner")));
  });

  it("the narrow top bar and its More menu have no English", async () => {
    stubNarrow();
    zh(<App initial={obstacleCar("zh")} store={{ saveDesign: () => ({ ok: true }) }} {...noHash} />);
    const bar = screen.getByRole("banner");
    noEnglish(words(bar));
    await userEvent.click(within(bar).getByRole("button", { name: "更多" }));
    noEnglish(words(screen.getByRole("menu", { name: "更多" })));
  });

  it("the Export menu has no English", async () => {
    zh(<App initial={obstacleCar("zh")} store={{ saveDesign: () => ({ ok: true }) }} {...noHash} />);
    await userEvent.click(screen.getByRole("button", { name: "导出" }));
    const menu = screen.getByRole("menu", { name: "导出" });
    // KiCad's name and its file type stay as KiCad writes them.
    expect(strayEnglish(words(menu), [...EXTRA, "KiCad", "kicad", "sch"])).toEqual([]);
    expect(within(menu).getAllByRole("menuitem")).toHaveLength(11);
  });

  it("the Designs dialog has no English, with a row and a delete confirm", async () => {
    const car = obstacleCar("zh");
    saveDesign(car);
    zh(<App initial={car} store={{ saveDesign: () => ({ ok: true }) }} {...noHash} />);
    await userEvent.click(screen.getByRole("button", { name: "设计" }));
    const dlg = document.querySelector<HTMLDialogElement>("dialog[open]")!; // the Examples dialog is also in the page, closed
    expect(dlg.textContent).toContain("（已打开）");
    noEnglish(words(dlg));
    await userEvent.click(within(dlg).getAllByRole("button", { name: /^删除/ })[0]);
    noEnglish(words(dlg));
    expect(within(dlg).getByRole("group", { name: "确认删除" })).toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole("button", { name: "重命名避障小车" }));
    noEnglish(words(dlg));
  });

  it("the share popover has no English", async () => {
    vi.stubGlobal("navigator", { ...navigator, clipboard: undefined });
    zh(<App initial={obstacleCar("zh")} store={{ saveDesign: () => ({ ok: true }) }} {...noHash} />);
    await userEvent.click(screen.getByRole("button", { name: "分享" }));
    const pop = await waitFor(() => {
      const el = document.querySelector(".share-popover");
      expect(el).not.toBeNull();
      return el!;
    });
    noEnglish([...pop.querySelectorAll("label, button")].map((e) => e.textContent).join(" "));
    expect(pop.textContent).toContain("复制此链接");
  });

  it("the tutorial offer and a step card chrome have no English", async () => {
    zh(<App store={{ saveDesign: () => ({ ok: true }) }} {...noHash} />);
    const offer = await screen.findByRole("region", { name: "教程" });
    noEnglish(words(offer));
    await userEvent.click(within(offer).getByRole("button", { name: "开始" }));
    const card = screen.getByRole("region", { name: "教程" });
    noEnglish(words(card.querySelector(".tutorial-step")!));
    noEnglish(words(card.querySelector(".tutorial-actions")!));
    expect(card.querySelector(".tutorial-step")!.textContent).toBe("第 1 步，共 6 步");
    expect(within(card).getByRole("button", { name: "跳过教程" })).toBeInTheDocument();
  });

  it("the wire hint has no English, waiting and note-only", () => {
    const { rerender } = zh(<WireHint text="x" onDetails={() => {}} waiting="wire" onCancel={() => {}} />);
    const hint = () => document.querySelector("[data-wire-hint]") as HTMLElement;
    noEnglish(words(hint()).replace("x", ""));
    expect(within(hint()).getByRole("button", { name: "取消连接导线" })).toHaveTextContent(/^取消$/);
    rerender(
      <LangProvider initial="zh">
        <WireHint text="x" note="y" onCancel={() => {}} />
      </LangProvider>,
    );
    expect(within(hint()).getByRole("button", { name: "关闭" })).toHaveTextContent(/^关闭$/);
  });

  it("a shared link opens read-only with a Chinese banner and reasons, and the switch works", async () => {
    const link = await encodeShare(obstacleCar("zh"), "http://localhost/");
    const hash = link.slice(link.indexOf("#"));
    zh(<App getHash={() => hash} clearHash={vi.fn()} store={{ saveDesign: () => ({ ok: true }) }} />);
    const banner = await waitFor(() => {
      const el = document.querySelector(".share-banner");
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });
    noEnglish(words(banner));
    expect(banner.textContent).toContain("你正在查看分享的设计。");
    const bar = screen.getByRole("banner");
    expect(bar.querySelector(".save-state")!.textContent).toBe("未保存——请保存为你自己的副本来保留它。");
    expect(within(bar).getByRole("button", { name: "教程" })).toHaveAttribute("title", "未保存——请保存为你自己的副本来保留它。");
    noEnglish(words(bar));
    fireEvent.click(within(bar).getByRole("button", { name: "EN" }));
    expect(document.querySelector(".share-banner")!.textContent).toContain("You're viewing a shared design.");
    expect(bar.querySelector(".save-state")!.textContent).toBe("Not saved — make your own copy to keep it.");
    act(() => {});
  });
});

describe("English shell", () => {
  it("the note-only hint button shows Dismiss, matching its name", () => {
    render(<WireHint text="x" note="y" onCancel={() => {}} />);
    expect(screen.getByRole("button", { name: "Dismiss" })).toHaveTextContent(/^Dismiss$/);
  });
  it("a waiting hint still shows Cancel, named for what it cancels", () => {
    render(<WireHint text="x" waiting="cable" onCancel={() => {}} />);
    expect(screen.getByRole("button", { name: "Cancel cable" })).toHaveTextContent(/^Cancel$/);
  });
});
