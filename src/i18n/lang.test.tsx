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
      onOpenDesigns={noop}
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
  it("the top bar toggle switches and shows aria-pressed", () => {
    render(
      <LangProvider initial="en">
        {bar()}
      </LangProvider>,
    );
    const group = screen.getByRole("group", { name: "Language / 语言" });
    const zh = within(group).getByRole("button", { name: "中文" });
    const en = within(group).getByRole("button", { name: "EN" });
    expect(en).toHaveAttribute("aria-pressed", "true");
    expect(zh).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(zh);
    expect(zh).toHaveAttribute("aria-pressed", "true");
    expect(en).toHaveAttribute("aria-pressed", "false");
    expect(document.documentElement.lang).toBe("zh-CN");
  });

  it("the More item switches and is labelled in the other language", () => {
    render(
      <LangProvider initial="en">
        <MoreMenu readOnly={false} onOpenDesigns={noop} onShare={noop} onTutorial={noop} />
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
    expect(listZh(["D5", "D6"])).toBe("D5和D6");
    expect(listZh(["D5", "D6", "D7"])).toBe("D5、D6和D7");
  });
});
