// The overview page: its structure, the counts it states against the app's
// own data, its Chinese, and where its buttons go.

import { readFileSync, statSync } from "node:fs";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { GUIDE } from "../i18n/guide";
import { UI } from "../i18n/ui";
import { checkAnchor } from "../guide/ids";
import { MISTAKES, applyMistake, demoCar } from "./demo";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { runChecks } from "../checks";
import { RULE_ORDER } from "../checks/types";
import { EXAMPLES } from "../examples";
import { LANG_KEY } from "../i18n/lang";
import { LangProvider } from "../i18n/LangProvider";
import { WELCOME } from "../i18n/welcome";
import { CATALOG } from "../parts/catalog";
import { classifyFragment } from "../share/share";
import { TUTORIALS } from "../tutorial/defs";
import { ThemeProvider } from "../ui/ThemeProvider";
import { EDITOR_HREF, GUIDE_HREF, PARTS_HREF, STATS, Welcome, exampleLink } from "./Welcome";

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
  it("has one main heading, the live diagram with its description, and a heading for every section", async () => {
    show();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(WELCOME.en.title);
    // The demonstration is fetched after the page's words: until then its place says so.
    expect(await screen.findByRole("img", { name: WELCOME.en.demo.diagramLabel })).toBeInTheDocument();
    const h2 = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(h2).toEqual([
      WELCOME.en.demo.title,
      WELCOME.en.cases.title,
      WELCOME.en.build.title,
      WELCOME.en.checks.title,
      WELCOME.en.parts.title(CATALOG.length),
      WELCOME.en.route.title,
      WELCOME.en.more.title,
      WELCOME.en.limits.title,
      WELCOME.en.close,
    ]);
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

  it("says the same things in both languages: the same mistakes, steps and limits", () => {
    expect(Object.keys(WELCOME.zh.demo.mistakes)).toEqual(Object.keys(WELCOME.en.demo.mistakes));
    expect(WELCOME.zh.route.steps(1)).toHaveLength(WELCOME.en.route.steps(1).length);
    expect(WELCOME.zh.limits.items).toHaveLength(WELCOME.en.limits.items.length);
  });

  it("shows the app's own counts under the hero, each with what it counts", () => {
    expect(STATS).toEqual({ examples: EXAMPLES.length, parts: CATALOG.length, checks: RULE_ORDER.length, tutorials: TUTORIALS.length });
    const { container } = show();
    for (const key of ["examples", "parts", "checks", "tutorials"] as const) {
      const cell = container.querySelector(`[data-stat="${key}"]`)!;
      expect(cell.querySelector("dt")).toHaveTextContent(String(STATS[key]));
      expect(cell.querySelector("dd")).toHaveTextContent(WELCOME.en.stats[key]);
    }
  });

  it("shows four recorded cases, each a described, silent, lazy video with a poster and a button to its example", () => {
    const { container } = show();
    const cases = [...container.querySelectorAll("[data-case]")];
    expect(cases.map((c) => c.getAttribute("data-case"))).toEqual(["warnings", "simulate", "robot", "bench"]);
    for (const [i, el] of cases.entries()) {
      const item = WELCOME.en.cases.items[i];
      const video = el.querySelector("video")!;
      expect(video).toHaveAttribute("aria-label", item.clipLabel);
      expect(item.clipLabel).toMatch(/^Recording: .{20,}/);
      expect(video.muted).toBe(true);
      expect(video.loop).toBe(true);
      expect(video).toHaveAttribute("preload", "none");
      expect(video).toHaveAttribute("playsinline");
      expect(video.controls).toBe(true);
      expect(video.getAttribute("poster")).toBeTruthy();
      expect(within(el as HTMLElement).getByRole("link", { name: WELCOME.en.cases.open })).toHaveAttribute("data-example", item.example);
      expect(el.querySelectorAll("li")).toHaveLength(3);
    }
  });

  it("keeps the recordings present and small", () => {
    let total = 0;
    for (const name of ["warnings", "simulate", "robot", "bench"]) {
      const size = statSync(`src/welcome/clips/${name}.mp4`).size;
      expect(size, `${name}.mp4`).toBeGreaterThan(50_000);
      expect(size, `${name}.mp4`).toBeLessThan(1_000_000);
      expect(statSync(`src/welcome/clips/${name}.jpg`).size, `${name}.jpg`).toBeLessThan(300_000);
      // An MP4 that starts with its index plays before it has all arrived.
      const head = readFileSync(`src/welcome/clips/${name}.mp4`).subarray(0, 4096).toString("latin1");
      expect(head.includes("moov") && !head.slice(0, head.indexOf("moov")).includes("mdat"), `${name}.mp4 has its index first`).toBe(true);
      total += size;
    }
    expect(total).toBeLessThan(2_500_000);
  });

  it("opens each case's example: the examples exist, and the link is a share link to the editor", async () => {
    for (const item of WELCOME.en.cases.items) {
      expect(EXAMPLES.some((e) => e.id === item.example), item.example).toBe(true);
      const link = await exampleLink(item.example, "https://vizio.test/app", "en");
      expect(link).toMatch(/^https:\/\/vizio\.test\/app#d=/);
      expect(classifyFragment(new URL(link!).hash).kind).toBe("design");
    }
    expect(await exampleLink("no-such-example", "https://vizio.test/app", "en")).toBeNull();
  });

  it("says only what is true of the examples the recordings use", () => {
    const car = EXAMPLES.find((e) => e.id === "obstacle-car")!.build("en");
    expect(runChecks(car), "the car starts with no warnings, as the recording's badge says").toEqual([]);
    const ground = car.wires.find((w) => {
      const ends = [w.a, w.b].map((end) => car.parts.find((part) => part.id === end.part)?.type);
      return ends.includes("hc-sr04") && [w.a, w.b].some((end) => car.parts.find((part) => part.id === end.part)?.type === "hc-sr04" && /gnd/i.test(end.pin));
    });
    expect(ground, "the sensor has a ground wire to remove").toBeTruthy();
    const without = { ...car, wires: car.wires.filter((w) => w !== ground) };
    const found = runChecks(without);
    expect(found).toHaveLength(1);
    expect(found[0].rule).toBe("unfinished");
    const arm = EXAMPLES.find((e) => e.id === "esp32-robot-arm")!.build("en");
    expect(arm.parts.filter((part) => part.type === "sg90"), "the robot arm example drives four servos").toHaveLength(4);
  });

  it("says the same four cases, fifteen build features and fifteen more in Chinese", () => {
    expect(WELCOME.zh.cases.items.map((c) => [c.clip, c.example])).toEqual(WELCOME.en.cases.items.map((c) => [c.clip, c.example]));
    for (const item of WELCOME.zh.cases.items) expect(item.points).toHaveLength(3);
    expect(WELCOME.zh.more.cards).toHaveLength(WELCOME.en.more.cards.length);
    expect(WELCOME.en.more.cards).toHaveLength(15);
    expect(WELCOME.zh.build.cards).toHaveLength(WELCOME.en.build.cards.length);
    expect(WELCOME.en.build.cards).toHaveLength(15);
    expect(WELCOME.zh.limits.items).toHaveLength(WELCOME.en.limits.items.length);
  });

  it("lists what comes after the wiring, one card per feature, under its own heading", () => {
    const { container } = show();
    const cards = [...container.querySelectorAll("[data-build] li h3")].map((h) => h.textContent);
    expect(cards).toEqual(WELCOME.en.build.cards.map((c) => c.title));
    expect(cards).toContain("Connect it for me");
    expect(cards).toContain("A KiCad schematic");
  });

  it("shows everything without a script to reveal it: the markup carries no mark of the motion, and nothing is marked ready in a browser with no observer", () => {
    const { container } = show();
    expect(document.documentElement.dataset.revealReady).toBeUndefined();
    expect(container.querySelector("[data-reveal]")).toBeNull();
  });

  it("hides only what the reveal has marked, only while it is ready, and never with reduced motion", () => {
    const css = readFileSync("src/welcome/welcome.css", "utf8");
    const hiding = css.split("\n").filter((line) => /opacity:\s*0/.test(line));
    expect(hiding.length).toBeGreaterThan(0);
    for (const line of hiding) expect(line).toMatch(/\[data-reveal-ready\].*\[data-reveal=""\]/);
    const motion = css.slice(css.indexOf("@media (prefers-reduced-motion: no-preference)"));
    expect(css.indexOf("opacity: 0")).toBeGreaterThan(css.indexOf("@media (prefers-reduced-motion: no-preference)"));
    expect(motion).toContain("animation: welcome-beckon");
    expect(css.slice(0, css.indexOf("@media (prefers-reduced-motion: no-preference)"))).not.toMatch(/animation:/);
  });

  it("marks the sections and watches them where the browser can, and lets go when the page goes", () => {
    const watched: Element[] = [];
    class Watch { observe(el: Element) { watched.push(el); } disconnect() {} unobserve() {} takeRecords() { return []; } }
    vi.stubGlobal("IntersectionObserver", Watch);
    try {
      const { container, unmount } = show();
      expect(document.documentElement.dataset.revealReady).toBe("");
      const marked = [...container.querySelectorAll("[data-reveal]")];
      expect(marked.length).toBeGreaterThan(20);
      // The recordings are watched too, by useClips; count only what the reveal marked.
      expect(new Set(watched.filter((el) => el.hasAttribute("data-reveal"))).size).toBe(marked.length);
      expect(container.querySelector(".welcome-hero [data-reveal], .welcome-demo [data-reveal]")).toBeNull();
      unmount();
      expect(document.documentElement.dataset.revealReady).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("lists all twelve checks by the guide's own names, each a link to its row in the guide", () => {
    const { container } = show();
    const rows = [...container.querySelectorAll("[data-check]")];
    expect(rows.map((row) => row.getAttribute("data-check"))).toEqual([...RULE_ORDER]);
    for (const rule of RULE_ORDER) {
      const row = container.querySelector(`[data-check="${rule}"]`) as HTMLElement;
      const link = within(row).getByRole("link", { name: GUIDE.en.warnings.rules[rule].name });
      expect(link).toHaveAttribute("href", `${GUIDE_HREF}#${checkAnchor(rule)}`);
      expect(row).toHaveTextContent(GUIDE.en.warnings.rules[rule].what);
    }
  });

  it("draws every part of the catalog on its shelf, each with its picture and a link to its entry in the parts reference", () => {
    const { container } = show();
    const links = [...container.querySelectorAll("[data-part-link]")];
    expect(links.map((a) => a.getAttribute("data-part-link"))).toEqual(CATALOG.map((part) => part.id));
    for (const part of CATALOG) {
      const link = container.querySelector(`[data-part-link="${part.id}"]`) as HTMLAnchorElement;
      expect(link).toHaveAttribute("href", `${PARTS_HREF}#${part.id}`);
      expect(link).toHaveTextContent(part.name);
      expect(link.querySelector("img")?.getAttribute("src"), part.id).toBeTruthy();
    }
  });
});

describe("the live demonstration", () => {
  const expected = { motor: "motor-on-pin", volts: "power-wrong-place", ground: "missing-ground" } as const;

  it("starts from a car with no warnings, and each mistake raises exactly the one problem it names, in both languages", () => {
    for (const lang of ["en", "zh"] as const) {
      const car = demoCar(lang);
      expect(runChecks(car, lang)).toEqual([]);
      for (const id of MISTAKES) {
        const found = runChecks(applyMistake(car, id), lang);
        expect(found.map((w) => [w.rule, w.severity]), `${id} (${lang})`).toEqual([[expected[id], "problem"]]);
        expect(found[0].wires.length, `${id} names its wires`).toBeGreaterThan(0);
      }
    }
  });

  it("changes one wire at a time: a mistake takes one wire out and puts at most one in", () => {
    const car = demoCar("en");
    for (const id of MISTAKES) {
      const changed = applyMistake(car, id);
      const kept = changed.wires.filter((w) => car.wires.some((c) => c.id === w.id));
      expect(car.wires.length - kept.length, id).toBe(1);
      expect(changed.wires.length - kept.length, id).toBeLessThanOrEqual(1);
      expect(changed.parts).toEqual(car.parts);
    }
  });

  it("says what the checks say: the badge and the warning's own words appear on a press, and go on Put it right", async () => {
    const { container } = show();
    await screen.findByRole("img", { name: WELCOME.en.demo.diagramLabel });
    const badge = container.querySelector("[data-badge]")!;
    expect(badge).toHaveTextContent(UI.en.warnings.badge(0, 0));
    expect(container.querySelector("[data-readout]")).toHaveTextContent(WELCOME.en.demo.calm);
    for (const id of MISTAKES) {
      const button = screen.getByRole("button", { name: WELCOME.en.demo.mistakes[id] });
      fireEvent.click(button);
      expect(button).toHaveAttribute("aria-pressed", "true");
      expect(badge).toHaveTextContent(UI.en.warnings.badge(1, 0));
      const row = container.querySelector("[data-readout] [data-rule]") as HTMLElement;
      expect(row.getAttribute("data-rule")).toBe(expected[id]);
      expect(within(row).getByRole("link", { name: UI.en.warnings.learnMore })).toHaveAttribute("href", `${GUIDE_HREF}#${checkAnchor(expected[id])}`);
      expect(container.querySelectorAll('[data-warning="true"]').length, `${id} marks its parts on the diagram`).toBeGreaterThan(0);
    }
    fireEvent.click(screen.getByRole("button", { name: WELCOME.en.demo.reset }));
    expect(badge).toHaveTextContent(UI.en.warnings.badge(0, 0));
    expect(container.querySelector('[data-warning="true"]')).toBeNull();
    expect(screen.queryByRole("button", { name: WELCOME.en.demo.reset })).toBeNull();
  });

  it("opens the same example in the editor from under the diagram", () => {
    show();
    expect(screen.getByRole("link", { name: WELCOME.en.demo.open })).toHaveAttribute("data-example", "obstacle-car");
  });
});
