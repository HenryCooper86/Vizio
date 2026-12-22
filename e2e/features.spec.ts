// The features of rulings R179–R184 in a real browser: the wiring guides (static
// pages), "Connect it for me", the Picture view, "Find the fault", the Wokwi
// import and the exports' credit.
import { readFile } from "node:fs/promises";
import { test, expect, dragPin } from "./fixtures";
import type { Page } from "@playwright/test";

const badge = (page: Page) => page.locator(".warn-badge");
const idOf = async (page: Page, name: string) => (await page.locator("[data-part]").filter({ hasText: name }).first().getAttribute("data-part"))!;

async function emptyDesign(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("button", { name: "Designs" }).click();
  await page.getByRole("button", { name: "New design" }).click();
  await expect(page.locator("[data-part]")).toHaveCount(0);
}

test.describe("the wiring guides", () => {
  test("a page reads whole with no script, and says only what the checks said", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto("/wiring/hc-sr04-on-raspberry-pi-5.html");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("How to wire the HC-SR04 ultrasonic sensor to the Raspberry Pi 5");
    await expect(page.locator(".wiring-diagram svg [data-part]")).toHaveCount(3);
    await expect(page.locator(".wiring-diagram svg [data-wire]")).toHaveCount(8);
    await expect(page.getByRole("table")).toContainText("Trig");
    // Echo is 5 V and the Pi's pins take 3.3 V: a level shifter between them, with the voltage check's own words for why.
    await expect(page.locator("[data-wiring-needs]")).toContainText("Logic level shifter (4-channel): changes the voltage of Echo");
    const left = page.locator(".wiring-left");
    await expect(left).toContainText("Echo");
    await expect(left).toContainText("which can't take 5 V");
    await expect(left).toContainText("Logic level shifter");
    await expect(page.locator("pre")).toContainText("from gpiozero import");
    // A whole program, not only the pins.
    await expect(page.locator("pre")).toContainText("def read_distance():");
    // The page's own stylesheets arrived: the heading is in the site's display face, not the browser's default.
    expect(await page.locator("link[rel=stylesheet]").count()).toBe(3);
    const loaded = await Promise.all((await page.locator("link[rel=stylesheet]").evaluateAll((els) => els.map((e) => (e as HTMLLinkElement).href))).map((href) => page.request.get(href)));
    for (const res of loaded) expect(res.ok(), res.url()).toBe(true);
    await context.close();
  });

  test("its button opens that wiring in the editor, read-only, with nothing for the checks to say", async ({ page }) => {
    await page.goto("/wiring/hc-sr04-on-arduino-uno-r3.html");
    await expect(page.locator("[data-wiring-lead]")).toHaveAttribute("data-wiring-lead", "complete");
    await page.getByRole("link", { name: "Open this wiring in the editor" }).click();
    await expect(page.locator("[data-part]")).toHaveCount(2);
    await expect(page.locator("[data-wire]")).toHaveCount(4);
    await expect(badge(page)).toHaveText("No problems");
    await expect(page.getByText("You're viewing a shared design.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Make my own copy" })).toBeVisible();
  });

  test("the index lists every page, and the Chinese pages are a press away", async ({ page }) => {
    await page.goto("/wiring/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Wiring guides");
    await expect(page.locator('main a[href^="/wiring/"][href$=".html"]')).toHaveCount(826);
    await page.locator("[data-other-lang]").click();
    await expect(page).toHaveURL(/\/wiring\/zh\/$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
    await page.locator('a[href="/wiring/zh/sg90-on-arduino-uno-r3.html"]').click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("SG90");
    // A motor's page: a driver and a supply, and the drivers that can run it on this board.
    await page.goto("/wiring/tt-gear-motor-on-arduino-uno-r3.html");
    await expect(page.locator("[data-wiring-drivers] a")).toHaveText(["L298N motor driver", "TB6612FNG motor driver", "DRV8833 motor driver"]);
  });

  test("the guide and Help link them", async ({ page }) => {
    await page.goto("/guide.html");
    await page.locator("[data-wiring-guides]").click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Wiring guides");
  });
});

test("Connect it for me: the wires are shown first, added in one step, and one undo takes them back", async ({ page }) => {
  await emptyDesign(page);
  await page.locator('[data-part-type="arduino-uno-r3"]').click();
  await page.locator('[data-part-type="hc-sr04"]').click();
  await expect(page.locator("[data-part]")).toHaveCount(2);
  await page.locator("[data-part]").filter({ hasText: "HC-SR04" }).click({ position: { x: 70, y: 12 } });
  await page.locator("[data-connect-plan]").click();
  const plan = page.locator("[data-connect-wires]");
  // Every pin placed: four wires, and the plan is marked complete.
  await expect(plan).toHaveAttribute("data-connect-wires", "4");
  await expect(plan).toHaveAttribute("data-connect-complete", "");
  // Nothing has changed yet.
  await expect(page.locator("[data-wire]")).toHaveCount(0);
  await page.locator("[data-connect-apply]").click();
  await expect(page.locator("[data-wire]")).toHaveCount(4);
  await expect(badge(page)).toHaveText("No problems");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("[data-wire]")).toHaveCount(0);
});

test("Connect it for me adds the battery a servo needs, and without it says why", async ({ page }) => {
  await emptyDesign(page);
  await page.locator('[data-part-type="arduino-uno-r3"]').click();
  await page.locator('[data-part-type="sg90"]').click();
  await page.locator("[data-part]").filter({ hasText: "SG90" }).click({ position: { x: 70, y: 12 } });
  await page.locator("[data-connect-plan]").click();
  const plan = page.locator("[data-connect-wires]");
  await expect(plan).toHaveAttribute("data-connect-complete", "");
  await expect(plan).toContainText("Also add what it needs: 4×AA battery pack");
  // Without the battery: signal and ground only, and the current check's reason.
  await page.locator("[data-connect-parts]").uncheck();
  await expect(plan).toHaveAttribute("data-connect-wires", "2");
  await expect(plan).not.toHaveAttribute("data-connect-complete");
  await expect(page.locator(".card-connect")).toContainText("more than Arduino Uno R3's 5V can supply");
  await page.locator("[data-connect-parts]").check();
  await page.locator("[data-connect-apply]").click();
  await expect(page.locator("[data-part]")).toHaveCount(3);
  await expect(badge(page)).toHaveText("No problems");
  // The part and its wires are one step.
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("[data-part]")).toHaveCount(2);
  await expect(page.locator("[data-wire]")).toHaveCount(0);
});

test("the Picture view draws the design as its parts, and goes back to the diagram", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("button", { name: "Picture", exact: true }).click();
  const picture = page.locator("[data-picture]").first();
  await expect(picture).toHaveAttribute("data-picture-parts", "6");
  // The Uno's and the sensor's pins have documented places; the motors' and the battery's ends are on lists.
  expect(Number(await picture.getAttribute("data-picture-real"))).toBeGreaterThan(8);
  expect(Number(await picture.getAttribute("data-picture-strip"))).toBeGreaterThan(0);
  await expect(page.getByText("is not on the part").first()).toBeVisible();
  await page.getByRole("button", { name: "Picture", exact: true }).click();
  await expect(page.locator("[data-picture]")).toHaveCount(0);
  await expect(page.locator("[data-part]")).toHaveCount(6);
});

test("editing in the Picture view: move a part, wire two pins, undo, and it is all there after a reload (R186)", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("button", { name: "Picture", exact: true }).click();
  await expect(page.locator("[data-picture-part]")).toHaveCount(6);
  const idOf = (name: string) =>
    page.evaluate((n) => [...document.querySelectorAll("[data-part-select]")].find((e) => e.getAttribute("aria-label")!.includes(n))!.closest("[data-part]")!.getAttribute("data-part")!, name);
  const middle = async (selector: string) => {
    const r = (await page.locator(selector).first().boundingBox())!;
    return [r.x + r.width / 2, r.y + r.height / 2] as const;
  };
  const uno = await idOf("Uno"), driver = await idOf("L298N"), sensor = await idOf("HC-SR04");
  const place = (id: string) => page.locator(`[data-picture-part="${id}"] > g`).first().getAttribute("transform");

  // Move the sensor: only it moves.
  const [was, unoWas] = [await place(sensor), await place(uno)];
  let [x, y] = await middle(`[data-picture-part="${sensor}"] > rect`);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 20, y + 10, { steps: 4 });
  await page.mouse.move(x - 30, y + 25, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => place(sensor)).not.toBe(was);
  expect(await place(uno)).toBe(unoWas);
  const moved = await place(sensor);

  // A wire from the Uno's D3 to the driver's 5V pad, pin to pin.
  const wires = await page.locator("[data-picture-wire]").count();
  [x, y] = await middle(`[data-pin="${uno}:d3"] circle`);
  const [tx, ty] = await middle(`[data-pin="${driver}:5v"] circle`);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 15, y - 15, { steps: 4 });
  await page.mouse.move(tx, ty, { steps: 8 });
  await expect(page.locator(`[data-pin="${driver}:5v"]`)).toHaveAttribute("data-target", "true");
  await page.mouse.up();
  await expect(page.locator("[data-picture-wire]")).toHaveCount(wires + 1);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("[data-picture-wire]")).toHaveCount(wires);

  // Turned with a key, kept with the design.
  [x, y] = await middle(`[data-picture-part="${uno}"] > rect`);
  await page.mouse.click(x, y);
  await page.keyboard.press("r");
  await expect.poll(() => place(uno)).toContain("rotate(90)");
  await expect(page.locator(".save-state.save-saved")).toBeVisible(); // a tick alone at this width
  await page.reload();
  await page.getByRole("button", { name: "Picture", exact: true }).click();
  await expect.poll(() => place(uno)).toContain("rotate(90)");
  expect(await place(sensor)).toBe(moved);
  await page.getByRole("button", { name: "Tidy up" }).click();
  await expect.poll(() => place(uno)).not.toContain("rotate");
});

test("Find the fault: warnings hide, hints come when asked, and the fix is recognised", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "No thanks" }).click();
  await page.locator("[data-help-btn]").click();
  await page.locator('[data-action="open-challenges"]').click();
  await page.locator('[data-challenge="ping"] button').first().click();
  const card = page.locator("[data-challenge-card]");
  await expect(card).toContainText("This robot has one fault");
  await expect(page.locator("[data-part]")).toHaveCount(2);
  // The fault is there, and nothing on the page says what it is.
  await expect(page.getByText("Warnings are hidden for this challenge.")).toBeVisible();
  await expect(page.locator(".warn-badge")).toHaveCount(0);
  await page.locator("[data-part]").filter({ hasText: "HC-SR04" }).click({ position: { x: 70, y: 12 } });
  await expect(page.locator("[data-connect-plan]")).toHaveCount(0);
  await page.locator("[data-challenge-check]").click();
  await expect(card).not.toContainText("Solved");
  await page.locator("[data-challenge-hint]").click();
  await expect(card).toContainText("Unfinished part");
  // Fixed by hand: Echo to a free pin.
  await dragPin(page, `${await idOf(page, "HC-SR04")}:echo`, `${await idOf(page, "Arduino Uno R3")}:d12`);
  await page.locator("[data-challenge-check]").click();
  await expect(card).toContainText(/solved|fixed/i);
});

test("a Wokwi project opens as a new design, and the checks read it", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("button", { name: "Designs" }).click();
  await page.getByRole("button", { name: "Open a Wokwi project" }).click();
  const dialog = page.locator("dialog[open]").last();
  await dialog.locator("textarea").fill(await readFile("src/import/__fixtures__/pico2-sonar.json", "utf8"));
  await dialog.getByRole("button", { name: "Open as a new design" }).click();
  await expect(dialog).toContainText("2 parts and 4 wires");
  await expect(dialog).toContainText("is now Raspberry Pi Pico 2");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(page.locator("[data-part]")).toHaveCount(2);
  await expect(page.locator("[data-wire]")).toHaveCount(4);
  // A 5 V Echo into a 3.3 V pin: the simulator ran it, the checks object.
  await expect(badge(page)).toContainText("1 problem");
});

test("an exported diagram carries the design's name, Vizio's address and a code; the switch takes them off", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "No thanks" }).click();
  const exportSvg = async () => {
    await page.getByRole("button", { name: "Export" }).click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: "Diagram (SVG)" }).click()]);
    return readFile((await download.path())!, "utf8");
  };
  const credited = await exportSvg();
  expect(credited).toContain("Made with Vizio · vizio.bionicloud.net");
  expect(credited).toContain("Obstacle-avoiding car");
  expect(credited).toContain("Scan the code to open this design");
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitemcheckbox", { name: /Add Vizio's link/ }).click();
  await page.keyboard.press("Escape");
  const plain = await exportSvg();
  expect(plain).not.toContain("Made with Vizio");
  expect(plain.length).toBeLessThan(credited.length);
});

async function openExample(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("button", { name: "Examples" }).click();
  await page.getByRole("dialog", { name: "Examples" }).getByRole("button", { name: `Open the ${title} example` }).click();
  await expect(page.getByRole("textbox", { name: "Design name" })).toHaveValue(title);
}

test("the breadboard: the Nano goes in, stays in when moved, and the choice is kept (R187)", async ({ page }) => {
  await openExample(page, "Stepper turntable");
  await page.getByRole("button", { name: "Picture", exact: true }).click();
  await page.getByRole("button", { name: "Breadboard", exact: true }).click();
  const view = page.locator("[data-picture]");
  await expect(view).toHaveAttribute("data-picture-view", "breadboard");
  await expect(page.getByRole("heading", { name: "On a breadboard" })).toBeVisible();
  await expect(view).toHaveAttribute("data-breadboard-plugged", "1");
  await expect(view).toHaveAttribute("data-breadboard-joins", "0");
  await expect(page.locator("[data-breadboard]")).toHaveCount(1);
  // Each of the Nano's wires is a jumper from a hole: none ends on a pin list.
  const nano = await page.evaluate(() => [...document.querySelectorAll("[data-part-select]")].find((e) => e.getAttribute("aria-label")!.includes("Nano"))!.closest("[data-part]")!.getAttribute("data-part")!);
  const art = () => page.locator(`[data-picture-part="${nano}"] > g`).first().getAttribute("transform");
  const was = await art();
  const r = (await page.locator(`[data-picture-part="${nano}"] > rect`).first().boundingBox())!;
  const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 15, y, { steps: 4 });
  await page.mouse.move(x + 60, y + 3, { steps: 6 });
  await page.mouse.up();
  await expect.poll(art).not.toBe(was);
  await expect(view).toHaveAttribute("data-breadboard-plugged", "1");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(art).toBe(was);
  // The picture's own places are untouched, and the choice of drawing is remembered.
  await page.getByRole("button", { name: "Parts", exact: true }).click();
  await expect(view).toHaveAttribute("data-picture-view", "picture");
  await page.getByRole("button", { name: "Breadboard", exact: true }).click();
  await page.reload();
  await page.getByRole("button", { name: "Picture", exact: true }).click();
  await expect(page.locator("[data-picture]")).toHaveAttribute("data-picture-view", "breadboard");
});

test("the live picture: Run shows the OLED's text on the part, and the button presses the console's (R214)", async ({ page }) => {
  // The scripted console, playing the starter program: what it writes is on the OLED's glass.
  await page.addInitScript(() => {
    localStorage.setItem("vizio-maker-v1:console-real", "0");
    localStorage.setItem("vizio-maker-v1:console-autoplay", "1");
  });
  await openExample(page, "Tilt display");
  await page.getByRole("button", { name: "Picture", exact: true }).click();
  const view = page.locator("[data-picture]");
  await expect(view).not.toHaveAttribute("data-picture-running");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(view).toHaveAttribute("data-picture-running", "true");
  // The Console tab stays where it was.
  await expect(page.getByRole("tab", { name: "Console" })).toHaveAttribute("aria-selected", "false");
  await expect(page.locator('[data-live-screen="oled"]')).toHaveAttribute("data-live-text", /\S/);
  const control = page.locator('[data-control="button"]');
  const hold = page.locator(".console-hold").first();
  await expect(hold).toHaveAttribute("aria-pressed", "false");
  const b = (await control.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await expect(control).toHaveAttribute("aria-pressed", "true");
  await expect(hold).toHaveAttribute("aria-pressed", "true");
  await page.mouse.up();
  await expect(hold).toHaveAttribute("aria-pressed", "false");
  // A press is the button's: the part is neither picked nor moved.
  await expect(page.locator("[data-picture-part][data-selected]")).toHaveCount(0);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(view).not.toHaveAttribute("data-picture-running");
  await expect(page.locator("[data-picture-live]")).toHaveCount(0);
});

test("the live bench: the 3D tab's Bench shows the OLED's text, and its button presses the console's (R215)", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    localStorage.setItem("vizio-maker-v1:console-real", "0");
    localStorage.setItem("vizio-maker-v1:console-autoplay", "1");
  });
  await openExample(page, "Tilt display");
  await page.getByRole("tab", { name: "3D" }).click();
  const view = page.getByRole("region", { name: "3D view" });
  const bench = view.locator("[data-bench]");
  await expect(bench).toBeVisible({ timeout: 30_000 });
  // The 3D tab runs the console, which plays the starter program: what it writes is on the OLED.
  await expect(bench).toHaveAttribute("data-screens", /=oled:\S/, { timeout: 30_000 });
  await expect(bench).toHaveAttribute("data-pressed", "");
  test.skip((await bench.getAttribute("data-bench")) !== "ready", "no WebGL: nothing to press");
  const hold = page.locator(".console-hold").first();
  await expect(hold).toHaveAttribute("aria-pressed", "false");
  // The button picked (from the CAD look's table) and pressed by its key while held.
  await view.locator('[data-bench-look="cad"]').click();
  await view.locator(".bench-dims-pick", { hasText: "Push button" }).click();
  const canvas = view.locator(".bench-stage [role=application]");
  await canvas.focus();
  await page.keyboard.down(" ");
  await expect(bench).toHaveAttribute("data-pressed", /:button$/);
  await expect(hold).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.up(" ");
  await expect(bench).toHaveAttribute("data-pressed", "");
  await expect(hold).toHaveAttribute("aria-pressed", "false");
  // Up close the button fills the middle of the view: the pointer finds its cap and presses it, and the part doesn't move.
  await view.locator("[data-bench-focus]").click();
  await page.waitForTimeout(1000);
  const b = (await canvas.boundingBox())!;
  let found = false;
  for (let r = 0; r <= 240 && !found; r += 20) {
    for (const [dx, dy] of r ? [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r], [r, -r], [-r, r]] : [[0, 0]]) {
      await page.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2 + dy);
      if (/:button$/.test((await canvas.getAttribute("data-bench-over")) ?? "")) {
        found = true;
        break;
      }
    }
  }
  expect(found).toBe(true);
  await expect(canvas).toHaveAttribute("title", /Push button/);
  await page.mouse.down();
  await expect(bench).toHaveAttribute("data-pressed", /:button$/);
  await expect(hold).toHaveAttribute("aria-pressed", "true");
  await page.mouse.up();
  await expect(hold).toHaveAttribute("aria-pressed", "false");
  await expect(bench).toHaveAttribute("data-moved", "0");
});

test("a challenge made from a broken design opens for someone else with its warnings hidden", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  // A sensor nobody has wired yet: the checks have something to say.
  await emptyDesign(page);
  await page.locator('[data-part-type="arduino-uno-r3"]').click();
  await page.locator('[data-part-type="hc-sr04"]').click();
  await expect(badge(page)).not.toContainText("No problems");
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: "Share as a challenge…" }).click();
  const dialog = page.getByRole("dialog", { name: "Share as a challenge" });
  await dialog.getByLabel("Title").fill("Why won't it start?");
  await dialog.getByLabel("Hint (optional)").fill("Look at the sensor.");
  await dialog.getByRole("button", { name: "Copy the challenge link" }).click();
  await expect(dialog).toContainText("Link copied.");
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(/#f=/);

  const student = await context.newPage();
  await student.goto(link);
  await expect(student.getByText("Why won't it start?").first()).toBeVisible();
  // The warnings are hidden until asked for.
  await expect(student.locator("[data-part][data-warning]")).toHaveCount(0);
  await student.getByRole("button", { name: "Hint" }).click();
  await expect(student.getByText("Look at the sensor.")).toBeVisible();
});

test("a wiring guide says whether anyone has built it on a real board", async ({ browser }) => {
  const page = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
  await page.goto("/wiring/hc-sr04-on-raspberry-pi-5.html");
  const tested = page.locator("[data-wiring-tested]");
  await expect(tested).toHaveAttribute("data-wiring-tested", "no");
  await expect(tested).toContainText("Not yet tested on a real board");
  const report = tested.getByRole("link", { name: "Built it? Tell us how it went" });
  expect(await report.getAttribute("href")).toMatch(/^https:\/\/github\.com\/.+\/issues\/new\?.*template=tested-guide\.yml/);
});

test("the console runs the starter program by itself: the car's wheels turn, and the bench draws its wires (R192, R194, R195)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("vizio-maker-v1:console-autoplay", "1"));
  await page.goto("/");
  await page.getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("button", { name: "Console" }).first().click();
  await expect(page.getByText("The starter program is running: each line is typed for you.")).toBeVisible();
  // After the notice the wheels turn: a motor's icon spins and its two wires carry current.
  await expect(page.locator("[data-icon-motion]").first()).toBeVisible({ timeout: 15000 });
  await expect(page.locator("[data-live-drive]").first()).toBeAttached({ timeout: 15000 });
  await expect(page.getByText(/distance: \d+ cm/).first()).toBeVisible({ timeout: 15000 });
  // Stop takes over and is remembered.
  await page.getByRole("button", { name: "Stop the starter program" }).click();
  await expect(page.getByRole("button", { name: "Run the starter program" })).toBeVisible();
  await page.getByRole("tab", { name: "3D" }).click();
  const bench = page.locator("[data-bench]");
  await expect(bench).toBeAttached({ timeout: 60000 });
  await expect(bench).toHaveAttribute("data-wires", /\d+/);
});

test.describe("when something goes wrong, or goes to paper (R216)", () => {
  // Its own page: a failed download is a console error, which the shared page fails a test on.
  test("a panel whose file doesn't download says so, and the diagram stays", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, serviceWorkers: "block", viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    await page.goto("/");
    await page.getByRole("button", { name: "No thanks" }).click();
    await page.route("**/assets/ConsolePanel-*.js", (r) => r.abort());
    await page.getByRole("tab", { name: "Console" }).click();
    await expect(page.locator(".load-failed")).toContainText("The rest still works");
    await expect(page.locator("[data-part]").first()).toBeVisible();
    await page.unroute("**/assets/ConsolePanel-*.js");
    await page.getByRole("button", { name: "Reload the page" }).click();
    await page.getByRole("tab", { name: "Console" }).click();
    await expect(page.locator(".console-log")).toBeVisible();
    await context.close();
  });

  for (const path of ["/guide.html", "/parts.html"])
    test(`${path} prints whole: no section waits to be scrolled to`, async ({ page }) => {
      await page.goto(path);
      await page.locator(".guide-section").first().waitFor();
      await page.emulateMedia({ media: "print" });
      const faded = await page.locator(".guide-section").evaluateAll((all) => all.filter((s) => getComputedStyle(s).opacity !== "1").length);
      expect(faded).toBe(0);
    });
});
