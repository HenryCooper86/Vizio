import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MoreMenu } from "../ui/MoreMenu";
import { TopBar } from "../ui/TopBar";
import { newDesign } from "../design/schema";
import { HTML_LANG, LANG_KEY, DOC_TITLE, initialLang, listZh } from "./lang";
import { LangProvider, useLang } from "./LangProvider";

function browserLang(l: string) {
  vi.spyOn(navigator, "language", "get").mockReturnValue(l);
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("initialLang", () => {
  it("a stored value wins", () => {
    browserLang("zh-CN");
    localStorage.setItem(LANG_KEY, "en");
    expect(initialLang()).toBe("en");
    localStorage.setItem(LANG_KEY, "zh");
    browserLang("fr");
    expect(initialLang()).toBe("zh");
  });
  it("any zh browser language gives zh", () => {
    for (const l of ["zh-CN", "zh-TW", "zh"]) {
      browserLang(l);
      expect(initialLang()).toBe("zh");
    }
  });
  it("other languages give en", () => {
    for (const l of ["en-US", "fr"]) {
      browserLang(l);
      expect(initialLang()).toBe("en");
    }
  });
  it("storage that throws falls back to the browser language", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    browserLang("zh-TW");
    expect(initialLang()).toBe("zh");
    browserLang("en-GB");
    expect(initialLang()).toBe("en");
  });
});

function Probe() {
  const { lang, setLang } = useLang();
  return (
    <button type="button" onClick={() => setLang(lang === "en" ? "zh" : "en")}>
      now {lang}
    </button>
  );
}

describe("LangProvider", () => {
  it("setLang stores the choice, updates html lang and title, and re-renders", () => {
    render(
      <LangProvider initial="en">
        <Probe />
      </LangProvider>,
    );
    expect(document.documentElement.lang).toBe(HTML_LANG.en);
    expect(document.title).toBe(DOC_TITLE.en);
    fireEvent.click(screen.getByRole("button", { name: "now en" }));
    expect(screen.getByRole("button", { name: "now zh" })).toBeInTheDocument();
    expect(localStorage.getItem(LANG_KEY)).toBe("zh");
    expect(document.documentElement.lang).toBe("zh-CN");
    expect(document.title).toBe("Vizio — 规划机器人接线");
  });
  it("setLang survives storage that throws", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    render(
      <LangProvider initial="en">
        <Probe />
      </LangProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "now en" }));
    expect(screen.getByRole("button", { name: "now zh" })).toBeInTheDocument();
  });
  it("without a provider useLang is English and setLang does nothing", () => {
    render(<Probe />);
    fireEvent.click(screen.getByRole("button", { name: "now en" }));
    expect(screen.getByRole("button", { name: "now en" })).toBeInTheDocument();
  });
});

const noop = () => {};
function bar() {
  return (
    <TopBar
      design={newDesign("Bench")}
      currency="usd"
      onNotice={noop}
      name="Bench"
      onRename={noop}
      canUndo={false}
      canRedo={false}
      onUndo={noop}
      onRedo={noop}
      saveState="saved"
      saveMessage={null}
      onOpenLibrary={noop}
      onOpenDesigns={noop} onOpenExamples={() => {}}
      onShare={noop}
      onTutorial={noop}
      zoom={1}
      onZoomIn={noop}
      onZoomOut={noop}
      onZoomReset={noop}
      onFit={noop}
    />
  );
}

describe("language switch", () => {
  it("the top bar button switches at a press, and is named for the language it switches to", () => {
    render(
      <LangProvider initial="en">
        {bar()}
      </LangProvider>,
    );
    const btn = () => document.querySelector<HTMLElement>("[data-lang-btn]")!;
    expect(btn()).toHaveTextContent("中文");
    expect(btn()).toHaveAttribute("lang", "zh-CN");
    expect(btn()).toHaveAttribute("title", "Language / 语言");
    fireEvent.click(btn());
    expect(document.documentElement.lang).toBe("zh-CN");
    expect(btn()).toHaveTextContent("EN");
    expect(btn()).toHaveAttribute("lang", "en");
    fireEvent.click(btn());
    expect(document.documentElement.lang).toBe("en");
  });

  it("the More item switches and is labelled in the other language", () => {
    render(
      <LangProvider initial="en">
        <MoreMenu readOnly={false} onOpenDesigns={noop} onOpenExamples={() => {}} onShare={noop} onTutorial={noop} />
      </LangProvider>,
    );
    const open = () => fireEvent.click(screen.getByRole("button", { name: /^(More|更多)$/ }));
    open();
    const item = screen.getByRole("menuitem", { name: "中文" });
    expect(item).toHaveAttribute("lang", "zh-CN");
    act(() => fireEvent.click(item));
    open();
    const back = screen.getByRole("menuitem", { name: "English" });
    expect(back).toHaveAttribute("lang", "en");
    expect(localStorage.getItem(LANG_KEY)).toBe("zh");
  });
});

describe("listZh", () => {
  it("joins 1, 2 and 3 items", () => {
    expect(listZh(["D5"])).toBe("D5");
    expect(listZh(["D5", "D6"])).toBe("D5 和 D6");
    expect(listZh(["D5", "D6", "D7"])).toBe("D5、D6 和 D7");
  });

  it("spaces 和 only on the side of a Latin letter or digit", () => {
    expect(listZh(["电池", "电机"])).toBe("电池和电机");
    expect(listZh(["Arduino Uno R3", "电池"])).toBe("Arduino Uno R3 和电池");
    expect(listZh(["电池", "Arduino Uno R3"])).toBe("电池和 Arduino Uno R3");
    expect(listZh(["引脚表", "元件清单", "电源预算"])).toBe("引脚表、元件清单和电源预算");
    // Full-width punctuation takes no space.
    expect(listZh(["（L298N）", "电机"])).toBe("（L298N）和电机");
  });

  it("joins with 或 for \"or\"", () => {
    expect(listZh(["D5", "D6", "D7"], "或")).toBe("D5、D6 或 D7");
    expect(listZh(["电池", "稳压器"], "或")).toBe("电池或稳压器");
  });
});

describe("fonts for both languages", () => {
  it("the typefaces are served from this site: no page asks another host for a font", async () => {
    const { readFileSync } = await import("node:fs");
    // Google Fonts is often out of reach from mainland China, and a font fetched
    // from anywhere else tells that host who opened Vizio (rulings R155).
    for (const page of ["index.html", "guide.html", "parts.html"]) {
      const html = readFileSync(page, "utf8");
      expect(html, page).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/);
      expect(html.match(/<link rel="stylesheet"[^>]*>/g) ?? [], page).toEqual([]);
    }
    const css = readFileSync("src/styles.css", "utf8");
    expect(css).toContain('@import "@fontsource/ibm-plex-sans/latin-400.css";');
    expect(css).toContain('@import "@fontsource/chakra-petch/latin-600.css";');
    expect(css).not.toMatch(/url\(\s*["']?https?:/);
  });

  it("English falls back to the system fonts first; the CJK fonts come before the generic family", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync("src/styles.css", "utf8");
    expect(css).toContain(
      'font-family: "IBM Plex Sans", system-ui, -apple-system, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif;',
    );
  });
});
