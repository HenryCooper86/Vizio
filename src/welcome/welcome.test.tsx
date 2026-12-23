// The overview page: the car and what the checks say about it, the recordings
// and what they are said to show, the counts against the app's own data, its
// Chinese, and where its links go.

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { runChecks } from "../checks";
import { RULE_ORDER } from "../checks/types";
import { canConnect } from "../connect/plan";
import { planWithParts } from "../connect/withParts";
import { addPart } from "../design/commands";
import { newDesign } from "../design/schema";
import { EXAMPLES } from "../examples";
import { LANG_KEY } from "../i18n/lang";
import { LangProvider } from "../i18n/LangProvider";
import { strayEnglish } from "../i18n/testing";
import { UI } from "../i18n/ui";
import { WELCOME } from "../i18n/welcome";
import { CATALOG } from "../parts/catalog";
import { overlaps, pictureModel } from "../picture/model";
import { classifyFragment } from "../share/share";
import { armIn } from "../sim3d/arm";
import { ThemeProvider } from "../ui/ThemeProvider";
import { DEMO_EXAMPLE, SOCKETS, demoCar } from "./demo";
import { VIEWS, viewPicture, wipes } from "./FourWays";
import { ROBOTS } from "./robots";
import { EDITOR_HREF, GUIDE_HREF, PARTS_HREF, WIRING_HREF, Welcome, clipFile, exampleLink, servosIn } from "./Welcome";

const LANGS = ["en", "zh"] as const;
const CLIPS = "src/welcome/clips";

// The page fetches its car lazily. Loaded here first, so the first test to wait
// for it isn't timing how fast a busy machine reads the car's code: a findBy
// gives up after one second.
beforeAll(async () => {
  await import("./RobotCar");
}, 30_000);
beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

function show(initial: "en" | "zh" = "en") {
  return render(
    <ThemeProvider>
      <LangProvider initial={initial} title={{ en: WELCOME.en.docTitle, zh: WELCOME.zh.docTitle }}>
        <Welcome />
      </LangProvider>
    </ThemeProvider>,
  );
}
/** The page once its car has arrived: it is fetched after the page's words. */
async function shown(initial: "en" | "zh" = "en") {
  const page = show(initial);
  await screen.findByRole("group", { name: WELCOME[initial].car.label });
  return page;
}

describe("the overview page", () => {
  it("has one main heading, and a heading for each thing it shows", async () => {
    await shown();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(WELCOME.en.title);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      WELCOME.en.run.title,
      WELCOME.en.robots.title,
      WELCOME.en.views.title,
      WELCOME.en.connect.title,
      WELCOME.en.parts.title(CATALOG.length),
      WELCOME.en.close,
    ]);
  });

  it("says little: under 300 words, the parts' names aside", () => {
    const { container } = show();
    const page = container.cloneNode(true) as HTMLElement;
    page.querySelectorAll(".belts").forEach((el) => el.remove());
    expect(page.textContent!.replace(/([a-z.])([A-Z])/g, "$1 $2").split(/\s+/).length).toBeLessThan(300);
  });

  it("sends its links to the editor, the guide, the parts reference and the wiring guides", () => {
    show();
    const main = screen.getByRole("main");
    const open = within(main).getAllByRole("link", { name: WELCOME.en.openEditor });
    expect(open).toHaveLength(2);
    for (const link of open) expect(link).toHaveAttribute("href", EDITOR_HREF);
    const header = within(screen.getByRole("banner"));
    expect(header.getByRole("link", { name: WELCOME.en.guideLink })).toHaveAttribute("href", GUIDE_HREF);
    expect(header.getByRole("link", { name: WELCOME.en.partsLink })).toHaveAttribute("href", PARTS_HREF);
    expect(document.querySelector("[data-wiring-guides]")).toHaveAttribute("href", WIRING_HREF);
  });

  it("switches to Chinese with one press, sets the title and remembers the choice", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: WELCOME.en.langSwitch }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(WELCOME.zh.title);
    expect(document.title).toBe(WELCOME.zh.docTitle);
    expect(localStorage.getItem(LANG_KEY)).toBe("zh");
  });

  it("leaves no English in its Chinese but names", () => {
    const t = WELCOME.zh;
    const says = [t.title, t.lede, t.fine, t.car.label, t.car.loading, t.car.drag, t.car.tryWrong, t.car.plugInto("VIN"), t.close, t.limits, t.parts.text, t.connect.text, t.connect.clip];
    says.push(...[t.run, t.robots, t.views].flatMap((s) => [s.title, s.text]), ...Object.values(t.robots.names), ...Object.values(t.robots.clips), ...Object.values(t.views.names), ...Object.values(t.views.alts));
    for (const text of says) expect(strayEnglish(text, ["Arduino", "Uno"]), text).toEqual([]);
  });

  it("states the app's own counts: the catalog's parts, the twelve checks, each robot's servos", () => {
    const { container } = show();
    expect(screen.getByRole("heading", { name: new RegExp(`^${CATALOG.length} `) })).toBeInTheDocument();
    expect(RULE_ORDER).toHaveLength(12);
    expect(WELCOME.en.connect.text).toContain("twelve checks");
    expect(WELCOME.zh.connect.text).toContain("十二项检查");
    for (const r of ROBOTS) {
      expect(servosIn(r.example), r.id).toBeGreaterThan(5);
      expect(container.querySelector(`[data-robot="${r.id}"]`)).toHaveTextContent(WELCOME.en.robots.servos(servosIn(r.example)));
    }
  });

  it("shows every part of the catalog once, and once more for the loop, each with its picture", () => {
    const { container } = show();
    const links = [...container.querySelectorAll("[data-part-link]")];
    expect(links.map((a) => a.getAttribute("data-part-link")).sort()).toEqual(CATALOG.map((p) => p.id).sort());
    for (const link of links) {
      expect(link).toHaveAttribute("href", `${PARTS_HREF}#${link.getAttribute("data-part-link")}`);
      expect(link.querySelector("img")?.getAttribute("src"), link.getAttribute("data-part-link")!).toBeTruthy();
    }
    // Moving, and all of it behind one ordinary link: nothing in it takes the keyboard.
    expect(container.querySelector(".belts")).toHaveAttribute("aria-hidden", "true");
    for (const a of container.querySelectorAll(".belts a")) expect(a).toHaveAttribute("tabindex", "-1");
  });
});

describe("the car", () => {
  it("draws no problem when plugged into VIN, and exactly the one problem in 5V, in both languages and both ways round", () => {
    for (const lang of LANGS)
      for (const heading of ["right", "up"] as const) {
        const car = demoCar(lang, heading);
        expect(runChecks(car.plugged.vin, lang)).toEqual([]);
        expect(runChecks(car.plugged["5v"], lang).map((w) => [w.rule, w.severity])).toEqual([["power-wrong-place", "problem"]]);
        expect(runChecks(car.loose, lang).every((w) => w.severity === "todo"), "loose, it is only unfinished").toBe(true);
        for (const id of SOCKETS) expect(car.plugged[id].wires).toHaveLength(car.loose.wires.length + 1);
        // The plugged car is the example, only laid out as a car.
        const example = EXAMPLES.find((e) => e.id === DEMO_EXAMPLE)!.build(lang);
        expect(car.plugged.vin.wires).toHaveLength(example.wires.length);
        expect(car.plugged.vin.parts.map((p) => p.type)).toEqual(example.parts.map((p) => p.type));
      }
  });

  it("lays its parts out with none on another", () => {
    for (const heading of ["right", "up"] as const) {
      const { parts } = pictureModel(demoCar("en", heading).loose, "en");
      parts.forEach((a, i) => parts.slice(i + 1).forEach((b) => expect(overlaps(a.body, b.body), `${a.name} and ${b.name}, ${heading}`).toBe(false)));
    }
  });

  it("stands on three wheels: one on each motor at the back, and a free caster in front", async () => {
    const { container } = await shown();
    const wheels = new Map([...container.querySelectorAll("[data-wheel]")].map((w) => [w.getAttribute("data-wheel")!, /translate\((\S+) (\S+)\)/.exec(w.getAttribute("transform")!)!.slice(1).map(Number)]));
    expect([...wheels.keys()].sort()).toEqual(["caster", "left", "right"]);
    const car = demoCar("en");
    expect(car.motors).toHaveLength(2);
    // Facing right, forward is x: the caster is past every part, on the car's middle line.
    const front = Math.max(...car.loose.parts.map((p) => p.picture!.x));
    expect(wheels.get("caster")![0]).toBeGreaterThan(front);
    for (const id of ["left", "right"]) expect(wheels.get(id)![0]).toBeLessThan(front / 2);
    expect(wheels.get("caster")![1]).toBe(car.loose.parts.find((p) => p.id === car.sensor)!.picture!.y);
  });

  it("stands plugged in and still where motion can't be asked about, and says what the checks say for each pin", async () => {
    const { container } = await shown();
    const car = container.querySelector(".car")!;
    const badge = container.querySelector("[data-badge]")!;
    expect(car).toHaveAttribute("data-car", "vin");
    expect(badge).toHaveTextContent(UI.en.warnings.badge(0, 0));
    expect(car).toHaveClass("is-driving");

    const wrong = screen.getByRole("button", { name: WELCOME.en.car.plugInto("5V") });
    fireEvent.click(wrong);
    expect(wrong).toHaveAttribute("aria-pressed", "true");
    expect(badge).toHaveTextContent(UI.en.warnings.badge(1, 0));
    expect(car).not.toHaveClass("is-driving");
    const [found] = runChecks(demoCar("en").plugged["5v"], "en");
    expect(container.querySelector('[data-rule="power-wrong-place"]')).toHaveTextContent(`${found.what} ${found.fix}`);

    fireEvent.keyDown(screen.getByRole("button", { name: WELCOME.en.car.plugInto("VIN") }), { key: "Enter" });
    expect(badge).toHaveTextContent(UI.en.warnings.badge(0, 0));
    expect(container.querySelector("[data-rule]")).toBeNull();
    expect(car).toHaveClass("is-driving");
  });
});

describe("the recordings", () => {
  const videos = ["run-en", "run-zh", "connect-en-light", "connect-en-dark", "connect-zh-light", "connect-zh-dark", ...ROBOTS.map((r) => `robot-${r.id}`)];

  it("are described, silent, looping and fetched only when needed, each with a poster", () => {
    const { container } = show();
    const clips = [...container.querySelectorAll("video")];
    expect(clips).toHaveLength(2 + ROBOTS.length);
    for (const video of clips) {
      expect(video.getAttribute("aria-label")).toMatch(/^Recording: .{20,}/);
      expect(video.muted).toBe(true);
      expect(video.loop).toBe(true);
      expect(video).toHaveAttribute("preload", "none");
      expect(video).toHaveAttribute("playsinline");
      expect(video.getAttribute("poster")).toBeTruthy();
    }
    for (const l of LANGS) {
      expect(clipFile(`run-${l}`, "mp4")).toBeTruthy();
      for (const t of ["light", "dark"]) for (const kind of ["mp4", "jpg"] as const) expect(clipFile(`connect-${l}-${t}`, kind), `${l} ${t} ${kind}`).toBeTruthy();
    }
  });

  it("are all there, small, and start before they have all arrived", () => {
    for (const name of videos) {
      const file = `${CLIPS}/${name}.mp4`;
      expect(statSync(file).size, name).toBeGreaterThan(40_000);
      expect(statSync(file).size, name).toBeLessThan(1_000_000);
      expect(statSync(`${CLIPS}/${name}.jpg`).size, name).toBeLessThan(300_000);
      const head = readFileSync(file).subarray(0, 4096).toString("latin1");
      expect(head.includes("moov") && !head.slice(0, head.indexOf("moov")).includes("mdat"), `${name} has its index first`).toBe(true);
    }
    for (const view of VIEWS) for (const theme of ["light", "dark"] as const) {
      expect(viewPicture(view, theme), `${view} ${theme}`).toBeTruthy();
      expect(statSync(`${CLIPS}/view-${view}-${theme}.jpg`).size).toBeLessThan(450_000);
    }
    // Nothing left over from an earlier page.
    const known = new Set([...videos.flatMap((n) => [`${n}.mp4`, `${n}.jpg`]), ...VIEWS.flatMap((v) => [`view-${v}-light.jpg`, `view-${v}-dark.jpg`])]);
    expect(readdirSync(CLIPS).filter((f) => !known.has(f))).toEqual([]);
    expect(existsSync("src/welcome/tools/record-clips.mjs")).toBe(true);
  });

  it("open the example they were made on: it exists, has no warnings, and its servos move that robot", async () => {
    expect(new Set(ROBOTS.map((r) => r.example)).size).toBe(ROBOTS.length);
    for (const id of [DEMO_EXAMPLE, ...ROBOTS.map((r) => r.example)]) {
      const design = EXAMPLES.find((e) => e.id === id)!.build("en");
      expect(runChecks(design), id).toEqual([]);
      const link = await exampleLink(id, "https://vizio.test/app", "en");
      expect(link).toMatch(/^https:\/\/vizio\.test\/app#d=/);
      expect(classifyFragment(new URL(link!).hash).kind).toBe("design");
    }
    for (const r of ROBOTS) expect(armIn(EXAMPLES.find((e) => e.id === r.example)!.build("en")), r.id).toBeTruthy();
    expect(await exampleLink("no-such-example", "https://vizio.test/app", "en")).toBeNull();
  });

  it("says only what Connect it for me does: a driver, a battery and 13 wires for a bare motor beside an Uno", () => {
    let d = addPart(newDesign("t"), "arduino-uno-r3", { x: 0, y: 0 }).design;
    const motor = addPart(d, "tt-gear-motor", { x: 400, y: 0 });
    d = motor.design;
    expect(canConnect(d, motor.partId!)).toBe(true);
    const plan = planWithParts(d, motor.partId!);
    if (!("wires" in plan)) throw new Error("no plan");
    expect(plan.wires).toHaveLength(13);
    const added = plan.design.parts.slice(2).map((p) => CATALOG.find((c) => c.id === p.type)!.category).sort();
    expect(added).toEqual(["Drivers", "Power"]);
    expect(runChecks(plan.design)).toEqual([]);
    for (const l of LANGS) expect(WELCOME[l].connect.text).toContain("13");
  });
});

describe("the page in motion", () => {
  /** A browser that can be asked about motion, and has an observer. */
  function browser(reduce: boolean) {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduce && q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} unobserve() {} takeRecords() { return []; } });
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  }

  it("moves where motion is welcome, and one button stops all of it", () => {
    browser(false);
    const { container } = show();
    const page = container.querySelector(".welcome")!;
    expect(page).toHaveAttribute("data-moving", "yes");
    expect(container.querySelector<HTMLVideoElement>('[data-clip="run"] video')!.controls).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: WELCOME.en.stopMotion }));
    expect(page).toHaveAttribute("data-moving", "no");
    expect(container.querySelector<HTMLVideoElement>('[data-clip="run"] video')!.controls).toBe(true);
    expect(container.querySelector<HTMLVideoElement>(".lineup video")!.controls, "a link holds no controls").toBe(false);
    expect(screen.getByRole("button", { name: WELCOME.en.startMotion })).toBeInTheDocument();
  });

  it("starts still where the system asks for less motion, with the four views side by side", () => {
    browser(true);
    const { container } = show();
    expect(container.querySelector(".welcome")).toHaveAttribute("data-moving", "no");
    expect(container.querySelector("[data-ways]")).toHaveAttribute("data-ways", "all");
    expect(container.querySelectorAll("[data-view] figcaption")).toHaveLength(4);
  });

  it("wipes one view in at a time, and holds each still between", () => {
    expect(wipes(0)).toEqual([0, 0, 0]);
    expect(wipes(1)).toEqual([1, 1, 1]);
    expect(wipes(1 / 6)[0]).toBeCloseTo(0.5);
    expect(wipes(1 / 3)).toEqual([1, 0, 0]);
    for (let at = 0; at <= 1; at += 0.01) expect(wipes(at).filter((k) => k > 0 && k < 1).length).toBeLessThanOrEqual(1);
  });

  it("starts no animation outside reduced motion's guard and the page's own switch", () => {
    const css = readFileSync("src/welcome/welcome.css", "utf8");
    const guard = css.indexOf("@media (prefers-reduced-motion: no-preference)");
    expect(css.slice(0, guard)).not.toMatch(/animation\s*:/);
    for (const line of css.split("\n").filter((l) => /animation(-name)?\s*:/.test(l))) expect(line).toContain('.welcome[data-moving="yes"]');
  });
});
