// @vitest-environment node
// The wiring guides (R181): what a page says must be what the app's own code
// worked out, on every page. Node environment: the pages are made at build
// time, by Node.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { PART_TEXT_NAMES, strayEnglish } from "../i18n/testing";
import { CATALOG, getPart } from "../parts/catalog";
import { starterGap, starterProgram } from "../program/starterProgram";
import { decodeShare } from "../share/share";
import { usbSerialPins } from "../parts/serialPorts";
import { resolvePins } from "../parts/types";
import { partBox } from "../ui/layout";
import { indexPath, pairPath, pairSlug, SITE, wiringOf, wiringPairs, workOut } from "./pairs";
import { renderPairPage, WIRING_CSS, WIRING_CSS_PATH } from "./pages";
import { siteStylesheets } from "./prerender";
import { sitemapPaths, wiringFile, wiringSite, withWiringPages } from "./site";

const SHEETS = ["/assets/styles-abc.css", "/assets/page-def.css"];
const pair = (part: string, board: string) => wiringOf(getPart(part)!, getPart(board)!)!;
const page = async (part: string, board: string, zh = false) => (await wiringFile(pairPath(pairSlug(part, board), zh ? "zh" : "en"), SHEETS))!.body;
/** A page's words: no markup, no drawing, no code listing. */
const words = (html: string) =>
  html
    .slice(html.indexOf("<main"))
    .replace(/<svg[\s\S]*?<\/svg>/g, " ")
    .replace(/<pre>[\s\S]*?<\/pre>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ");

describe("the pairs", () => {
  const all = wiringPairs();

  it("is every part that is not a board or a supply, on every board", () => {
    const boards = CATALOG.filter((p) => p.category === "Boards");
    const parts = CATALOG.filter((p) => p.category !== "Boards" && p.category !== "Power");
    expect(boards).toHaveLength(14);
    // A part with no page has nothing "Connect it for me" can do with a board
    // alone: it takes a cable, or sits between two other parts.
    const paged = parts.filter((part) => all.some((p) => p.part.id === part.id));
    for (const part of parts) for (const board of boards) expect(wiringOf(part, board) !== null, `${part.id} on ${board.id}`).toBe(paged.includes(part));
    expect(paged).toHaveLength(59);
    expect(all).toHaveLength(paged.length * boards.length);
    expect(new Set(all.map((p) => p.slug)).size).toBe(all.length);
    for (const p of all) expect(p.slug).toMatch(/^[a-z0-9-]+-on-[a-z0-9-]+$/);
  });

  it("has an address per language, and the index is a folder", () => {
    expect(pairPath("sg90-on-arduino-uno-r3", "en")).toBe("/wiring/sg90-on-arduino-uno-r3.html");
    expect(pairPath("sg90-on-arduino-uno-r3", "zh")).toBe("/wiring/zh/sg90-on-arduino-uno-r3.html");
    expect(indexPath("en")).toBe("/wiring/");
    expect(indexPath("zh")).toBe("/wiring/zh/");
  });

  it("gives the same design on every run, ids and dates included", () => {
    for (const [part, board] of [["hc-sr04", "arduino-uno-r3"], ["l298n", "raspberry-pi-5"], ["sg90", "esp32-devkitc"]]) {
      const again = workOut(getPart(part)!, getPart(board)!)!;
      expect(again).not.toBe(pair(part, board));
      expect(JSON.stringify(again.plan.design)).toBe(JSON.stringify(pair(part, board).plan.design));
    }
  });
});

describe("what every page claims", () => {
  // One pass over all 574 plans: the claims a page makes without a person reading it.
  const results = wiringPairs().map((p) => wiringOf(p.part, p.board)!);

  it("has a plan for every pair", () => {
    for (const r of results) expect(r, "a pair without a plan").toBeTruthy();
  });

  it("says 'all twelve checks pass' only of a design the checks pass", () => {
    const complete = results.filter((r) => r.plan.complete);
    expect(complete.length).toBeGreaterThan(250);
    for (const r of complete) expect(runChecks(r.plan.design), r.pair.slug).toEqual([]);
  });

  it("words a page as passing only from the plan's verdict, not from having no pin left", () => {
    // No page is like this today (the test above), but the words must not depend on that.
    const r = results.find((x) => x.plan.complete)!;
    const unsettled = { ...r, plan: { ...r.plan, complete: false } };
    const html = renderPairPage(unsettled, "en", { stylesheets: [] }, []);
    expect(html).not.toMatch(/checks pass|passed by Vizio/);
    expect(html).toContain("still have something to say");
    expect(renderPairPage(r, "en", { stylesheets: [] }, [])).toMatch(/All twelve of Vizio&#x27;s wiring checks pass/);
  });

  it("draws no wire the checks raise a problem about, complete or not", () => {
    for (const r of results) {
      const problems = runChecks(r.plan.design).filter((w) => w.severity === "problem");
      expect(problems.map((w) => w.what), r.pair.slug).toEqual([]);
    }
  });

  it("holds the two parts and only the ones the plan says it added, none over another, with every wire listed", () => {
    for (const r of results) {
      const d = r.plan.design;
      expect(d.parts.map((p) => p.type).slice(0, 2), r.pair.slug).toEqual([r.pair.board.id, r.pair.part.id]);
      expect(d.parts.map((p) => p.id), r.pair.slug).toEqual([r.boardId, r.partId, ...r.plan.added]);
      expect(r.plan.wires.length, r.pair.slug).toBe(d.wires.length);
      const boxes = d.parts.map((p) => ({ x: p.x, y: p.y, width: partBox(p).width, height: partBox(p).height }));
      for (const [i, a] of boxes.entries())
        for (const b of boxes.slice(i + 1))
          expect(a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height, r.pair.slug).toBe(false);
    }
  });

  it("gives a reason for every page that asks for more than the two parts", () => {
    const more = results.filter((r) => r.plan.added.length);
    expect(more.length).toBeGreaterThan(150);
    for (const r of more) expect(r.plan.complete && r.why.length > 0, r.pair.slug).toBe(true);
  });

  it("puts no part on a serial pin the board's own USB chip holds", () => {
    for (const r of results) {
      const held = usbSerialPins(r.pair.board.id);
      const used = r.plan.design.wires.flatMap((w) => [w.a, w.b]).filter((e) => e.part === r.boardId && held.includes(e.pin));
      expect(used, r.pair.slug).toEqual([]);
    }
  });

  it("gives every pin it leaves a reason", () => {
    for (const r of results) {
      if (!r.plan.complete) expect(r.plan.left.length, r.pair.slug).toBeGreaterThan(0);
      for (const l of r.plan.left) if (l.why === "check") expect(l.turnedDown, `${r.pair.slug} ${l.pin}`).toBeTruthy();
    }
  });
});

describe("a page", () => {
  it("of a part that wires straight on: the pins, the code and a link that opens the same design", async () => {
    const html = await page("hc-sr04", "arduino-uno-r3");
    expect(html).toContain("<h1>How to wire the HC-SR04 ultrasonic sensor to the Arduino Uno R3</h1>");
    expect(html).toContain('data-wiring-lead="complete"');
    const text = words(html);
    expect(text).toContain("connects straight to the Arduino Uno R3 with 4 wires");
    for (const row of ["GND GND Ground", "VCC 5V Power", "Trig D2 Signal", "Echo D4 Signal"]) expect(text).toContain(row);
    expect(html).toContain("const int HC_SR04_TRIG = 2;");
    expect(html).not.toContain('id="left"');

    const link = /data-open-wiring="" href="([^"]+)"|href="([^"]+)" data-open-wiring=""/.exec(html)!;
    const href = link[1] ?? link[2];
    expect(href.startsWith("/app#d=")).toBe(true);
    const opened = await decodeShare(href.slice("/app#d=".length));
    expect(opened.wires).toEqual(pair("hc-sr04", "arduino-uno-r3").plan.design.wires);
    expect(runChecks(opened)).toEqual([]);
  });

  it("of a part that needs a level shifter here: the shifter, the check's own words for why, and no wire straight on", async () => {
    const html = await page("hc-sr04", "raspberry-pi-5");
    const text = words(html);
    expect(html).toContain('data-wiring-lead="complete"');
    expect(text).toContain("with 8 wires and one more part: Logic level shifter (4-channel).");
    expect(text).toContain("changes the voltage of Echo between the HC-SR04 ultrasonic sensor and the board.");
    const echo = pair("hc-sr04", "raspberry-pi-5").why.find((l) => l.pin === "echo")!;
    expect(echo.why).toBe("check");
    expect(echo.turnedDown!.rule).toBe("voltage-mismatch");
    for (const said of [echo.turnedDown!.what, echo.turnedDown!.why, echo.turnedDown!.fix]) expect(text).toContain(said);
    expect(text).toMatch(/HC-SR04 ultrasonic sensor · Echo Logic level shifter \(4-channel\) · HV1 Signal/);
    expect(text).not.toMatch(/· Echo Raspberry Pi 5 ·/);
  });

  it("of a servo: the battery it needs, what it powers, and the current check's reason", async () => {
    const text = words(await page("sg90", "arduino-uno-r3"));
    expect(text).toContain("and one more part: 4×AA battery pack.");
    expect(text).toMatch(/4×AA battery pack : powers SG90 micro servo · /);
    expect(text).toContain("more than Arduino Uno R3's 5V can supply");
  });

  it("of a part nothing in the catalog can power: the supply left, with what it needs", async () => {
    const html = await page("mg996r", "arduino-uno-r3");
    expect(html).toContain('data-wiring-lead="partial"');
    expect(html).toContain('id="left"');
    expect(html).not.toContain('id="needs"');
  });

  it("of a driver: the motor supply is said to need a battery, in the page's words", async () => {
    const text = words(await page("l298n", "arduino-uno-r3"));
    expect(text).toContain("+12V: this is the supply for the motors, so it needs a battery or power supply that gives 7–12 V, not a board pin.");
    expect(text).not.toContain("press the button");
  });

  it("of a bare motor: a driver and a supply, why, and the other drivers of its kind on this board", async () => {
    const dc = await page("tt-gear-motor", "arduino-uno-r3");
    expect(dc).toContain('data-wiring-lead="complete"');
    expect(words(dc)).toContain("2 more parts: TB6612FNG motor driver and 4×AA battery pack.");
    expect(words(dc)).toContain("gives the TT gear motor the current a board pin can't.");
    expect(words(dc)).toContain("M+, M−: a motor runs from a motor driver's outputs, never straight from a pin of the Arduino Uno R3.");
    const drivers = (html: string) => [.../data-wiring-drivers="">(.*?)<\/ul>/.exec(html)![1].matchAll(/href="\/wiring\/([a-z0-9-]+)-on-arduino-uno-r3\.html"/g)].map((m) => m[1]);
    expect(drivers(dc)).toEqual(["l298n", "tb6612fng", "drv8833"]);
    expect(drivers(await page("nema17-stepper", "arduino-uno-r3"))).toEqual(["a4988", "drv8825"]);
  });

  it("of an analog part on a board with no analog input says so", async () => {
    expect(words(await page("potentiometer-10k", "raspberry-pi-5"))).toContain("this pin gives an analog voltage, and the Raspberry Pi 5 has no analog input");
    expect(words(await page("potentiometer-10k", "arduino-uno-r3"))).not.toContain("analog input");
  });

  it("says what it is and is not, and links its neighbours, its other language and the parts reference", async () => {
    const html = await page("hc-sr04", "arduino-uno-r3");
    expect(words(html)).toContain("This page was worked out, not written by hand");
    expect(words(html)).toContain("They are not a guarantee that a design is safe");
    expect(html).toContain(`<link rel="canonical" href="${SITE}/wiring/hc-sr04-on-arduino-uno-r3.html"/>`);
    expect(html).toContain(`hrefLang="zh-CN" href="${SITE}/wiring/zh/hc-sr04-on-arduino-uno-r3.html"`);
    expect(html).toContain('href="/wiring/hc-sr04-on-raspberry-pi-5.html"');
    expect(html).toContain('href="/wiring/sg90-on-arduino-uno-r3.html"');
    expect(html).toContain('href="/parts.html#hc-sr04"');
    expect(html).toContain('href="/parts.html#arduino-uno-r3"');
    expect(html).toContain("github.com/HenryCooper86/Vizio/issues/new?template=wrong-part.yml");
    expect(html).toContain(encodeURIComponent(`${SITE}/wiring/hc-sr04-on-arduino-uno-r3.html`));
    expect(html).toContain('<html lang="en">');
  });

  it("says to free the upload pin, where a part is on it", async () => {
    expect(words(await page("ld19-lidar", "arduino-uno-r3"))).toContain("Take the wire off D0 while you upload a sketch");
    expect(await page("hc-sr04", "arduino-uno-r3")).not.toContain("data-wiring-upload");
    expect(await page("ld19-lidar", "arduino-mega-2560-r3")).not.toContain("data-wiring-upload");
  });

  it("runs no script but the theme reader, and loads nothing from another host", async () => {
    const html = await page("hc-sr04", "arduino-uno-r3");
    expect(html.match(/<script/g)).toHaveLength(1);
    expect(html).not.toMatch(/<script[^>]+src=/);
    const loaded = [...html.matchAll(/<(?:link rel="(?:stylesheet|icon|apple-touch-icon)"|img|script)[^>]*(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
    for (const url of loaded) expect(url.startsWith("/"), url).toBe(true);
    expect(html.match(/<link rel="stylesheet" href="([^"]+)"/g)).toEqual([...SHEETS, WIRING_CSS_PATH].map((s) => `<link rel="stylesheet" href="${s}"`));
  });

  it("shows a whole starter program where one can be written, and says why where not", async () => {
    const sonar = await page("hc-sr04", "arduino-uno-r3");
    expect(sonar).toContain('data-wiring-code="starter"');
    expect(sonar).toContain("void loop() {");
    const radio = await page("nrf24l01", "arduino-uno-r3");
    expect(radio).toContain('data-wiring-code="setup"');
    expect(words(radio)).toContain("There is no starter program for this one: a radio needs a second radio to talk to");
    for (const p of wiringPairs()) {
      const r = wiringOf(p.part, p.board)!;
      const program = starterProgram(r.plan.design, r.boardId, "en");
      // Every guide has one or the other, and a program leaves none of the page's parts out.
      if (program) expect(program.left, p.slug).toEqual([]);
      // (An analog part on a board with no analog input isn't wired at all: "What is left" says why.)
      else expect(starterGap(r.plan.design, r.boardId, r.partId, "en") ?? r.plan.left[0]?.why, p.slug).toBeTruthy();
    }
  });

  it("says which switch the board needs set, and opens with it set", async () => {
    const html = await page("gps-neo6m", "rdk-s100");
    expect(words(html)).toContain("This wiring needs a switch on the RDK S100 set first. 40PIN switch (SW6): UART2 on pins 8 and 10.");
    const r = pair("gps-neo6m", "rdk-s100");
    expect(r.plan.design.parts.find((p) => p.id === r.boardId)!.settings.sw).toBe("uart");
    expect(await page("hc-sr04", "rdk-s100")).not.toContain("data-wiring-setting");
  });

  it("in Chinese has no English left but names, pin labels and code", async () => {
    for (const [part, board] of [["hc-sr04", "raspberry-pi-5"], ["l298n", "arduino-uno-r3"], ["tt-gear-motor", "esp32-devkitc"], ["potentiometer-10k", "raspberry-pi-4"], ["ws2812b-strip", "esp32-devkitc"], ["mg996r", "arduino-uno-r3"], ["ssd1306-oled-i2c", "pi-pico-2"], ["nrf24l01", "arduino-uno-r3"], ["gps-neo6m", "rdk-s100"], ["photoresistor-ky018", "rdk-x3"]]) {
      const html = await page(part, board, true);
      expect(html).toContain('<html lang="zh-CN">');
      const r = wiringOf(getPart(part)!, getPart(board)!, "zh")!;
      const labels = r.plan.design.parts.flatMap((p) => resolvePins(getPart(p.type)!, p.settings).map((pin) => pin.label));
      const names = [...CATALOG.map((p) => p.name), ...labels, "Vizio", "Arduino", "MicroPython", "gpiozero", "Hobot.GPIO", "Python"];
      expect(strayEnglish(words(html), [...PART_TEXT_NAMES, ...names]), `${part} on ${board}`).toEqual([]);
    }
  });
});

describe("the index", () => {
  it("links every page once and marks the ones that leave a pin", async () => {
    const html = (await wiringFile("/wiring/", SHEETS))!.body;
    const all = wiringPairs();
    const links = [...html.matchAll(/href="(\/wiring\/[a-z0-9-]+-on-[a-z0-9-]+\.html)"/g)].map((m) => m[1]);
    expect(links.sort()).toEqual(all.map((p) => pairPath(p.slug, "en")).sort());
    expect(words(html)).toContain(`${all.length} pages: ${all.length / 14} parts on 14 boards`);
    expect(html).toMatch(/href="\/wiring\/mg996r-on-arduino-uno-r3\.html">Arduino Uno R3<\/a>\*/);
    expect(html).toMatch(/href="\/wiring\/bme280-on-arduino-uno-r3\.html">Arduino Uno R3<\/a><\/li>/);
  });

  it("in Chinese links the Chinese pages", async () => {
    const html = (await wiringFile("/wiring/zh/", SHEETS))!.body;
    expect(html).toContain('href="/wiring/zh/sg90-on-arduino-uno-r3.html"');
    expect(html).not.toContain('href="/wiring/sg90-on-arduino-uno-r3.html"');
  });
});

describe("the files of a build", () => {
  it("answers the addresses a server would, and nothing else", async () => {
    const same = async (a: string, b: string) => expect((await wiringFile(a, SHEETS))?.body).toBe((await wiringFile(b, SHEETS))!.body);
    await same("/wiring", "/wiring/index.html");
    await same("/wiring/zh", "/wiring/zh/index.html");
    await same("/wiring/sg90-on-arduino-uno-r3", "/wiring/sg90-on-arduino-uno-r3.html");
    await same("/wiring/sg90-on-arduino-uno-r3.html?x=1", "/wiring/sg90-on-arduino-uno-r3.html");
    expect(await wiringFile(WIRING_CSS_PATH, SHEETS)).toEqual({ type: "text/css", body: WIRING_CSS.trimStart() });
    expect(await wiringFile("/wiring/no-such-part-on-arduino-uno-r3.html", SHEETS)).toBeNull();
    expect(await wiringFile("/wiring/arduino-uno-r3-on-arduino-uno-r3.html", SHEETS)).toBeNull();
  });

  it("is every page in both languages, the two indexes and the stylesheet, small enough to ship", async () => {
    const files = await wiringSite(SHEETS);
    const pairs = wiringPairs().length;
    expect(files.size).toBe(pairs * 2 + 3);
    expect(files.has("/wiring/index.html") && files.has("/wiring/zh/index.html") && files.has(WIRING_CSS_PATH)).toBe(true);
    let bytes = 0;
    for (const [path, body] of files) {
      bytes += Buffer.byteLength(body);
      // A page a phone on a slow line still opens at once. An index is one link for each part on each board, so it
      // grows with the catalog (80 KB in Chinese at R205's 826 pairs); it gets twice the room, and compresses well.
      const index = path.endsWith("/index.html");
      expect(Buffer.byteLength(body), path).toBeLessThan(index ? 160_000 : 80_000);
    }
    // The whole set is uploaded with every release: about 41 MB before R196's screens and HUD parts, which add
    // a page per board each. The per-page cap above is what a reader feels; this one only catches a runaway.
    expect(bytes).toBeLessThan(80e6);
  }, 120_000);

  it("styles with the site's tokens only: no colour of its own", () => {
    expect(WIRING_CSS).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
  });

  it("reads the site's two stylesheets from the built guide, tokens first", () => {
    const guide = '<link rel="stylesheet" crossorigin href="/assets/page-Dx.css"><link rel="stylesheet" crossorigin href="/assets/guide-Zz.css"><link rel="stylesheet" crossorigin href="/assets/styles-B3.css">';
    expect(siteStylesheets(guide)).toEqual(["/assets/styles-B3.css", "/assets/page-Dx.css"]);
    expect(() => siteStylesheets('<link rel="stylesheet" href="/assets/guide-Zz.css">')).toThrow(/stylesheets/);
  });

  it("adds its pages to the sitemap, the index as its folder", () => {
    const before = '<?xml version="1.0"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>https://vizio.bionicloud.net/</loc></url>\n</urlset>\n';
    const files = ["/wiring/wiring.css", "/wiring/index.html", "/wiring/zh/index.html", "/wiring/sg90-on-arduino-uno-r3.html"];
    expect(sitemapPaths(files)).toEqual(["/wiring/", "/wiring/zh/", "/wiring/sg90-on-arduino-uno-r3.html"]);
    const after = withWiringPages(before, files);
    expect(after).toContain("<url><loc>https://vizio.bionicloud.net/</loc></url>\n  <url><loc>https://vizio.bionicloud.net/wiring/</loc></url>");
    expect(after.match(/<url>/g)).toHaveLength(4);
    expect(after.trimEnd().endsWith("</urlset>")).toBe(true);
    expect(() => withWiringPages("<nothing/>", files)).toThrow();
  });
});
