// The parts reference: one entry per catalog part with its pins and sources,
// every figure carrying a numbered link to one of the part's own documents,
// estimates marked, search, Chinese, and nothing of a datasheet hosted.

import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GUIDE } from "../i18n/guide";
import { LANG_KEY, type Lang } from "../i18n/lang";
import { LangProvider } from "../i18n/LangProvider";
import { PARTS_REF } from "../i18n/partsRef";
import { categoryLabel, partText, pinLabelText } from "../i18n/partText";
import { PART_TEXT_NAMES, strayEnglish } from "../i18n/testing";
import { UI } from "../i18n/ui";
import { CATALOG, setTestParts } from "../parts/catalog";
import { isShopUrl } from "../parts/shops";
import { defaultSettings, resolvePins, type Figure, type PartDef, type PinDef } from "../parts/types";
import { CATEGORY_ORDER } from "../ui/Library";
import { ThemeProvider } from "../ui/ThemeProvider";
import { Guide } from "./Guide";
import { EDITOR_HREF } from "./PageShell";
import { categoryId, GUIDE_HREF, LONG_TABLE, PartsRef } from "./PartsRef";
import { pinFigures, sourceLabel } from "./partsData";

beforeEach(() => localStorage.clear());
afterEach(() => setTestParts(null));

function page(lang: Lang = "en") {
  return render(
    <ThemeProvider>
      <LangProvider initial={lang} title={{ en: PARTS_REF.en.docTitle, zh: PARTS_REF.zh.docTitle }}>
        <PartsRef />
      </LangProvider>
    </ThemeProvider>,
  );
}

const entry = (id: string) => document.querySelector<HTMLElement>(`section[data-part="${id}"]`)!;

/** The Figures a pin carries, by field; a driver's output has its channel's rating too. */
function figuresOf(pin: PinDef, { channelMaxMa, motorMaxVolts }: PartDef): Figure[] {
  const out: (Figure | undefined)[] = [
    pin.logic && "value" in pin.logic ? pin.logic : undefined,
    pin.maxSignalVolts,
    pin.volts,
    pin.maxVolts,
    pin.maxCurrentMa,
    pin.minInVolts,
    pin.maxInVolts,
    pin.drawMa,
    pin.typicalMa,
    pin.drawsFrom?.efficiency,
    pin.usableFraction,
    pin.lineMaxMa,
    pin.kind === "motor-out" ? channelMaxMa : undefined,
    pin.kind === "motor-in" ? motorMaxVolts : undefined,
    pin.minHigh && ("ofLevel" in pin.minHigh ? pin.minHigh.ofLevel : pin.minHigh),
  ];
  return out.filter((f): f is Figure => Boolean(f));
}

describe.each(["en", "zh"] as const)("the parts reference in %s", (lang) => {
  const t = PARTS_REF[lang];

  it("has one h1, an h2 per category in order and an h3 per part, and a named category list", () => {
    page(lang);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(t.title);
    const h2 = screen.getAllByRole("heading", { level: 2 }).map((h) => h.firstChild?.textContent?.trim());
    const cats = CATEGORY_ORDER.filter((c) => CATALOG.some((p) => p.category === c));
    expect(h2).toEqual(cats.map((c) => categoryLabel(lang, c)));
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(
      cats.flatMap((c) => CATALOG.filter((p) => p.category === c).map((p) => p.name)),
    );
    const nav = screen.getByRole("navigation", { name: t.navLabel });
    expect(within(nav).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(cats.map((c) => `#${categoryId(c)}`));
    expect(document.title).toBe(t.docTitle);
  });

  it("lists every catalog part once, with its id as the anchor and its glyph", () => {
    page(lang);
    const ids = [...document.querySelectorAll("section[data-part]")].map((el) => el.id);
    expect(ids).toHaveLength(CATALOG.length);
    expect(new Set(ids).size).toBe(CATALOG.length);
    for (const p of CATALOG) {
      const el = document.getElementById(p.id)!;
      expect(el, p.id).not.toBeNull();
      expect(el.getAttribute("data-part")).toBe(p.id);
      expect(el.querySelector("[data-part-icon]")).not.toBeNull();
      expect(el.querySelector(".parts-desc")!.textContent).toBe(partText(lang, p.id).description);
    }
    const all = [...document.querySelectorAll("[id]")].map((el) => el.id);
    expect(new Set(all).size).toBe(all.length);
    for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')) {
      expect(document.getElementById(a.getAttribute("href")!.slice(1)), a.getAttribute("href")!).not.toBeNull();
    }
  });

  it("puts every pin of every part (default settings) in its table, with its label and kind", () => {
    page(lang);
    for (const p of CATALOG) {
      const pins = resolvePins(p, defaultSettings(p));
      const rows = [...entry(p.id).querySelectorAll("table[data-pins] tbody tr")];
      expect(rows.map((r) => r.getAttribute("data-pin")), p.id).toEqual(pins.map((x) => x.id));
      for (const [i, pin] of pins.entries()) {
        const th = rows[i].querySelector('th[scope="row"]')!;
        expect(th.querySelector(".parts-pin-label")!.textContent, `${p.id} ${pin.id}`).toBe(pinLabelText(lang, pin.label));
        expect(th.querySelector(".parts-pin-kind")!.textContent!.length, `${p.id} ${pin.id} kind`).toBeGreaterThan(0);
      }
      expect(entry(p.id).querySelectorAll('table[data-pins] thead th[scope="col"]')).toHaveLength(2);
    }
  });

  it("shows every Figure a pin has, with a numbered link to one of the part's sources", () => {
    page(lang);
    let seen = 0;
    for (const p of CATALOG) {
      const pins = resolvePins(p, defaultSettings(p));
      for (const pin of pins) {
        const row = entry(p.id).querySelector(`tr[data-pin="${pin.id}"]`)!;
        const items = pinFigures(pin, pins, lang, p);
        const numbers = figuresOf(pin, p);
        // Each Figure's source is among the shown refs of that row.
        const shown = new Set([...row.querySelectorAll<HTMLAnchorElement>("a[data-source-ref]")].map((a) => a.getAttribute("href")));
        for (const f of numbers) {
          seen++;
          expect(p.sources, `${p.id} ${pin.id} source`).toContain(f.source);
          expect(shown.has(f.source), `${p.id} ${pin.id} shows its source`).toBe(true);
        }
        // A pin with no figure shows none; a figure item with a number has a ref per source.
        if (!numbers.length) expect(row.querySelectorAll("a[data-source-ref]")).toHaveLength(0);
        expect(row.querySelectorAll("[data-figure]").length, `${p.id} ${pin.id}`).toBe(items.length);
        for (const li of row.querySelectorAll("[data-figure]")) {
          const refs = li.querySelectorAll<HTMLAnchorElement>("a[data-source-ref]");
          // A line without a label ("logic level follows 5V", "5 V tolerant") states a fact about the pin, not a Figure.
          if (li.querySelector(".parts-fig-label")) expect(refs.length, `${p.id} ${pin.id}`).toBeGreaterThan(0);
          for (const a of refs) {
            const n = Number(a.getAttribute("data-source-ref"));
            expect(a.getAttribute("href")).toBe(p.sources[n - 1]);
            expect(a.textContent).toBe(`[${n}]`);
            expect(a.getAttribute("rel")).toContain("noopener");
            expect(a.getAttribute("target")).toBe("_blank");
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(500);
  });

  it("links every source of every part, in order, as an external link that opens a new tab", () => {
    page(lang);
    for (const p of CATALOG) {
      const links = [...entry(p.id).querySelectorAll<HTMLAnchorElement>("ol[data-sources] a")];
      expect(links.map((a) => a.getAttribute("href")), p.id).toEqual(p.sources);
      for (const a of links) {
        expect(a.getAttribute("rel")).toContain("noopener");
        expect(a.getAttribute("rel")).toContain("noreferrer");
        expect(a.getAttribute("target")).toBe("_blank");
        expect(a.textContent).toContain(t.sources.opens);
      }
    }
  });

  it("marks every estimated figure as an estimate", () => {
    page(lang);
    let estimates = 0;
    for (const p of CATALOG) {
      const pins = resolvePins(p, defaultSettings(p));
      for (const pin of pins) {
        const row = entry(p.id).querySelector(`tr[data-pin="${pin.id}"]`)!;
        const expected = figuresOf(pin, p).filter((f) => f.estimate).length > 0;
        const marked = row.querySelector("[data-figure][data-estimate]");
        expect(Boolean(marked), `${p.id} ${pin.id}`).toBe(expected);
        if (marked) {
          estimates++;
          expect(marked.textContent).toContain(t.estimate);
          expect(marked.textContent).toContain(UI[lang].pin.about.trim());
        }
      }
    }
    expect(estimates).toBeGreaterThan(0);
  });

  it("folds a pin table longer than the limit behind a disclosure, and shows a short one", () => {
    page(lang);
    let folded = 0;
    for (const p of CATALOG) {
      const n = resolvePins(p, defaultSettings(p)).length;
      const fold = entry(p.id).querySelector("details.parts-fold");
      if (n > LONG_TABLE) {
        folded++;
        expect(fold, p.id).not.toBeNull();
        expect(fold!.querySelector("summary")!.textContent).toBe(t.pins.show(n));
        expect(fold!.hasAttribute("open")).toBe(false);
      } else {
        expect(fold, p.id).toBeNull();
      }
    }
    expect(folded).toBeGreaterThan(0);
  });

  it("lists each part's sockets and settings as the catalog has them", () => {
    page(lang);
    for (const p of CATALOG) {
      const ports = [...entry(p.id).querySelectorAll("[data-ports] [data-port]")].map((el) => el.getAttribute("data-port"));
      expect(ports, p.id).toEqual((p.ports ?? []).map((x) => x.id));
      const settings = [...entry(p.id).querySelectorAll("[data-settings] [data-setting]")];
      expect(settings.map((el) => el.getAttribute("data-setting")), p.id).toEqual((p.settings ?? []).map((s) => s.id));
      for (const [i, s] of (p.settings ?? []).entries()) {
        const text = partText(lang, p.id).setting(s.id);
        expect(settings[i].querySelector("dt")!.textContent).toBe(text.label);
        if (text.help) expect(settings[i].textContent).toContain(text.help);
      }
      const note = entry(p.id).querySelector(".parts-note");
      expect(Boolean(note), p.id).toBe(typeof p.pins === "function" && Boolean(p.settings?.length));
    }
  });

  it("states the price, and links only to the shops the app links to", () => {
    page(lang);
    for (const p of CATALOG) {
      const meta = entry(p.id).querySelector(".parts-meta")!;
      expect(meta.textContent).toContain(`$${p.priceUsd}`);
      if (p.priceCny) expect(meta.textContent).toContain(`¥${p.priceCny.value}`);
      if (p.priceCny?.estimate) expect(meta.textContent).toContain(t.estimate);
      const buy = meta.querySelector<HTMLAnchorElement>("a[data-buy]");
      if (p.buy && isShopUrl(p.buy.url)) {
        expect(buy!.getAttribute("href")).toBe(p.buy.url);
        expect(buy!.getAttribute("rel")).toContain("noopener");
      } else {
        expect(buy).toBeNull();
      }
    }
  });

  it("says in a sentence that it links to the documents and does not host them", () => {
    page(lang);
    expect(document.querySelector("[data-hosting]")!.textContent).toBe(t.hosting);
  });

  it("hosts and embeds no datasheet", () => {
    page(lang);
    expect(document.querySelectorAll("iframe, embed, object, img:not(.part-thumbnail), video, audio, source")).toHaveLength(0);
    for (const a of document.querySelectorAll<HTMLAnchorElement>("a[href]")) {
      expect(a.hasAttribute("download"), a.href).toBe(false);
    }
  });

  it("links to the app and the user guide, and to nothing else on this origin", () => {
    page(lang);
    const open = screen.getAllByRole("link", { name: t.openEditor });
    expect(open.length).toBeGreaterThan(0);
    for (const a of open) expect(a.getAttribute("href")).toBe(EDITOR_HREF);
    const guide = screen.getAllByRole("link", { name: t.guideLink });
    expect(guide.length).toBeGreaterThan(0);
    for (const a of guide) expect(a.getAttribute("href")).toBe(GUIDE_HREF);
  });

  it("filters by name, keyword or description, counts, and says when nothing matches", () => {
    page(lang);
    const box = screen.getByRole("searchbox");
    const count = () => document.querySelector("[data-count]")!.textContent;
    expect(count()).toBe(t.search.count(CATALOG.length, CATALOG.length));
    fireEvent.change(box, { target: { value: "bme280" } });
    expect([...document.querySelectorAll("section[data-part]")].map((e) => e.id)).toEqual(["bme280"]);
    expect(count()).toBe(t.search.count(1, CATALOG.length));
    // The category list follows what is shown.
    const nav = screen.getByRole("navigation", { name: t.navLabel });
    expect(within(nav).getAllByRole("link")).toHaveLength(1);
    expect(document.querySelector("[data-empty]")).toBeNull();
    fireEvent.change(box, { target: { value: "zzzz-not-a-part" } });
    expect(document.querySelectorAll("section[data-part]")).toHaveLength(0);
    expect(document.querySelector("[data-empty]")!.textContent).toContain(UI[lang].library.noMatch("zzzz-not-a-part"));
    expect(count()).toBe(t.search.count(0, CATALOG.length));
    fireEvent.click(screen.getByRole("button", { name: t.search.clear }));
    expect(document.querySelectorAll("section[data-part]")).toHaveLength(CATALOG.length);
  });
});

describe("the parts reference's Chinese", () => {
  // Brand and product names, and the bilingual language label, as the app's own Chinese tests allow them.
  const EXTRA = [...PART_TEXT_NAMES, "Vizio", "GitHub", "Arduino", "MicroPython", "Language"];

  /** The page's words: its text and its accessible names, leaving out the URLs' own text (host names are not prose). */
  function words(el: Element): string {
    const clone = el.cloneNode(true) as Element;
    clone.querySelectorAll("[data-url-text]").forEach((n) => n.remove());
    const texts: string[] = [];
    const walk = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) texts.push(walk.currentNode.textContent ?? "");
    const attrs = [clone, ...clone.querySelectorAll("*")].flatMap((e) => ["aria-label", "title", "placeholder"].map((a) => e.getAttribute(a)));
    return [texts.join(" "), ...attrs].filter(Boolean).join(" | ");
  }

  it("has no stray English", () => {
    page("zh");
    const text = words(document.body);
    const stray = strayEnglish(text, EXTRA);
    const where = [...new Set(stray)].slice(0, 4).map((w) => {
      const at = text.search(new RegExp(`(?<![A-Za-z])${w}`));
      return `${w}: ...${text.slice(Math.max(0, at - 40), at + 40)}...`;
    });
    expect(stray, where.join(" ## ")).toEqual([]);
  });
});

describe("the page's header", () => {
  it("starts in the language the app stored, and the language button switches it", () => {
    localStorage.setItem(LANG_KEY, "zh");
    render(
      <ThemeProvider>
        <LangProvider title={{ en: PARTS_REF.en.docTitle, zh: PARTS_REF.zh.docTitle }}>
          <PartsRef />
        </LangProvider>
      </ThemeProvider>,
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(PARTS_REF.zh.title);
    const btn = document.querySelector<HTMLButtonElement>("[data-lang-btn]")!;
    expect(btn.textContent).toBe("EN");
    fireEvent.click(btn);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(PARTS_REF.en.title);
    expect(localStorage.getItem(LANG_KEY)).toBe("en");
    expect(document.title).toBe(PARTS_REF.en.docTitle);
  });
});

describe("what the parts reference says is true", () => {
  const parts: PartDef[] = CATALOG;

  it("a source label names the host and the end of the path, and never invents a title", () => {
    expect(sourceLabel("https://www.example.com/a/b.pdf")).toBe("example.com/a/b.pdf");
    expect(sourceLabel("https://example.com/")).toBe("example.com");
    const long = sourceLabel("https://learn.adafruit.com/adafruit-bme280-humidity-barometric-pressure-temperature-sensor-breakout/pinouts");
    expect(long.startsWith("learn.adafruit.com/…")).toBe(true);
    expect(long.endsWith("/pinouts")).toBe(true);
    for (const p of parts) for (const url of p.sources) expect(sourceLabel(url).length).toBeGreaterThan(3);
  });

  it("the page knows every field of a pin that holds a Figure", () => {
    // A guard that keeps the page up with PinDef: a new Figure-valued field must be shown here before it can be added to a part.
    for (const p of parts) {
      for (const pin of resolvePins(p, defaultSettings(p))) {
        const known = new Set([
          "logic", "maxSignalVolts", "volts", "maxVolts", "maxCurrentMa", "minInVolts", "maxInVolts", "drawMa", "typicalMa",
          "drawsFrom", "usableFraction", "lineMaxMa", "minHigh",
        ]);
        for (const [key, value] of Object.entries(pin)) {
          if (value && typeof value === "object" && "source" in value) expect(known.has(key), `${p.id} ${pin.id}.${key}`).toBe(true);
        }
      }
    }
  });

  it("the guide's parts list links each part to its entry, and the parts section links to the reference", () => {
    render(
      <ThemeProvider>
        <LangProvider initial="en">
          <Guide />
        </LangProvider>
      </ThemeProvider>,
    );
    const links = [...document.querySelectorAll<HTMLAnchorElement>("#parts a[data-part-link]")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual(
      CATEGORY_ORDER.flatMap((c) => CATALOG.filter((p) => p.category === c).map((p) => `./parts.html#${p.id}`)),
    );
    expect(document.querySelector("#parts a[data-parts-reference]")!.getAttribute("href")).toBe("./parts.html");
    expect(screen.getAllByRole("link", { name: GUIDE.en.partsRef })[0].getAttribute("href")).toBe("./parts.html");
  });
});
