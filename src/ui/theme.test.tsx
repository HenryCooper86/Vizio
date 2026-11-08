import { readFileSync } from "node:fs";
import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { THEME_KEY, initialThemeChoice, resolveTheme, storeThemeChoice } from "./theme";
import { ThemeProvider, useTheme } from "./ThemeProvider";
import { summaryHtml } from "../export/summary";
import { obstacleCar } from "../examples/obstacleCar";

afterEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("theme storage", () => {
  it("defaults to system", () => expect(initialThemeChoice()).toBe("system"));
  it("reads a stored choice", () => {
    localStorage.setItem(THEME_KEY, "dark");
    expect(initialThemeChoice()).toBe("dark");
  });
  it("ignores an invalid value", () => {
    localStorage.setItem(THEME_KEY, "blue");
    expect(initialThemeChoice()).toBe("system");
  });
  it("survives a throwing getItem", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("no");
    });
    expect(initialThemeChoice()).toBe("system");
  });
  it("swallows a throwing setItem", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("no");
    });
    expect(() => storeThemeChoice("dark")).not.toThrow();
  });
});

describe("resolveTheme", () => {
  it.each([
    ["light", false, "light"],
    ["light", true, "light"],
    ["dark", false, "dark"],
    ["dark", true, "dark"],
    ["system", false, "light"],
    ["system", true, "dark"],
  ] as const)("%s with prefersDark=%s is %s", (c, p, want) => {
    expect(resolveTheme(c, p)).toBe(want);
  });
});

function mockMedia(initial: boolean) {
  let matches = initial;
  const listeners = new Set<() => void>();
  vi.stubGlobal("matchMedia", () => ({
    get matches() {
      return matches;
    },
    addEventListener: (_: string, f: () => void) => listeners.add(f),
    removeEventListener: (_: string, f: () => void) => listeners.delete(f),
  }));
  return (v: boolean) => {
    matches = v;
    listeners.forEach((f) => f());
  };
}

let api: ReturnType<typeof useTheme>;
function Probe() {
  api = useTheme();
  return null;
}
const mount = () => render(<ThemeProvider><Probe /></ThemeProvider>);

describe("ThemeProvider", () => {
  it("a forced dark sets data-theme and stores it", () => {
    mount();
    act(() => api.setChoice("dark"));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
    expect(api.theme).toBe("dark");
  });
  it("system removes the attribute", () => {
    mount();
    act(() => api.setChoice("light"));
    expect(document.documentElement.dataset.theme).toBe("light");
    act(() => api.setChoice("system"));
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });
  it("in system mode a media change flips the theme", () => {
    const flip = mockMedia(false);
    mount();
    expect(api.theme).toBe("light");
    act(() => flip(true));
    expect(api.theme).toBe("dark");
    act(() => flip(false));
    expect(api.theme).toBe("light");
  });
  it("is light with no matchMedia", () => {
    vi.stubGlobal("matchMedia", undefined);
    mount();
    expect(api.theme).toBe("light");
  });
  it("forced choices ignore the system, and the theme-color metas follow", () => {
    document.head.insertAdjacentHTML(
      "beforeend",
      '<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#1b2229" media="(prefers-color-scheme: dark)">',
    );
    mockMedia(true);
    mount();
    act(() => api.setChoice("light"));
    expect(api.theme).toBe("light");
    const metas = [...document.querySelectorAll('meta[name="theme-color"]')];
    expect(metas.map((m) => m.getAttribute("content"))).toEqual(["#ffffff", "#ffffff"]);
    act(() => api.setChoice("system"));
    expect(metas.map((m) => m.getAttribute("media"))).toEqual([
      "(prefers-color-scheme: light)",
      "(prefers-color-scheme: dark)",
    ]);
    metas.forEach((m) => m.remove());
  });
});

// ---- the stylesheet ----

const css = readFileSync("src/styles.css", "utf8");

/** The body of the first block whose selector starts with `sel`, found by brace matching. */
function block(text: string, sel: string): string {
  const at = text.indexOf(sel + " {");
  if (at < 0) throw new Error("no block " + sel);
  const open = text.indexOf("{", at);
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++;
    if (text[i] === "}" && --depth === 0) return text.slice(open + 1, i);
  }
  throw new Error("unclosed " + sel);
}
function tokens(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim().replace(/\s+/g, " ");
  return out;
}
const colourTokens = (t: Record<string, string>) =>
  Object.fromEntries(Object.entries(t).filter(([k]) => !k.startsWith("--r-")));

const LIGHT_TOKENS = {
  "--canvas": "#e8ebee", "--canvas-dot": "#d0d5da", "--canvas-dot-strong": "#b4bcc4",
  "--panel": "#ffffff", "--panel-2": "#f4f6f8", "--text": "#16222c", "--muted": "#5e6d7a",
  "--line": "#d3d9de", "--line-strong": "#b7c0c8", "--accent": "#4a3fbf", "--accent-soft": "#ecebf9",
  "--warning": "#d9731a", "--warning-ink": "#8a3f00", "--warning-soft": "#fff3e8",
  "--ok-ink": "#1b5e20", "--ok-soft": "#e9f5ea", "--danger": "#b3261e",
  "--on-accent": "#fff", "--scrim": "rgb(22 34 44 / 0.4)", "--shadow-ink": "22 34 44",
  "--danger-soft": "#fbeeed", "--ok-line": "#8fc79a",
  "--shadow-surface": "0 1px 2px rgb(var(--shadow-ink) / 0.06), 0 8px 24px rgb(var(--shadow-ink) / 0.1)",
};

describe("styles.css tokens", () => {
  const light = tokens(block(css, ":root"));
  const forced = tokens(block(css, ':root[data-theme="dark"]'));
  const media = block(css, "@media (prefers-color-scheme: dark)");
  const auto = tokens(block(media, ':root:not([data-theme="light"])'));

  it("keeps the light values", () => {
    for (const [k, v] of Object.entries(LIGHT_TOKENS)) expect(light[k], k).toBe(v);
  });
  it("defines the same names in both dark blocks as in light", () => {
    const names = Object.keys(colourTokens(light)).sort();
    expect(Object.keys(forced).sort()).toEqual(names);
    expect(Object.keys(auto).sort()).toEqual(names);
    expect(auto).toEqual(forced);
  });
  it("asks for the matching native colour scheme", () => {
    expect(block(css, ":root")).toMatch(/color-scheme:\s*light dark/);
    expect(block(css, ':root[data-theme="light"]')).toMatch(/color-scheme:\s*light/);
    expect(block(css, ':root[data-theme="dark"]')).toMatch(/color-scheme:\s*dark/);
  });
  it("has no hard-coded colour outside the token blocks", () => {
    let rest = css;
    for (const sel of [":root", ':root[data-theme="dark"]', "@media (prefers-color-scheme: dark)"]) {
      const at = rest.indexOf(sel + " {");
      const body = block(rest, sel);
      rest = rest.slice(0, at) + rest.slice(rest.indexOf(body, at) + body.length + 1);
    }
    expect(rest.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d|\b(?:white|black)\b(?!-)/g)).toBeNull();
  });
});

describe("summary export", () => {
  it("stays light in a dark browser", () => {
    const html = summaryHtml(obstacleCar());
    expect(html).toContain("color-scheme");
    expect(html).toContain('content="light"');
  });
});

describe("dark token contrast", () => {
  const dark = tokens(block(css, ':root[data-theme="dark"]'));
  const lum = (hex: string) => {
    const [r, g, b] = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: string, b: string) => {
    const [hi, lo] = [lum(dark[a]), lum(dark[b])].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  it.each([
    ["--text", "--canvas"], ["--text", "--panel"], ["--text", "--panel-2"],
    ["--muted", "--canvas"], ["--muted", "--panel"], ["--muted", "--panel-2"],
    ["--warning-ink", "--warning-soft"], ["--ok-ink", "--ok-soft"],
    ["--on-accent", "--accent"], ["--accent", "--panel"], ["--accent", "--accent-soft"],
    ["--danger", "--panel"], ["--danger", "--danger-soft"],
  ])("%s on %s is at least 4.5:1", (fg, bg) => expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5));
  it.each([["--line-strong", "--panel"], ["--line-strong", "--panel-2"], ["--warning", "--panel"]])(
    "%s on %s is at least 3:1",
    (fg, bg) => expect(ratio(fg, bg)).toBeGreaterThanOrEqual(3),
  );
});
