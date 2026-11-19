// The overview page: its structure, the counts it states against the app's
// own data, its Chinese, and where its buttons go.

import { readFileSync, statSync } from "node:fs";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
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
  it("has one main heading, the screenshot with its description, and a heading for every section", () => {
    show();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(WELCOME.en.title);
    expect(screen.getByRole("img", { name: WELCOME.en.shotAlt })).toBeInTheDocument();
    const h2 = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(h2).toEqual([
      WELCOME.en.cases.title,
      WELCOME.en.checks.title,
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

  it("says the same things in both languages: the same number of checks, steps and limits", () => {
    expect(WELCOME.zh.checks.cards).toHaveLength(WELCOME.en.checks.cards.length);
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

  it("says the same four cases and eight more features in Chinese", () => {
    expect(WELCOME.zh.cases.items.map((c) => [c.clip, c.example])).toEqual(WELCOME.en.cases.items.map((c) => [c.clip, c.example]));
    for (const item of WELCOME.zh.cases.items) expect(item.points).toHaveLength(3);
    expect(WELCOME.zh.more.cards).toHaveLength(WELCOME.en.more.cards.length);
    expect(WELCOME.en.more.cards).toHaveLength(8);
  });

  it("shows everything without a script to reveal it: nothing is marked ready in a browser with no observer", () => {
    show();
    expect(document.documentElement.dataset.revealReady).toBeUndefined();
  });
});
