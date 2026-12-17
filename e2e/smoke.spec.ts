import { readFile } from "node:fs/promises";
import { test, expect, dragPin, expectReadOnlyBarOneRow, fakeClaude, openShared } from "./fixtures";
import type { Page } from "@playwright/test";
import { LAB_VERSION } from "../src/sim/lab/protocol";

const tutorial = (page: Page) => page.locator('section[aria-label="Tutorial"]');
const badge = (page: Page) => page.locator(".warn-badge");

async function partId(page: Page, type: string): Promise<string> {
  const prev = await page.locator("[data-part]").count();
  await page.locator(`[data-part-type="${type}"]`).click();
  // The part just added is the newest one: wait for it to appear, then take the last id.
  await expect(page.locator("[data-part]")).toHaveCount(prev + 1);
  const ids = await page.locator("[data-part]").evaluateAll((els) => els.map((e) => e.getAttribute("data-part") ?? ""));
  return ids[ids.length - 1];
}

// Scenario 2's steps, shared with scenario 3.
async function doTutorial(page: Page) {
  await page.goto("/");
  await tutorial(page).getByRole("button", { name: "Start" }).click();
  await expect(tutorial(page)).toContainText("Add an Arduino Uno R3 from the parts library.");

  await expect(tutorial(page)).toContainText("Step 1 of 6");
  const uno = await partId(page, "arduino-uno-r3");
  await expect(page.locator(`[data-part="${uno}"]`)).toBeVisible();
  const sensor = await partId(page, "hc-sr04");
  expect(sensor).not.toBe(uno);
  await expect(tutorial(page)).toContainText("Step 3 of 6");
  await expect(page.locator(`[data-part="${sensor}"]`)).toBeVisible();

  await dragPin(page, `${sensor}:vcc`, `${uno}:5v`);
  await expect(page.locator("[data-wire]")).toHaveCount(1);
  await expect(tutorial(page)).toContainText("Step 4 of 6");
  await dragPin(page, `${sensor}:trig`, `${uno}:d9`);
  await expect(page.locator("[data-wire]")).toHaveCount(2);
  await dragPin(page, `${sensor}:echo`, `${uno}:d10`);
  await expect(page.locator("[data-wire]")).toHaveCount(3);
  await expect(tutorial(page)).toContainText("Step 5 of 6");
  await expect(tutorial(page)).toContainText("HC-SR04 ultrasonic sensor still needs: GND.");

  await badge(page).click();
  await expect(page.locator('section[aria-label="Warnings"]')).toContainText(
    "HC-SR04 ultrasonic sensor still needs: GND.",
  );

  await dragPin(page, `${sensor}:gnd`, `${uno}:gnd1`);
  await expect(page.locator("[data-wire]")).toHaveCount(4);
  await expect(badge(page)).toContainText("No problems");
  await expect(page.getByRole("tabpanel", { name: "Pin table" }).locator("tbody tr")).toHaveCount(4);

  await tutorial(page).getByRole("button", { name: "Next" }).click();
  await tutorial(page).getByRole("button", { name: "Finish" }).click();
  await expect(tutorial(page)).toHaveCount(0);
}

test("first visit shows the example and the offer", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await expect(page.locator("[data-wire]").first()).toBeVisible();
  await expect(tutorial(page).getByRole("button", { name: "Start" })).toBeVisible();
  await page.getByRole("button", { name: "Export" }).click();
  await expect(page.locator('[role="menu"][aria-label="Export"] [role="menuitem"]')).toHaveCount(13);
});

test("pin setup code opens from Export on the example car", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: "Pin setup code…" }).click();
  const dlg = page.getByRole("dialog", { name: "Pin setup code" });
  await expect(dlg.locator("pre")).toContainText("pinMode(");
  await dlg.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("button", { name: "Export" })).toBeFocused();
});

test("the tutorial, end to end", async ({ page }) => {
  await doTutorial(page);
});

test("reload keeps the tutorial design and no offer", async ({ page }) => {
  await doTutorial(page);
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Design name" })).toHaveValue("My first robot");
  await expect(page.locator("[data-wire]")).toHaveCount(4);
  await expect(tutorial(page)).toHaveCount(0);
});

test("exports download real files", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  const download = async (item: string) => {
    await page.getByRole("button", { name: "Export" }).click();
    const [d] = await Promise.all([
      page.waitForEvent("download"),
      page.locator('[role="menu"][aria-label="Export"]').getByRole("menuitem", { name: item }).click(),
    ]);
    return readFile((await d.path())!);
  };

  const json = JSON.parse((await download("Design backup (JSON)")).toString("utf8"));
  expect(json.parts.length).toBeGreaterThan(0);

  const csv = (await download("Parts list (CSV)")).toString("utf8");
  expect(csv.length).toBeGreaterThan(0);
  expect(csv.split(/\r?\n/)[0].length).toBeGreaterThan(0);

  const png = await download("Diagram (PNG)");
  expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
});

test("share link opens read-only", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await tutorial(page).getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("button", { name: "Build", exact: true }).click();
  await page.getByRole("button", { name: "Mark wired" }).click();
  const count = await page.locator("[data-part]").count();

  await page.getByRole("button", { name: "Share", exact: true }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("#d=");
  const link = await page.evaluate(() => navigator.clipboard.readText());

  const shared = await context.newPage();
  await shared.goto(link);
  await expect(shared.getByText("You're viewing a shared design.")).toBeVisible();
  await expect(shared.locator("[data-part]")).toHaveCount(count);
  await expect(shared.locator('section[aria-label="Tutorial"]')).toHaveCount(0);
  await expect(shared.getByRole("button", { name: "Tutorial" })).toBeDisabled();
  await shared.getByRole("button", { name: "Resume build" }).click();
  await expect(shared.getByText("1 of 16 wired")).toBeVisible();
  await expect(shared.getByRole("button", { name: "Mark wired" })).toHaveCount(0);
  await shared.getByRole("button", { name: "Previous connection" }).click();
  await expect(shared.locator(".build-kind")).toContainText("Wired");
  await shared.getByRole("button", { name: "Make my own copy" }).click();
  await shared.getByRole("button", { name: "Resume build" }).click();
  await shared.getByRole("button", { name: "Mark wired" }).click();
  await expect(shared.getByText("2 of 16 wired")).toBeVisible();
});

test("the push button can be added and appears in the parts list", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await partId(page, "push-button-6mm");
  await page.getByRole("tab", { name: "Parts list" }).click();
  await expect(page.getByRole("tabpanel", { name: "Parts list" })).toContainText("Push button (6x6 mm)");
});

test("Show flow animates the example car's wires", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-wire]").first()).toBeVisible();
  await expect(page.locator("[data-flow]")).toHaveCount(0);
  await page.getByRole("button", { name: "Show flow" }).click();
  await expect(page.getByRole("button", { name: "Show flow" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-flow="forward"]').first()).toBeAttached();
  await expect(page.locator('[data-flow="backward"]').first()).toBeAttached();
});

test("the example car's parts glow as ready", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  // Every part of the car is wired, powered and clean, so every one glows.
  const parts = await page.locator("[data-part]").count();
  await expect(page.locator('[data-part][data-ready="true"]')).toHaveCount(parts);
  await expect(page.locator(".part-glow").first()).toBeAttached();
  // The glow breathes slowly; no icon moves, since nothing runs (R195).
  await expect(page.locator(".part-glow").first()).toHaveCSS("animation-name", /part-glow-pulse/);
  await expect(page.locator("[data-icon-motion]")).toHaveCount(0);
});

test("the console simulates the example car's Uno: read, motor, watch; the diagram shows device badges", async ({ page }) => {
  // The Uno has a Vizio Lab too (port 7341); nothing answers here, and a refused socket would be a console error.
  await page.routeWebSocket(/127\.0\.0\.1:7341/, (ws) => void ws.close());
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await page.getByRole("button", { name: "Console" }).click();
  const panel = page.getByRole("region", { name: "Console" });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("list", { name: "Devices" }).getByRole("listitem")).toHaveCount(5);
  await expect(page.locator('[data-layer="sim"] [data-sim-kind="sonar"]')).toBeAttached();
  const input = panel.getByLabel("Console input");
  await input.fill("read");
  await input.press("Enter");
  await expect(panel.getByRole("log")).toContainText("distance: 42 cm");
  await input.fill("motor_a 200");
  await input.press("Enter");
  await expect(panel.getByRole("log")).toContainText("motor_a: forward");
  await expect(page.locator('[data-sim-kind="motor"] .sim-spin').first()).toBeAttached();
  // The running motor's own icon turns with it, and only that one (R195).
  await expect(page.locator('[data-icon-motion="spin"]')).toHaveCount(1);
  await expect(page.locator('[data-icon-motion="spin"]')).toHaveCSS("animation-name", "part-icon-spin");
  await input.fill("watch distance 200");
  await input.press("Enter");
  await expect.poll(() => panel.getByRole("log").locator("text=distance: 42 cm").count(), { timeout: 3000 }).toBeGreaterThanOrEqual(3);
  await input.fill("stop");
  await input.press("Enter");
  // Show code sits in the tab bar's actions, not in the console itself.
  await page.getByRole("button", { name: "Show code" }).click();
  await expect(panel.locator(".console-code pre")).toContainText("Serial.begin(115200);");
  await expect(page.getByRole("button", { name: "Console" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("tab", { name: "Pin table" }).click();
  await expect(panel).toBeHidden();
  await expect(page.locator('[data-layer="sim"]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Console" })).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "Console" }).click();
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("log")).toContainText("Type help for the commands.");
});

test("the console runs real MicroPython on a Pico 2: the REPL, a pressed button, a program, Stop", async ({ page }) => {
  // The Pico 2 has a Vizio Lab too (port 7343); nothing answers here.
  await page.routeWebSocket(/127\.0\.0\.1:7343/, (ws) => void ws.close());
  // Nothing of MicroPython (its worker or its wasm) loads before the console asks for it.
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await tutorial(page).getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("button", { name: "Designs" }).click();
  await page.getByRole("button", { name: "New design" }).click();
  await expect(page.locator("[data-part]")).toHaveCount(0);
  const pico = await partId(page, "pi-pico-2");
  const btn = await partId(page, "push-button-6mm");
  // Pins in view at the canvas's first scroll: GP16 and a GND on the board's right edge.
  await dragPin(page, `${btn}:p3`, `${pico}:pin21`); // GP16
  await expect(page.locator("[data-wire]")).toHaveCount(1);
  await dragPin(page, `${btn}:p1`, `${pico}:pin23`); // GND
  await expect(page.locator("[data-wire]")).toHaveCount(2);
  expect(requests.filter((u) => /micropython|worker/i.test(u))).toEqual([]);

  await page.getByRole("button", { name: "Console" }).click();
  const panel = page.getByRole("region", { name: "Console" });
  await expect(panel.getByRole("button", { name: "Real MicroPython" })).toHaveAttribute("aria-pressed", "true");
  const log = panel.getByRole("log");
  await expect(log).toContainText(/MicroPython v1\.\d+/, { timeout: 20_000 });
  await expect(log).toContainText("Real MicroPython, running in your browser.");
  expect(requests.some((u) => /micropython-[^/]*\.wasm/.test(u))).toBe(true);
  const lastOut = () => log.locator(".console-out").last();
  const input = panel.getByLabel("Console input");
  await expect(input).not.toHaveAttribute("readonly");
  await input.fill("print(1+1)");
  await input.press("Enter");
  await expect(log).toContainText(">>> print(1+1)");
  await expect(lastOut()).toHaveText("2");

  await panel.getByRole("button", { name: "Pressed" }).click();
  await expect(input).not.toHaveAttribute("readonly");
  await input.fill("Pin(16, Pin.IN, Pin.PULL_UP).value()");
  await input.press("Enter");
  await expect(log).toContainText(">>> Pin(16, Pin.IN, Pin.PULL_UP).value()");
  await expect(lastOut()).toHaveText("0");

  await page.getByRole("button", { name: "Program", exact: true }).click();
  const editor = panel.getByRole("textbox", { name: "Program" });
  await expect(editor).toContainText("from machine import Pin");
  await editor.fill("import time\nfor i in range(3):\n    print('tick', i)\n    time.sleep(0.1)\n");
  const run = panel.getByRole("button", { name: "Run", exact: true });
  await run.click();
  await expect(lastOut()).toHaveText("tick 2");
  await expect(run).toBeEnabled();

  // Stop cuts a program that never ends; the board restarts and answers again.
  await editor.fill("import time\nwhile True:\n    print('loop')\n    time.sleep(0.05)\n");
  await run.click();
  await expect(lastOut()).toHaveText("loop");
  await panel.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(log).toContainText("Stopped. The board restarted.");
  await expect(input).not.toHaveAttribute("readonly", { timeout: 20_000 });
  await input.fill("print(6*7)");
  await input.press("Enter");
  await expect(lastOut()).toHaveText("42");
});

test("Examples has its own button: the gallery opens a copy of the Servo radar, named and glowing", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await tutorial(page).getByRole("button", { name: "No thanks" }).click();
  // Designs lists the maker's own designs only.
  await page.getByRole("button", { name: "Designs" }).click();
  await expect(page.getByRole("dialog", { name: "Designs" }).locator("[data-example]")).toHaveCount(0);
  await page.getByRole("dialog", { name: "Designs" }).getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Examples" }).click();
  const dialog = page.getByRole("dialog", { name: "Examples" });
  await expect(dialog.getByRole("heading", { name: "Examples" })).toBeVisible();
  const rows = dialog.locator(".example-gallery > li");
  const allExamples = await rows.count();
  expect(allExamples).toBeGreaterThanOrEqual(11);
  // Each tile shows the parts it uses.
  await expect(rows.first().locator(".example-parts > li").first()).toBeVisible();
  await dialog.getByRole("searchbox").fill("ESP32 DevKitC SSD1306");
  await expect(rows).toHaveCount(1);
  await dialog.getByRole("button", { name: "Open the Servo radar example" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("textbox", { name: "Design name" })).toHaveValue("Servo radar");
  const parts = await page.locator("[data-part]").count();
  expect(parts).toBeGreaterThanOrEqual(4);
  await expect(page.locator('[data-part][data-ready="true"]')).toHaveCount(parts);
  await expect(page.locator("[data-tour=warnings]")).toContainText("No problems");
  await page.getByRole("button", { name: "Examples" }).click();
  await expect(dialog.getByRole("searchbox")).toHaveValue("");
  await expect(rows).toHaveCount(allExamples);
});

// The four tutorials chosen from Help's list. Each part is placed from the
// library; each wire is a real pin drag. `ground` pairs read the ringed pin of
// the board from the page, since any ground pin of the Uno will do.
type Wire = [from: [part: string, pin: string], to: [part: string, pin: string | "ground"]];
type Walk = {
  title: string;
  design: string;
  /** Part types, one entry per tutorial add step, in order (a step may add several). */
  adds: string[][];
  /** Wire groups, one per wire step; the part names are keys of `types`. */
  wires: Wire[][];
  types: Record<string, string>;
  /** Runs after the wires and before Next (the battery tutorial's setting). */
  between?: (page: Page, ids: Record<string, string>) => Promise<void>;
  /** The step that comes after the wires: the Pin table or the Power tab. */
  panel: string;
};

const WALKS: Walk[] = [
  {
    title: "Drive a motor",
    design: "Motor practice",
    types: { board: "arduino-uno-r3", battery: "aa-pack-6", driver: "l298n", motor: "tt-gear-motor" },
    adds: [["board", "battery"], ["driver", "motor"]],
    wires: [
      [[["battery", "plus"], ["driver", "vs"]], [["battery", "minus"], ["driver", "gnd"]]],
      [[["motor", "m1"], ["driver", "out1"]], [["motor", "m2"], ["driver", "out2"]]],
      [
        [["driver", "in1"], ["board", "d7"]],
        [["driver", "in2"], ["board", "d8"]],
        [["driver", "in3"], ["board", "d4"]],
        [["driver", "in4"], ["board", "d5"]],
      ],
      [[["driver", "gnd"], ["board", "ground"]]],
    ],
    panel: "The pin table",
  },
  {
    title: "Power a board from a battery",
    design: "Battery practice",
    types: { board: "arduino-uno-r3", battery: "aa-pack-6" },
    adds: [["board", "battery"]],
    wires: [[[["battery", "plus"], ["board", "vin"]], [["battery", "minus"], ["board", "ground"]]]],
    between: async (page, ids) => {
      await page.locator(`[data-part="${ids.board}"]`).click();
      await page.getByRole("checkbox", { name: "Powered by USB" }).uncheck();
    },
    panel: "Look at Power",
  },
  {
    title: "Move a servo",
    design: "Servo practice",
    types: { board: "arduino-uno-r3", servo: "sg90", battery: "aa-pack-4" },
    adds: [["board"], ["servo", "battery"]],
    wires: [
      [[["servo", "signal"], ["board", "d9"]]],
      [[["servo", "vplus"], ["battery", "plus"]], [["battery", "minus"], ["servo", "gnd"]]],
      [[["servo", "gnd"], ["board", "ground"]]],
    ],
    panel: "The pin table",
  },
  {
    title: "Read an I\u00b2C sensor",
    design: "I\u00b2C practice",
    types: { board: "arduino-uno-r3", sensor: "mpu6050-gy521" },
    adds: [["board"], ["sensor"]],
    wires: [
      [[["sensor", "vcc"], ["board", "5v"]]],
      [[["sensor", "sda"], ["board", "a4"]], [["sensor", "scl"], ["board", "a5"]]],
      [[["sensor", "gnd"], ["board", "ground"]]],
    ],
    panel: "The pin table",
  },
];

for (const w of WALKS) {
  test(`tutorial from the list: ${w.title}`, async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("[data-part]").first()).toBeVisible();
    await tutorial(page).getByRole("button", { name: "No thanks" }).click();
    await page.getByRole("button", { name: "Tutorial" }).click();
    await page.getByRole("dialog", { name: "Tutorials" }).getByRole("button", { name: w.title }).click();
    await expect(tutorial(page)).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Design name" })).toHaveValue(w.design);

    const ids: Record<string, string> = {};
    for (const group of w.adds) {
      for (const key of group) ids[key] = await partId(page, w.types[key]);
    }
    const wireCount = async () => page.locator("[data-wire]").count();
    let wired = 0;
    for (const group of w.wires) {
      for (const [from, to] of group) {
        let toPin = `${ids[to[0]]}:${to[1]}`;
        if (to[1] === "ground") {
          // The step rings one ground pin of the board: wire to that one.
          const ringed = await page
            .locator("[data-tour-pin]")
            .evaluateAll((els) => els.map((e) => e.getAttribute("data-tour-pin") ?? ""));
          const g = ringed.find((r) => r.startsWith(`${ids[to[0]]}:`));
          if (!g) throw new Error(`the ground step rings no pin of ${to[0]}`);
          toPin = g;
        }
        await dragPin(page, `${ids[from[0]]}:${from[1]}`, toPin);
        wired += 1;
        await expect.poll(wireCount).toBe(wired);
      }
    }
    if (w.between) await w.between(page, ids);
    await expect(tutorial(page)).toContainText(w.panel);
    await expect(badge(page)).toContainText("No problems");
    await tutorial(page).getByRole("button", { name: "Next" }).click();
    await expect(tutorial(page)).toContainText("That's it");
    await tutorial(page).getByRole("button", { name: "Finish" }).click();
    await expect(tutorial(page)).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "Design name" })).toHaveValue(w.design);
    expect(await wireCount()).toBe(wired);
  });
}

for (const width of [940, 800]) {
  test(`the top bar stays one row at ${width} px wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await expect(page.locator("[data-part]").first()).toBeVisible();
    const height = await page.locator(".topbar").evaluate((e) => e.getBoundingClientRect().height);
    expect(height).toBeLessThan(70);
    await expect(page.getByRole("button", { name: "Designs" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Share", exact: true })).toBeVisible();
  });
}

test("the assistant: set up with a dummy key, ask, get the answer; its code loads on first open", async ({ page }) => {
  const bodies = await fakeClaude(page, "Your 5V wire is fine.");
  const scripts: string[] = [];
  page.on("request", (r) => {
    if (r.resourceType() === "script") scripts.push(r.url());
  });
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  const before = scripts.length;
  expect(bodies).toHaveLength(0);
  await page.getByRole("button", { name: "Assistant" }).click();
  const panel = page.getByRole("region", { name: "Assistant" });
  await expect(panel).toBeVisible();
  expect(scripts.length).toBeGreaterThan(before); // the panel's own chunk
  expect(bodies).toHaveLength(0); // nothing is sent before Send
  await panel.getByLabel("Key", { exact: true }).fill("dummy-key-not-real");
  await panel.getByRole("button", { name: "Save" }).click();
  await panel.getByRole("button", { name: "Explain my design" }).click();
  await expect(panel).toContainText("Your 5V wire is fine.");
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).not.toContain("dummy-key-not-real"); // the key goes in a header
  await panel.getByRole("button", { name: "Close assistant" }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Assistant" })).toBeFocused();
});

for (const width of [940, 800]) {
  test(`the top bar with the Assistant button stays one row at ${width} px wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await expect(page.locator("[data-part]").first()).toBeVisible();
    const height = await page.locator(".topbar").evaluate((e) => e.getBoundingClientRect().height);
    expect(height).toBeLessThan(70);
    await expect(page.getByRole("button", { name: "Assistant" })).toBeVisible();
    // Icon-only below 960 px.
    await expect(page.getByRole("button", { name: "Assistant" }).locator("span")).toBeHidden();
  });
}

test("the top bar stays one row at every width from 760 to 1200 px", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  const bar = page.locator(".topbar");
  const oneRow = await bar.evaluate((e) => e.getBoundingClientRect().height);
  expect(oneRow).toBeLessThan(70);
  // Every 20 px, plus each step's edges and 1050 px.
  const widths = new Set([959, 1039, 1050, 1119]);
  for (let w = 760; w <= 1200; w += 20) widths.add(w);
  for (const width of [...widths].sort((a, b) => a - b)) {
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(() => bar.evaluate((e) => e.getBoundingClientRect().height), { message: `${width} px` }).toBe(oneRow);
  }
  // The Assistant keeps its label from 960 px.
  await page.setViewportSize({ width: 960, height: 800 });
  await expect(page.getByRole("button", { name: "Assistant" }).locator("span")).toBeVisible();
});

test("the top bar stays one row with nothing cut off in the fallback font", async ({ page }) => {
  // Without the web font (slow or out of reach) the labels set wider; the name gives way.
  await page.route("https://fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  const bar = page.locator(".topbar");
  const oneRow = await bar.evaluate((e) => e.getBoundingClientRect().height);
  expect(oneRow).toBeLessThan(70);
  const exportBtn = page.getByRole("button", { name: "Export" });
  for (const width of [760, 859, 860, 959, 960, 1039, 1119, 1120, 1199, 1200]) {
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(() => bar.evaluate((e) => e.getBoundingClientRect().height), { message: `${width} px` }).toBe(oneRow);
    expect(await bar.evaluate((e) => e.scrollWidth <= e.clientWidth), `${width} px: no overflow`).toBe(true);
    expect(await exportBtn.evaluate((e) => e.getBoundingClientRect().right), `${width} px: Export in view`).toBeLessThanOrEqual(width);
  }
});

const READ_ONLY = "Not saved — make your own copy to keep it.";

for (const width of [760, 860, 960, 1040, 1120, 1200, 1300]) {
  test(`a shared link's top bar stays one row at ${width} px, the note cut short but whole for screen readers`, async ({ page }) => {
    const shared = await openShared(page, "Share");
    await expectReadOnlyBarOneRow(shared, width, READ_ONLY);
  });
}

test("a shared link's top bar stays one row in the fallback font", async ({ page }) => {
  await page.context().route("https://fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  const shared = await openShared(page, "Share");
  for (const width of [760, 860, 960, 1040, 1120, 1200, 1300]) await expectReadOnlyBarOneRow(shared, width, READ_ONLY);
});

test("a save error at 960 px gets its own row: all of it readable, Export in view", async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 800 });
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  // Storage full from here on: every write throws.
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
  });
  const name = page.getByRole("textbox", { name: "Design name" });
  await name.fill("Storage full test");
  await name.press("Enter");
  const status = page.locator(".topbar .save-error");
  await expect(status).toContainText("Export a JSON backup");
  const fits = (sel: string) =>
    page.locator(sel).evaluate((e) => {
      const r = e.getBoundingClientRect();
      return r.left >= 0 && r.right <= window.innerWidth && e.scrollWidth <= e.clientWidth;
    });
  expect(await fits(".topbar .save-error"), "the whole error is on screen").toBe(true);
  expect(await page.getByRole("button", { name: "Export" }).evaluate((e) => e.getBoundingClientRect().right)).toBeLessThanOrEqual(960);
  expect(await page.locator(".topbar").evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
});

test("the assistant card floats at the bottom right, moves by its header, keeps its place and its thread", async ({ page }) => {
  const bodies = await fakeClaude(page, "Kept after closing.");
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await page.getByRole("button", { name: "Assistant" }).click();
  const panel = page.getByRole("region", { name: "Assistant" });
  await expect(panel).toBeVisible();
  const view = page.viewportSize()!;
  const box = (await panel.boundingBox())!;
  expect(box.width).toBeCloseTo(380, 0);
  expect(box.height).toBeLessThanOrEqual(view.height * 0.7 + 1);
  expect(view.width - (box.x + box.width)).toBeLessThanOrEqual(24);
  expect(view.height - (box.y + box.height)).toBeLessThanOrEqual(24);
  // Dragged by its header (not from a button), it stays where it is put, even after a reload.
  const head = panel.locator("[data-assistant-handle] h2");
  const h = (await head.boundingBox())!;
  await page.mouse.move(h.x + 5, h.y + 5);
  await page.mouse.down();
  await page.mouse.move(h.x - 300, h.y - 100, { steps: 6 });
  await page.mouse.up();
  const moved = (await panel.boundingBox())!;
  expect(moved.x).toBeCloseTo(box.x - 305, -1);
  await page.reload();
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await page.getByRole("button", { name: "Assistant" }).click();
  const again = (await panel.boundingBox())!;
  expect(Math.abs(again.x - moved.x)).toBeLessThanOrEqual(1);
  // Dragged past the edge, it is held inside the window.
  const h2 = (await head.boundingBox())!;
  await page.mouse.move(h2.x + 5, h2.y + 5);
  await page.mouse.down();
  await page.mouse.move(h2.x - 3000, h2.y + 3000, { steps: 4 });
  await page.mouse.up();
  const held = (await panel.boundingBox())!;
  expect(held.x).toBeGreaterThanOrEqual(0);
  expect(held.y + held.height).toBeLessThanOrEqual(view.height);
  await panel.getByLabel("Key", { exact: true }).fill("dummy-key-not-real");
  await panel.getByRole("button", { name: "Save" }).click();
  await panel.getByRole("button", { name: "Review my wiring" }).click();
  await expect(panel).toContainText("Kept after closing.");
  await panel.getByRole("button", { name: "Close assistant" }).click();
  await expect(panel).toHaveCount(0);
  await page.keyboard.press("a");
  await expect(panel).toContainText("Kept after closing.");
  expect(bodies).toHaveLength(1);
});

// ---- theme ----

const DARK_CANVAS = "rgb(10, 14, 34)"; // #12171c
const LIGHT_CANVAS = "rgb(238, 241, 248)"; // #e8ebee
const canvasBg = (page: Page) => page.locator(".diagram").evaluate((e) => getComputedStyle(e).backgroundColor);
const htmlTheme = (page: Page) => page.evaluate(() => document.documentElement.getAttribute("data-theme"));

/** Press the theme button until it shows `name`: each press moves to the next of the three choices. */
async function chooseTheme(page: Page, name: string) {
  const btn = page.locator("[data-theme-btn]");
  for (let i = 0; i < 3 && (await btn.getAttribute("aria-label")) !== `Theme: ${name}`; i++) await btn.click();
  await expect(btn).toHaveAttribute("aria-label", `Theme: ${name}`);
  await expect(page.getByRole("menu", { name: "Theme" })).toHaveCount(0);
}

test.describe("with the system in dark mode", () => {
  test.use({ colorScheme: "dark" });

  test("nothing stored: the canvas is dark with no data-theme", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("[data-part]").first()).toBeVisible();
    await expect.poll(() => canvasBg(page)).toBe(DARK_CANVAS);
    expect(await htmlTheme(page)).toBeNull();
    await expect(page.getByRole("button", { name: "Theme: Match system" })).toBeVisible();
  });

  test("Match system follows the system as it changes", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("[data-part]").first()).toBeVisible();
    await expect.poll(() => canvasBg(page)).toBe(DARK_CANVAS);
    await page.emulateMedia({ colorScheme: "light" });
    await expect.poll(() => canvasBg(page)).toBe(LIGHT_CANVAS);
    await page.emulateMedia({ colorScheme: "dark" });
    await expect.poll(() => canvasBg(page)).toBe(DARK_CANVAS);
  });

  test("choosing Light stays light after a reload", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("[data-part]").first()).toBeVisible();
    await chooseTheme(page, "Light");
    await expect.poll(() => canvasBg(page)).toBe(LIGHT_CANVAS);
    await page.reload();
    await expect(page.locator("[data-part]").first()).toBeVisible();
    expect(await htmlTheme(page)).toBe("light");
    await expect.poll(() => canvasBg(page)).toBe(LIGHT_CANVAS);
    await expect(page.getByRole("button", { name: "Theme: Light" })).toBeVisible();
  });

  test("the exported SVG keeps its white background", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("[data-part]").first()).toBeVisible();
    await expect.poll(() => canvasBg(page)).toBe(DARK_CANVAS);
    await page.getByRole("button", { name: "Export" }).click();
    const [d] = await Promise.all([
      page.waitForEvent("download"),
      page.locator('[role="menu"][aria-label="Export"]').getByRole("menuitem", { name: "Diagram (SVG)" }).click(),
    ]);
    const svg = (await readFile((await d.path())!)).toString("utf8");
    expect(svg.match(/<rect[^>]*>/)?.[0]).toContain('fill="#FFFFFF"');
  });
});

test("Dark chosen with a light system is set at first paint after a reload", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await expect.poll(() => canvasBg(page)).toBe(LIGHT_CANVAS);
  await chooseTheme(page, "Dark");
  expect(await htmlTheme(page)).toBe("dark");
  await expect.poll(() => canvasBg(page)).toBe(DARK_CANVAS);
  // Reload with the app's code held back: only the inline script in index.html runs.
  await page.route("**/assets/*.js", (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
  await page.reload();
  expect(await htmlTheme(page)).toBe("dark");
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe(DARK_CANVAS);
});

for (const width of [760, 960, 1119]) {
  test(`the top bar with the theme button stays one row at ${width} px wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await expect(page.locator("[data-part]").first()).toBeVisible();
    const height = await page.locator(".topbar").evaluate((e) => e.getBoundingClientRect().height);
    expect(height).toBeLessThan(70);
    await expect(page.getByRole("button", { name: "Theme: Match system" })).toBeVisible();
  });
}

test("the site icon is served in every form the head links", async ({ page, request }) => {
  await page.goto("/");
  const links = await page.locator('link[rel="icon"], link[rel="apple-touch-icon"], link[rel="manifest"]').evaluateAll((els) => els.map((e) => e.getAttribute("href") ?? ""));
  expect(links).toEqual(["/favicon.ico", "/favicon.svg", "/apple-touch-icon.png", "/manifest.json"]);
  const types: Record<string, string> = {
    "/favicon.ico": "image/",
    "/favicon.svg": "image/svg+xml",
    "/apple-touch-icon.png": "image/png",
    "/manifest.json": "application/json",
  };
  for (const [href, type] of Object.entries(types)) {
    const r = await request.get(href);
    expect(r.status(), href).toBe(200);
    expect(r.headers()["content-type"], href).toContain(type);
  }
  const manifest = await (await request.get("/manifest.json")).json();
  for (const icon of manifest.icons) expect((await request.get(icon.src)).status(), icon.src).toBe(200);
});

test("Lab: without a companion the Pi 5 console shows how to start it and the scripted REPL still answers", async ({ page }) => {
  // Nothing of the terminal (xterm.js) loads when no Vizio Lab answers.
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  // A refused socket is logged by the browser as a console error, which these tests fail on: a socket
  // that closes before hello stands for "nothing answers" and the panel treats both the same.
  await page.routeWebSocket(/127\.0\.0\.1:7340/, (ws) => void ws.close());
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await tutorial(page).getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("button", { name: "Examples" }).click();
  await page.getByRole("dialog", { name: "Examples" }).getByRole("button", { name: "Open the LiDAR scanner example" }).click();
  await expect(page.getByRole("textbox", { name: "Design name" })).toHaveValue("LiDAR scanner");
  await page.getByRole("button", { name: "Console" }).click();
  const panel = page.getByRole("region", { name: "Console" });
  await expect(panel.getByText("Vizio Lab for the Linux boards isn't running on this computer.")).toBeVisible({ timeout: 5000 });
  await expect(panel.getByText(`docker run --rm --init -p 127.0.0.1:7340:7340 ghcr.io/henrycooper86/vizio-lab:${LAB_VERSION}`)).toBeVisible();
  await expect(panel.getByRole("button", { name: "Copy" })).toBeVisible();
  const input = panel.getByLabel("Console input");
  await input.fill("print(6*7)");
  await input.press("Enter");
  await expect(panel.getByRole("log")).toContainText("42");
  expect(requests.filter((u) => /xterm|Terminal/i.test(u))).toEqual([]);
});

test("Lab: a companion's shell shows in the terminal, and keys travel to it", async ({ page }) => {
  const typed: string[] = [];
  await page.routeWebSocket(/127\.0\.0\.1:7340/, (ws) => {
    ws.onMessage((raw) => {
      const m = JSON.parse(String(raw));
      if (m.type === "hello") ws.send(JSON.stringify({ type: "hello", protocol: m.protocol, version: "0.0.0-test", arch: "arm64" }));
      if (m.type === "design") {
        ws.send(JSON.stringify({ type: "ready", user: "pi", host: "lidar-scanner", uarts: [], setupFile: null }));
        ws.send(JSON.stringify({ type: "term.out", data: "pi@lidar-scanner:~ $ " }));
      }
      if (m.type === "term.in") typed.push(m.data);
    });
  });
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await tutorial(page).getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("button", { name: "Examples" }).click();
  await page.getByRole("dialog", { name: "Examples" }).getByRole("button", { name: "Open the LiDAR scanner example" }).click();
  await page.getByRole("button", { name: "Console" }).click();
  const panel = page.getByRole("region", { name: "Console" });
  await expect(panel.getByText("Connected to Vizio Lab 0.0.0-test · pi@lidar-scanner")).toBeVisible();
  await expect(panel.locator(".console-terminal .xterm")).toBeVisible();
  await expect(panel.locator(".xterm-rows")).toContainText("pi@lidar-scanner:~ $");
  await page.keyboard.type("ls");
  await expect.poll(() => typed.join("")).toBe("ls");
});

test("the bottom panel is tabs: switch, collapse, and remember both after a reload", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  const tabs = page.getByRole("tablist", { name: "Bottom panel" });
  await expect(tabs.getByRole("tab")).toHaveText(["Pin table", "Parts list", "Power", "Console", "3D"]);
  await expect(page.getByRole("tabpanel", { name: "Pin table" })).toBeVisible();
  await tabs.getByRole("tab", { name: "Power" }).click();
  await expect(page.getByRole("tabpanel", { name: "Power" })).toBeVisible();
  await page.getByRole("button", { name: "Collapse panel" }).click();
  await expect(page.getByRole("tabpanel")).toHaveCount(0);
  await page.reload();
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await expect(tabs.getByRole("tab", { name: "Power" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("button", { name: "Expand panel" })).toHaveAttribute("aria-expanded", "false");
  await tabs.getByRole("tab", { name: "Parts list" }).click();
  await expect(page.getByRole("tabpanel", { name: "Parts list" })).toBeVisible();
});

test("Lab: the example car's Uno console, with no companion, shows the Arduino image's command", async ({ page }) => {
  await page.routeWebSocket(/127\.0\.0\.1:7341/, (ws) => void ws.close());
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await page.getByRole("button", { name: "Console" }).click();
  const panel = page.getByRole("region", { name: "Console" });
  await expect(panel.getByText("Vizio Lab for the Arduino Uno, Nano and Mega isn't running on this computer.")).toBeVisible({ timeout: 5000 });
  await expect(panel.getByText(`docker run --rm --init -p 127.0.0.1:7341:7340 ghcr.io/henrycooper86/vizio-lab-avr:${LAB_VERSION}`)).toBeVisible();
});

test("the Assistant floats over the workspace: the console keeps its width, and the folded card is only its header", async ({ page }) => {
  await page.routeWebSocket(/127\.0\.0\.1:7341/, (ws) => void ws.close());
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await page.getByRole("button", { name: "Console" }).click();
  const dock = page.getByRole("region", { name: "Console" });
  await expect(dock.getByLabel("Console input")).toBeVisible();
  const wide = (await dock.boundingBox())!;
  await page.getByRole("button", { name: "Assistant" }).click();
  const assistant = page.getByRole("region", { name: "Assistant" });
  await expect(assistant).toBeVisible();
  const d = (await dock.boundingBox())!;
  expect(d.width).toBeCloseTo(wide.width, 0);
  await assistant.getByRole("button", { name: "Fold the assistant" }).click();
  const folded = (await assistant.boundingBox())!;
  expect(folded.height).toBeLessThan(60);
  await page.reload();
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await page.getByRole("button", { name: "Assistant" }).click();
  await expect(assistant.getByRole("button", { name: "Unfold the assistant" })).toBeVisible();
});

test("a dialog's close button stays in view while its list scrolls, and a click outside closes it", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 520 }); // short: the Designs list has to scroll
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await page.getByRole("button", { name: "Designs" }).click();
  const dlg = page.getByRole("dialog", { name: "Designs" });
  await dlg.evaluate((el) => (el.scrollTop = el.scrollHeight));
  const close = dlg.getByRole("button", { name: "Close" });
  await expect(close).toHaveCount(1);
  await expect(close).toBeInViewport();
  await expect(dlg.getByRole("button", { name: "New design" })).toBeInViewport();
  await close.click();
  await expect(dlg).toHaveCount(0);
  await page.getByRole("button", { name: "Designs" }).click();
  await expect(dlg).toBeVisible();
  await page.mouse.click(20, 300); // the dimmed page beside the dialog
  await expect(dlg).toHaveCount(0);
});

test("the app links to the guide and the parts reference: Help lists both, and a part's card opens that part's entry", async ({ page, context }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await tutorial(page).getByRole("button", { name: "No thanks" }).click();
  // Help: under the tutorials, the two pages to read.
  await page.locator("button[data-help-btn]").click();
  const help = page.getByRole("dialog", { name: "Tutorials" });
  await expect(help.getByRole("link", { name: /User guide/ })).toHaveAttribute("href", "guide.html");
  await expect(help.getByRole("link", { name: /Parts reference/ })).toHaveAttribute("href", "parts.html");
  await help.getByRole("button", { name: "Close" }).click();
  // A part's card: its link opens that part's entry in a new tab.
  await page.locator('[data-part] [data-part-select]').first().click();
  const link = page.locator(".selection-card").getByRole("link", { name: "Pins and datasheets" });
  const href = await link.getAttribute("href");
  expect(href).toMatch(/^parts\.html#[a-z0-9-]+$/);
  const [ref] = await Promise.all([context.waitForEvent("page"), link.click()]);
  await ref.waitForLoadState();
  const id = href!.split("#")[1];
  await expect(ref.locator(`section[id="${id}"] h3`)).toBeVisible();
  await expect(ref.locator(`section[id="${id}"] h3`)).toBeInViewport();
  await ref.close();
});

test("an empty design shows a start panel with four ways to begin", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await tutorial(page).getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("button", { name: "Designs" }).click();
  await page.getByRole("button", { name: "New design" }).click();
  await expect(page.locator("[data-part]")).toHaveCount(0);
  const panel = page.getByRole("region", { name: "Start a design" });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("button")).toHaveText(["Pick a board", "Open an example", "Take the tutorial", /^Find the fault/]);
  // The board button puts the maker in the library's search box.
  await panel.getByRole("button", { name: "Pick a board" }).click();
  await expect(page.getByRole("searchbox", { name: "Search parts" })).toBeFocused();
  await panel.getByRole("button", { name: "Open an example" }).click();
  const gallery = page.getByRole("dialog", { name: "Examples" });
  await expect(gallery).toBeVisible();
  await gallery.getByRole("button", { name: "Close" }).click();
  await partId(page, "arduino-uno-r3");
  await expect(panel).toHaveCount(0);
});

test("a warning's Learn more link opens that check in the guide", async ({ page, context }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await tutorial(page).getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("button", { name: "Designs" }).click();
  await page.getByRole("button", { name: "New design" }).click();
  await partId(page, "arduino-uno-r3");
  await partId(page, "hc-sr04");
  await badge(page).click();
  const list = page.locator('section[aria-label="Warnings"]');
  const link = list.getByRole("link", { name: "Learn more" }).first();
  await expect(link).toHaveAttribute("href", "guide.html#check-unfinished");
  const opened = context.waitForEvent("page");
  await link.click();
  const guide = await opened;
  await guide.waitForLoadState();
  await expect(guide.locator("#check-unfinished")).toBeInViewport();
  await expect(guide.getByRole("navigation", { name: "Guide sections" }).locator('a[aria-current="location"]')).toHaveText(
    "Read the warnings",
  );
  await guide.close();
});

// The maker's own part (rulings R151): made in the form, placed and wired on
// the example's board like any part, listed in the pin table, and carried by
// a share link, which opens it read-only on a page that has never seen it.
test("your own part: made in the form, wired to the example's board, and carried by a share link", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await tutorial(page).getByRole("button", { name: "No thanks" }).click();
  const board = (await page.locator('[data-pin$=":3v3"]').first().getAttribute("data-pin"))!.split(":")[0];

  await page.getByRole("button", { name: "Make your own part" }).click();
  const form = page.getByRole("dialog", { name: "Make your own part" });
  await form.getByLabel("Name", { exact: true }).fill("Soil probe");
  const pins = form.locator("[data-pin-row]");
  await expect(pins).toHaveCount(2); // VCC and GND to start with
  await pins.nth(0).getByLabel("Lowest voltage (V)").fill("3");
  await pins.nth(0).getByLabel("Highest voltage (V)").fill("3.6");
  await form.getByRole("button", { name: "Save part" }).click();
  await expect(form).toBeHidden();

  const own = page.locator("[data-own-parts]");
  await expect(own.getByRole("button", { name: "Soil probe", exact: true })).toBeVisible();
  const type = (await own.locator("[data-part-type]").getAttribute("data-part-type"))!;
  expect(type).toMatch(/^custom-/);
  const probe = await partId(page, type);
  await dragPin(page, `${probe}:p1`, `${board}:3v3`);
  await dragPin(page, `${probe}:p2`, `${board}:gnd1`);
  await page.getByRole("tab", { name: "Pin table" }).click();
  const table = page.getByRole("tabpanel", { name: "Pin table" });
  await expect(table).toContainText("Soil probe · VCC");
  await expect(table).toContainText("Soil probe · GND");
  await expect(page.locator(`[data-part="${probe}"]`)).toHaveAttribute("data-ready", "true");

  const shared = await openShared(page, "Share");
  await expect(shared.locator(`[data-part="${probe}"]`)).toBeVisible();
  await expect(shared.locator(`[data-part="${probe}"]`)).toHaveAttribute("data-ready", "true");
  await expect(shared.getByRole("button", { name: "Make your own part" })).toHaveCount(0);
  await shared.locator(`[data-part="${probe}"] [data-part-select]`).click();
  const card = shared.locator(".selection-card");
  await expect(card).toContainText("Your own part: its figures were entered by hand, not taken from a datasheet.");
  await expect(card.getByRole("button", { name: "Edit part" })).toHaveCount(0);
});

// The 3D tab (rulings R156): MuJoCo in a worker follows the console's simulated
// STS3215. The physics state is on the view's root, so this holds whether or
// not the headless browser has WebGL.
test("3D: the Vision robot head's servo turns the arm in MuJoCo; nothing of it loads before the tab opens", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await tutorial(page).getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("button", { name: "Examples" }).click();
  await page.getByRole("dialog", { name: "Examples" }).getByRole("button", { name: "Open the Vision robot head example" }).click();
  await expect(page.getByRole("textbox", { name: "Design name" })).toHaveValue("Vision robot head");
  const heavy = () => requests.filter((u) => /mujoco|ArmView|Sim3DPanel|\.stl$/i.test(u));
  expect(heavy()).toEqual([]);

  await page.getByRole("tab", { name: "3D" }).click();
  const view = page.getByRole("region", { name: "3D view" });
  await expect(view).toContainText("No servo in this design has IDs 2, 3, 4, 5 and 6");
  await expect(view).toContainText("vizio.bus_servo(1).move(3000)");
  const arm = view.locator("[data-sim3d]");
  await expect(arm).toHaveAttribute("data-sim3d", "ready", { timeout: 60_000 });
  expect(heavy().some((u) => /mujoco[^/]*\.wasm$/.test(u))).toBe(true);
  const pan = async () => Number((await arm.getAttribute("data-joints"))?.split(",")[0] ?? NaN);
  await expect.poll(pan).toBeCloseTo(0, 1);

  // Move servo ID 1 from the console; the physics keeps running behind the Console tab.
  await page.getByRole("tab", { name: "Console" }).click();
  const panel = page.getByRole("region", { name: "Console" });
  const input = panel.getByLabel("Console input");
  await input.fill("vizio.bus_servo(1).move(3000)");
  await input.press("Enter");
  await page.getByRole("tab", { name: "3D" }).click();
  // 3000 steps is (3000 − 2048) × 2π / 4096 = 1.46 rad of shoulder pan.
  await expect.poll(pan, { timeout: 15_000 }).toBeGreaterThan(1.3);
  await expect(view.getByRole("row", { name: /Shoulder pan/ })).toContainText(/8\d°/);
  // The drawing where this browser has WebGL; the readout either way.
  if ((await arm.getAttribute("data-webgl")) === "yes") await expect(view.locator("canvas")).toBeVisible();
  else await expect(view).toContainText("This browser can't draw 3D here.");
  // Reset starts the physics over; the arm goes back to where the servo holds it.
  await view.getByRole("button", { name: "Reset", exact: true }).click();
  await expect.poll(pan, { timeout: 15_000 }).toBeGreaterThan(1.3);
});

// The bench and its case (rulings R165): the first-visit car's Uno on a desk,
// its power LED lit while the console runs, the console's pin list, and a
// printable case made by manifold-3d's wasm (loaded only then) and saved as STL.
test("3D: the bench lights the Uno, the console lists its pins, and the case downloads as STL", async ({ page }) => {
  test.setTimeout(180_000);
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await tutorial(page).getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("tab", { name: "3D" }).click();
  const view = page.getByRole("region", { name: "3D view" });
  const bench = view.locator("[data-bench]");
  await expect(bench).toBeVisible({ timeout: 30_000 });
  await expect(view.getByRole("button", { name: "Bench" })).toHaveAttribute("aria-pressed", "true");
  // The 3D tab runs the console: the board is simulated, so its ON LED is lit.
  await expect(bench).toHaveAttribute("data-lit", /:on\b/, { timeout: 15_000 });
  if ((await bench.getAttribute("data-bench")) === "ready") await expect(view.locator("canvas")).toBeVisible();
  expect(requests.some((u) => /manifold/i.test(u))).toBe(false);

  await view.getByLabel("Show the case").check();
  await expect(bench).toHaveAttribute("data-case", "ready", { timeout: 30_000 });
  expect(requests.some((u) => /manifold[^/]*\.wasm$/.test(u))).toBe(true);
  await expect(view.locator("[data-bench-size]")).toContainText(/^Outside: [\d.]+ × [\d.]+ × [\d.]+ mm/);
  const [d] = await Promise.all([page.waitForEvent("download"), view.getByRole("button", { name: "Base (STL)" }).click()]);
  expect(d.suggestedFilename()).toMatch(/-arduino-uno-r3-case-base\.stl$/);
  const stl = await readFile((await d.path())!);
  const triangles = stl.readUInt32LE(80);
  expect(triangles).toBeGreaterThan(100);
  expect(stl.length).toBe(84 + triangles * 50);

  await page.getByRole("tab", { name: "Console" }).click();
  const pins = page.getByRole("region", { name: "Console" }).locator("[data-console-pins]");
  await expect(pins).toBeVisible();
  await expect(pins.locator("th").first()).not.toBeEmpty();
});

// Live wires (rulings R166): while the console runs, the diagram's wires show what
// the simulated board puts on them, with a key; a command changes them.
test("live wires: the car's supply and ground glow while the console runs, and a motor command drives its wires high", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await tutorial(page).getByRole("button", { name: "No thanks" }).click();
  await expect(page.locator("[data-live]")).toHaveCount(0);
  await page.getByRole("tab", { name: "Console" }).click();
  const legend = page.locator("[data-live-legend]");
  await expect(legend).toBeVisible();
  await expect(legend).toContainText("Supply");
  await expect(page.locator('[data-wire][data-live="power"]').first()).toBeAttached();
  await expect(page.locator('[data-wire][data-live="ground"]').first()).toBeAttached();
  await expect(page.locator('[data-wire][data-live="high"]')).toHaveCount(0);
  // At rest the motors' wires carry nothing, and nothing marches (R195).
  await expect(page.locator('[data-wire][data-live="off"]')).toHaveCount(4);
  await expect(page.locator(".wire-live-march")).toHaveCount(0);
  const input = page.getByLabel("Console input");
  await input.fill("motor_a 160");
  await input.press("Enter");
  // IN1 from the Uno is high; the left motor's two wires carry its current, marching.
  await expect.poll(() => page.locator('[data-wire][data-live="high"]').count()).toBeGreaterThanOrEqual(1);
  await expect(page.locator('[data-wire][data-live="drive"]')).toHaveCount(2);
  await expect(page.locator(".wire-live-march")).toHaveCount(2);
  await expect(legend).toContainText("High");
  await expect(legend).toContainText("Motor current");
  // Another tab stops the console: the wires are as drawn again.
  await page.getByRole("tab", { name: "Pin table" }).click();
  await expect(page.locator("[data-live]")).toHaveCount(0);
  await expect(legend).toHaveCount(0);
});

// Each design its own robot, and Grab's feedback (rulings R167): the humanoid
// example opens on the Asimov 1 and an arm on the arm; in Grab mode the cursor says
// what is under it, and a press on a part fixed in place says it can't move.
test("3D: each example opens on its own robot, and Grab tells a part it can pull from one fixed in place", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1400, height: 1000 });
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await tutorial(page).getByRole("button", { name: "No thanks" }).click();
  const open = async (name: string) => {
    await page.getByRole("button", { name: "Examples" }).click();
    await page.getByRole("dialog", { name: "Examples" }).getByRole("button", { name: `Open the ${name} example` }).click();
  };
  await open("Robot arm");
  await page.getByRole("tab", { name: "3D" }).click();
  const view = page.getByRole("region", { name: "3D view" });
  const arm = view.locator("[data-sim3d]");
  await expect(arm).toHaveAttribute("data-robot", "so-arm100", { timeout: 60_000 });
  await open("Twenty-servo humanoid");
  await expect(arm).toHaveAttribute("data-robot", "asimov-1", { timeout: 60_000 });
  await expect(arm).toHaveAttribute("data-sim3d", "ready", { timeout: 60_000 });
  // The humanoid is held on its stand: its body is fixed, its arms and legs move.
  test.skip((await arm.getAttribute("data-webgl")) !== "yes", "no WebGL: nothing to point at");

  const beside = page.getByRole("button", { name: "Console beside" });
  if ((await beside.getAttribute("aria-pressed")) === "true") await beside.click();
  await page.getByRole("button", { name: "Larger view" }).click();
  await view.getByRole("button", { name: "Grab" }).click();
  const canvas = view.locator(".sim3d-canvas");
  await page.waitForTimeout(500);
  const box = (await canvas.boundingBox())!;
  // Find a part to pull and one fixed in place by hovering over the drawing. Empty space is neither:
  // a hidden joint-axis arrow once made every point a hit.
  const found: Record<string, { x: number; y: number }> = {};
  await page.mouse.move(box.x + 8, box.y + box.height - 8);
  await page.waitForTimeout(80);
  await expect(canvas).toHaveAttribute("data-grab-over", "");
  for (let fy = 0.1; fy <= 0.9 && !(found.movable && found.fixed); fy += 0.06)
    for (let fx = 0.3; fx <= 0.7 && !(found.movable && found.fixed); fx += 0.04) {
      const x = box.x + box.width * fx;
      const y = box.y + box.height * fy;
      await page.mouse.move(x, y);
      await page.waitForTimeout(60);
      const over = await canvas.getAttribute("data-grab-over");
      if ((over === "movable" || over === "fixed") && !found[over]) found[over] = { x, y };
    }
  expect(found.movable).toBeDefined();
  expect(found.fixed).toBeDefined();
  await expect(canvas).toHaveClass(/is-(movable|fixed)/);
  // A press on the fixed part pulls nothing and says why.
  const rest = await arm.getAttribute("data-joints");
  await page.mouse.move(found.fixed.x, found.fixed.y);
  await page.mouse.down();
  await page.mouse.move(found.fixed.x + 80, found.fixed.y - 40, { steps: 4 });
  await expect(view.locator("[data-grab-hint]")).toContainText("fixed in place");
  await page.waitForTimeout(400);
  await page.mouse.up();
  const moved = Math.max(...(await arm.getAttribute("data-joints"))!.split(",").map((q, i) => Math.abs(Number(q) - Number(rest!.split(",")[i]))));
  expect(moved).toBeLessThan(0.03);
});

// The robots from their makers' SimReady USD packages (rulings R168): each loads in
// MuJoCo when picked, with its joints, its credit, and nothing of it fetched before.
test("3D: the Franka FR3, FANUC CRX-10iA, Comau S18 1.7 and Asimov 1 load when picked, each with its own joints and credit", async ({ page }) => {
  test.setTimeout(180_000);
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await tutorial(page).getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("button", { name: "Examples" }).click();
  await page.getByRole("dialog", { name: "Examples" }).getByRole("button", { name: "Open the Six-servo bus arm example" }).click();
  await page.getByRole("tab", { name: "3D" }).click();
  const view = page.getByRole("region", { name: "3D view" });
  const arm = view.locator("[data-sim3d]");
  await expect(arm).toHaveAttribute("data-sim3d", "ready", { timeout: 60_000 });
  expect(requests.some((u) => /asimov|fr3v2|crx10ia|comau_s18/i.test(u))).toBe(false);
  for (const [id, joints, credit] of [
    ["franka-fr3", 7, "FR3 v2.1 by Franka Robotics GmbH"],
    ["fanuc-crx10ia", 6, "CRX-10iA by FANUC"],
    ["comau-s18", 6, "S18 1.7 by Comau"],
    ["asimov-1", 25, "Asimov 1 by Menlo Research"],
  ] as const) {
    await view.locator("[data-sim3d-robot]").selectOption(id);
    await expect(arm).toHaveAttribute("data-robot", id);
    await expect(arm).toHaveAttribute("data-sim3d", "ready", { timeout: 60_000 });
    await expect.poll(async () => ((await arm.getAttribute("data-joints")) ?? "").split(",").length).toBe(joints);
    await expect(view).toContainText(credit);
  }
  // The FR3 holds its ready pose at the servos' middle: joint 4 at −135°.
  await view.locator("[data-sim3d-robot]").selectOption("franka-fr3");
  await expect(arm).toHaveAttribute("data-sim3d", "ready", { timeout: 60_000 });
  await expect.poll(async () => Number(((await arm.getAttribute("data-joints")) ?? "").split(",")[3]), { timeout: 15_000 }).toBeCloseTo(-2.356, 1);
});

// The bench's detailed parts, CAD look and views (rulings R169): every part's size and its
// source in the dimensions table, a part picked from it, and the drafting views.
test("3D: the bench's CAD look lists each part's size and source, picks a part, and turns to the front and top views", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await tutorial(page).getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("tab", { name: "3D" }).click();
  const view = page.getByRole("region", { name: "3D view" });
  const bench = view.locator("[data-bench]");
  await expect(bench).toBeVisible({ timeout: 30_000 });
  await expect(bench).toHaveAttribute("data-look", "real");
  await view.getByRole("group", { name: "Look" }).getByRole("button", { name: "CAD" }).click();
  await expect(bench).toHaveAttribute("data-look", "cad");
  const dims = view.locator("[data-bench-dims]");
  await expect(dims.getByRole("row", { name: /HC-SR04/ })).toContainText("45 × 20 × 15");
  await expect(dims.getByRole("row", { name: /Arduino Uno R3/ })).toContainText("Maker's documents");
  await dims.getByRole("button", { name: "Arduino Uno R3" }).click();
  await expect(view.locator("[data-bench-picked]")).toContainText(/^Arduino Uno R3: [\d.]+ × 53.3 × [\d.]+ mm/);
  await view.getByRole("group", { name: "View" }).getByRole("button", { name: "Front" }).click();
  await expect(bench).toHaveAttribute("data-view", "front");
  await view.getByRole("group", { name: "View" }).getByRole("button", { name: "Top" }).click();
  await expect(bench).toHaveAttribute("data-view", "top");
  if ((await bench.getAttribute("data-bench")) === "ready") await expect(view.locator("canvas")).toBeVisible();
});

// The robot dog example (rulings R172): twelve servos, and the 3D tab opens on DEEP Robotics' Lite3,
// which the Pi's console moves; the other dogs load when picked.
test("3D: the robot dog example opens on the Lite3, the Pi's console moves a leg, and the other dogs load", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await tutorial(page).getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("button", { name: "Examples" }).click();
  await page.getByRole("dialog", { name: "Examples" }).getByRole("button", { name: "Open the Robot dog example" }).click();
  await expect(page.locator("[data-part]")).toHaveCount(17);
  await page.getByRole("tab", { name: "3D" }).click();
  const view = page.getByRole("region", { name: "3D view" });
  const arm = view.locator("[data-sim3d]");
  await expect(arm).toHaveAttribute("data-robot", "deep-lite3", { timeout: 60_000 });
  await expect(arm).toHaveAttribute("data-sim3d", "ready", { timeout: 60_000 });
  await expect(view.getByRole("row")).toHaveCount(12);
  await expect(view).toContainText("Lite3 by DEEP Robotics, from its SimReady package, licensed CC BY 4.0");
  const joints = async () => ((await arm.getAttribute("data-joints")) ?? "").split(",").map(Number);
  const before = (await joints())[1];
  const input = page.getByRole("region", { name: "Console" }).getByLabel("Console input");
  for (const line of ["import vizio", "vizio.bus_servo(2).move(2500)"]) {
    await input.fill(line);
    await input.press("Enter");
  }
  // ID 2 is the front left hip pitch: (2500 − 2048) × 2π / 4096 = 0.69 rad past its middle.
  await expect.poll(async () => (await joints())[1] - before, { timeout: 20_000 }).toBeGreaterThan(0.5);
  for (const id of ["deep-x30", "deep-m20"]) {
    await view.locator("[data-sim3d-robot]").selectOption(id);
    await expect(arm).toHaveAttribute("data-robot", id);
    await expect(arm).toHaveAttribute("data-sim3d", "ready", { timeout: 60_000 });
  }
});

// Hands on the bench (rulings R173): a part is dragged across the desk, turned, zoomed to and
// nudged from the keyboard; the arrangement is kept for the design and Tidy up undoes it.
test("3D: a bench part is dragged, turned, zoomed to and nudged; the arrangement survives a reload and Tidy up clears it", async ({ page }) => {
  // The bench is drawn without a graphics card in CI, and the hunt for a part under the cursor is many frames of it.
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1400, height: 1000 });
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await tutorial(page).getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("tab", { name: "3D" }).click();
  const view = page.getByRole("region", { name: "3D view" });
  const bench = view.locator("[data-bench]");
  await expect(bench).toBeVisible({ timeout: 30_000 });
  test.skip((await bench.getAttribute("data-bench")) !== "ready", "no WebGL: nothing to grab");
  await expect(bench).toHaveAttribute("data-moved", "0");
  const beside = page.getByRole("button", { name: "Console beside" });
  if ((await beside.getAttribute("aria-pressed")) === "true") await beside.click();
  await page.getByRole("button", { name: "Larger view" }).click();
  await page.waitForTimeout(700);
  const canvas = view.locator(".bench-stage canvas");
  const box = (await canvas.boundingBox())!;
  // The cursor is a hand over a part: find one.
  let at: { x: number; y: number } | null = null;
  for (let fy = 0.3; fy < 0.85 && !at; fy += 0.05)
    for (let fx = 0.3; fx < 0.85 && !at; fx += 0.04) {
      await page.mouse.move(box.x + box.width * fx, box.y + box.height * fy);
      await page.waitForTimeout(50);
      if ((await canvas.evaluate((c) => (c as HTMLElement).style.cursor)) === "grab") at = { x: box.x + box.width * fx, y: box.y + box.height * fy };
    }
  expect(at).not.toBeNull();
  await page.mouse.move(at!.x, at!.y);
  await page.mouse.down();
  await page.mouse.move(at!.x - 90, at!.y - 60, { steps: 6 });
  await page.mouse.up();
  await expect(bench).toHaveAttribute("data-moved", "1");
  // The dragged part is the picked one: its buttons are there.
  await expect(view.locator("[data-bench-picked]")).not.toHaveAttribute("data-bench-picked", "");
  const stored = () => page.evaluate(() => JSON.stringify(Object.values(JSON.parse(localStorage.getItem("vizio-maker-v1:bench-places") ?? "{}"))[0] ?? {}));
  const first = await stored();
  await view.getByRole("button", { name: "Turn 90°" }).click();
  await expect.poll(stored).toMatch(/,1\]/);
  await view.getByRole("button", { name: "Zoom to part" }).click();
  // Shift and an arrow key moves the picked part 5 mm.
  await view.getByRole("application").focus();
  await page.keyboard.press("Shift+ArrowRight");
  await expect.poll(stored).not.toBe(first);
  await page.reload();
  await page.getByRole("tab", { name: "3D" }).click();
  await expect(bench).toHaveAttribute("data-moved", "1", { timeout: 30_000 });
  await view.getByRole("button", { name: "Tidy up" }).click();
  await expect(bench).toHaveAttribute("data-moved", "0");
  await expect(view.getByRole("button", { name: "Tidy up" })).toHaveCount(0);
});

// The full arm (rulings R157): six STS3215s on one adapter and one 12 V 5 A
// supply, every joint of the 3D arm driven from the ESP32's Serial Monitor.
test("3D: the six-servo bus arm example has every joint, and the Serial Monitor moves two of them", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await tutorial(page).getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("button", { name: "Examples" }).click();
  await page.getByRole("dialog", { name: "Examples" }).getByRole("button", { name: "Open the Six-servo bus arm example" }).click();
  await expect(page.getByRole("textbox", { name: "Design name" })).toHaveValue("Six-servo bus arm");
  await expect(badge(page)).toHaveText("No problems");
  await expect(page.locator('[data-part][data-ready="true"]')).toHaveCount(9);

  await page.getByRole("tab", { name: "3D" }).click();
  const view = page.getByRole("region", { name: "3D view" });
  await expect(view).toContainText("servo 1 3000");
  await expect(view).not.toContainText("No servo in this design has");
  const arm = view.locator("[data-sim3d]");
  await expect(arm).toHaveAttribute("data-sim3d", "ready", { timeout: 60_000 });
  const joints = async () => ((await arm.getAttribute("data-joints")) ?? "").split(",").map(Number);
  expect(await joints()).toHaveLength(6);

  await page.getByRole("tab", { name: "Console" }).click();
  const input = page.getByRole("region", { name: "Console" }).getByLabel("Console input");
  for (const line of ["servo 1 3000", "servo 5 1500"]) {
    await input.fill(line);
    await input.press("Enter");
  }
  await page.getByRole("tab", { name: "3D" }).click();
  // Shoulder pan to (3000 − 2048) × 2π / 4096 = 1.46 rad; wrist roll to (1500 − 2048) × 2π / 4096 = −0.84 rad.
  await expect.poll(async () => (await joints())[0], { timeout: 20_000 }).toBeGreaterThan(1.3);
  await expect.poll(async () => (await joints())[4], { timeout: 20_000 }).toBeLessThan(-0.7);
});

// Ruling R160: a design without the arm reaches it in one press, and the
// console shows beside the 3D view, so a command and the arm are seen together.
test("3D: the empty view opens the arm example, and the console beside it moves the arm with no tab change", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await tutorial(page).getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("tab", { name: "3D" }).click();
  const view = page.getByRole("region", { name: "3D view" });
  // A design with no arm opens on the bench (R165): the robot, and its offer, are a press away.
  await view.getByRole("button", { name: "Robot" }).click();
  await view.getByRole("button", { name: "Open the Six-servo bus arm example" }).click();
  await expect(page.getByRole("textbox", { name: "Design name" })).toHaveValue("Six-servo bus arm");
  const arm = view.locator("[data-sim3d]");
  await expect(arm).toHaveAttribute("data-sim3d", "ready", { timeout: 60_000 });

  // Both at once: the 3D tab is still the selected one.
  await expect(page.getByRole("tab", { name: "3D" })).toHaveAttribute("aria-selected", "true");
  const input = page.getByRole("region", { name: "Console" }).getByLabel("Console input");
  await expect(input).toBeVisible();
  await expect(view).toBeVisible();
  const consoleBox = (await page.getByRole("region", { name: "Console" }).boundingBox())!;
  const viewBox = (await view.boundingBox())!;
  expect(consoleBox.x + consoleBox.width).toBeLessThanOrEqual(viewBox.x + 1);
  expect(consoleBox.width).toBeGreaterThan(300);
  // The caret is already in the console, and the panel is tall enough to show the arm.
  await expect(input).toBeFocused();
  expect(viewBox.height).toBeGreaterThan(250);
  await page.keyboard.type("servo 1 3000");
  await page.keyboard.press("Enter");
  await expect.poll(async () => Number((await arm.getAttribute("data-joints"))?.split(",")[0]), { timeout: 20_000 }).toBeGreaterThan(1.3);

  // The button turns it off, and the view has the panel to itself again.
  await page.getByRole("button", { name: "Console beside" }).click();
  await expect(input).toBeHidden();
  await expect(view).toBeVisible();
});

// Ruling R161: hobby servos given a joint in their card are an arm too.
test("3D: the Robot arm example's hobby servos move the arm, and a servo's card says which joint it is", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await tutorial(page).getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("button", { name: "Examples" }).click();
  await page.getByRole("dialog", { name: "Examples" }).getByRole("button", { name: "Open the Robot arm example" }).click();
  await expect(page.getByRole("textbox", { name: "Design name" })).toHaveValue("Robot arm");
  await expect(badge(page)).toHaveText("No problems");

  await page.getByRole("tab", { name: "3D" }).click();
  const view = page.getByRole("region", { name: "3D view" });
  const arm = view.locator("[data-sim3d]");
  await expect(arm).toHaveAttribute("data-sim3d", "ready", { timeout: 60_000 });
  await expect(view).toContainText("Each hobby servo turns the joint chosen in its card");
  await expect(view).toContainText("No servo in this design is joints 4 and 5");
  await expect(view).toContainText("servo1 150");
  const joints = async () => ((await arm.getAttribute("data-joints")) ?? "").split(",").map(Number);
  await expect.poll(async () => (await joints())[0], { timeout: 15_000 }).toBeCloseTo(0, 1);

  const input = page.getByRole("region", { name: "Console" }).getByLabel("Console input");
  await input.fill("servo1 150");
  await input.press("Enter");
  // 150° of horn is 60° past the middle: 1.05 rad of shoulder pan.
  await expect.poll(async () => (await joints())[0], { timeout: 20_000 }).toBeGreaterThan(0.9);

  // The card of the base servo names its joint; taking it away leaves the pan at its middle.
  const base = page.locator("[data-part]", { hasText: "Base servo" });
  await base.locator("[data-part-select]").click();
  const joint = page.locator(".selection-card [data-part-joint]");
  await expect(joint).toHaveValue("1");
  await joint.selectOption("");
  await expect(view).toContainText("No servo in this design is joints 1, 4 and 5");
  await expect.poll(async () => (await joints())[0], { timeout: 20_000 }).toBeLessThan(0.2);
});

// Rulings R162, R171: the humanoid, the Menlo Asimov 1. Its model loads only when picked, bus IDs 1-6 are its left leg, and it hangs on its stand.
test("3D: the Asimov 1 humanoid loads when picked and the six-servo example moves its left hip and knee", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await tutorial(page).getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("button", { name: "Examples" }).click();
  await page.getByRole("dialog", { name: "Examples" }).getByRole("button", { name: "Open the Six-servo bus arm example" }).click();
  await page.getByRole("tab", { name: "3D" }).click();
  const view = page.getByRole("region", { name: "3D view" });
  const arm = view.locator("[data-sim3d]");
  await expect(arm).toHaveAttribute("data-sim3d", "ready", { timeout: 60_000 });
  const stl = () => requests.filter((u) => /\.stl$/.test(u)).length;
  const before = stl();

  await view.locator("[data-sim3d-robot]").selectOption("asimov-1");
  await expect(arm).toHaveAttribute("data-robot", "asimov-1");
  await expect(arm).toHaveAttribute("data-sim3d", "ready", { timeout: 60_000 });
  expect(stl()).toBeGreaterThan(before);
  await expect(view.getByRole("row")).toHaveCount(25);
  await expect(view).toContainText("It is held on a stand");
  await expect(view).toContainText("Asimov 1 by Menlo Research, from its SimReady package, licensed CC BY 4.0");
  const joints = async () => ((await arm.getAttribute("data-joints")) ?? "").split(",").map(Number);
  expect(await joints()).toHaveLength(25);

  const input = page.getByRole("region", { name: "Console" }).getByLabel("Console input");
  for (const line of ["servo 1 2600", "servo 4 2700"]) {
    await input.fill(line);
    await input.press("Enter");
  }
  // (2600 − 2048) × 2π / 4096 = 0.85 rad of left hip pitch; (2700 − 2048) × 2π / 4096 = 1.0 rad of left knee.
  await expect.poll(async () => (await joints())[0], { timeout: 20_000 }).toBeGreaterThan(0.75);
  await expect.poll(async () => (await joints())[3], { timeout: 20_000 }).toBeGreaterThan(0.9);
  await expect(view.getByRole("row", { name: /Left hip pitch/ })).toContainText(/4\d°/);
  // The waist, which no servo here drives, stays still.
  expect(Math.abs((await joints())[12])).toBeLessThan(0.05);

  // The quadruped too.
  await view.locator("[data-sim3d-robot]").selectOption("unitree-go2");
  await expect(arm).toHaveAttribute("data-sim3d", "ready", { timeout: 60_000 });
  await expect(view.getByRole("row")).toHaveCount(12);
  await expect.poll(async () => (await joints()).length).toBe(12);
});

// Ruling R164: the view's own controls, with the real engine: time, a joint set by hand, a pull on a link, and the view options.
test("3D: pause, step and speed; a slider sets a joint; Grab pulls the arm; the view options are remembered", async ({ page }) => {
  // About a minute with a graphics card. CI draws it without one, some four times slower, and it
  // ran out of 180 seconds there while still hunting for the arm.
  test.setTimeout(480_000);
  await page.setViewportSize({ width: 1400, height: 1000 });
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await tutorial(page).getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("button", { name: "Examples" }).click();
  await page.getByRole("dialog", { name: "Examples" }).getByRole("button", { name: "Open the Six-servo bus arm example" }).click();
  await page.getByRole("tab", { name: "3D" }).click();
  const view = page.getByRole("region", { name: "3D view" });
  const arm = view.locator("[data-sim3d]");
  await expect(arm).toHaveAttribute("data-sim3d", "ready", { timeout: 60_000 });
  const time = async () => Number(await arm.getAttribute("data-time"));
  const joints = async () => ((await arm.getAttribute("data-joints")) ?? "").split(",").map(Number);
  await expect.poll(time).toBeGreaterThan(0.3);

  // Pause holds the clock; Step moves it on by one frame; Play runs it again.
  await expect(view.getByRole("button", { name: "Step" })).toBeDisabled();
  await view.getByRole("button", { name: "Pause" }).click();
  await page.waitForTimeout(300);
  const held = await time();
  await page.waitForTimeout(400);
  expect(await time()).toBe(held);
  await view.getByRole("button", { name: "Step" }).click();
  await expect.poll(time).toBeGreaterThan(held);
  expect((await time()) - held).toBeLessThan(0.05);
  await view.getByRole("button", { name: "Play" }).click();
  await expect.poll(time).toBeGreaterThan(held + 0.3);

  // Quarter speed: about a quarter of a second of physics in a second.
  await view.getByLabel("Speed").selectOption("0.25");
  await page.waitForTimeout(300);
  const t0 = await time();
  await page.waitForTimeout(2000);
  const slow = (await time()) - t0;
  expect(slow).toBeGreaterThan(0.25);
  expect(slow).toBeLessThan(0.9);
  await view.getByLabel("Speed").selectOption("1");

  // A slider sets the elbow to 60° whatever its servo says, and the note's button gives it back.
  const before = (await joints())[2];
  const elbow = view.getByRole("slider", { name: "Set Elbow by hand" });
  await elbow.fill("60");
  await expect(arm).toHaveAttribute("data-held", "1");
  await expect(view).toContainText("1 joint is set by hand here");
  await expect.poll(async () => (await joints())[2], { timeout: 20_000 }).toBeCloseTo(Math.PI / 3, 1);
  await view.getByRole("button", { name: "Follow the servos again" }).click();
  await expect(arm).toHaveAttribute("data-held", "0");
  await expect.poll(async () => (await joints())[2], { timeout: 20_000 }).toBeCloseTo(before, 1);

  // The drawing's own controls need WebGL.
  await expect(arm).toHaveAttribute("data-webgl", "yes");
  await view.getByText("View options").click();
  for (const key of ["wireframe", "axes", "contacts", "follow"]) await view.locator(`[data-sim3d-option="${key}"]`).check();
  await view.getByText("View options").click();

  // Grab: a drag on the arm pulls it off its pose, and it comes back when let go.
  const beside = page.getByRole("button", { name: "Console beside" });
  if ((await beside.getAttribute("aria-pressed")) === "true") await beside.click();
  await page.getByRole("button", { name: "Larger view" }).click();
  await page.waitForTimeout(500);
  await view.getByRole("button", { name: "Grab" }).click();
  await expect(view).toContainText("Grab is on");
  const rest = await joints();
  const canvas = view.locator(".sim3d-canvas");
  const box = (await canvas.boundingBox())!;
  // Find the arm: hover until the pointer is over a part a pull moves (R167), then pull it.
  const off = async () => Math.max(...(await joints()).map((q, i) => Math.abs(q - rest[i])));
  const spots: { x: number; y: number }[] = [];
  for (let fy = 0.15; fy <= 0.9 && spots.length < 4; fy += 0.05)
    for (let fx = 0.25; fx <= 0.75 && spots.length < 4; fx += 0.04) {
      await page.mouse.move(box.x + box.width * fx, box.y + box.height * fy);
      await page.waitForTimeout(40);
      if ((await canvas.getAttribute("data-grab-over")) === "movable") spots.push({ x: box.x + box.width * fx, y: box.y + box.height * fy });
    }
  expect(spots.length).toBeGreaterThan(0);
  let pulled = 0;
  for (const { x, y } of spots) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await expect(canvas).toHaveAttribute("data-grab-over", "pulling");
    await page.mouse.move(x + 120, y - 60, { steps: 6 });
    await page.waitForTimeout(500);
    pulled = await off();
    await page.mouse.up();
    if (pulled > 0.03) break;
  }
  expect(pulled).toBeGreaterThan(0.03);
  await expect.poll(off, { timeout: 20_000 }).toBeLessThan(0.03);
  await view.getByRole("button", { name: "Grab" }).click();
  await expect(view).not.toContainText("Grab is on");

  // The options are remembered on this device; nothing went wrong drawing them.
  await page.reload();
  await page.getByRole("tab", { name: "3D" }).click();
  await expect(arm).toHaveAttribute("data-sim3d", "ready", { timeout: 60_000 });
  await view.getByText("View options").click();
  for (const key of ["wireframe", "axes", "contacts", "follow"]) await expect(view.locator(`[data-sim3d-option="${key}"]`)).toBeChecked();
});

// Rulings R163, R171: the twenty-servo example, opened from the humanoid's own view, drives the Asimov 1's first twenty joints, and the Pi's Python console turns its waist and neck.
test("3D: the humanoid's view opens the twenty-servo example, and the Pi's console turns its waist", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await tutorial(page).getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("button", { name: "Examples" }).click();
  await page.getByRole("dialog", { name: "Examples" }).getByRole("button", { name: "Open the Six-servo bus arm example" }).click();
  await page.getByRole("tab", { name: "3D" }).click();
  const view = page.getByRole("region", { name: "3D view" });
  const arm = view.locator("[data-sim3d]");
  await expect(arm).toHaveAttribute("data-sim3d", "ready", { timeout: 60_000 });
  await view.locator("[data-sim3d-robot]").selectOption("asimov-1");
  await expect(arm).toHaveAttribute("data-sim3d", "ready", { timeout: 60_000 });

  // Six servos leave nineteen joints without one: the view offers the example that has them all.
  await view.getByRole("button", { name: "Open the Twenty-servo humanoid example" }).click();
  await expect(page.locator("[data-part]")).toHaveCount(29);
  await expect(arm).toHaveAttribute("data-robot", "asimov-1");
  await expect(arm).toHaveAttribute("data-sim3d", "ready", { timeout: 60_000 });
  // The example has no servo for the right arm (21 to 25), and the view no longer offers what is already open.
  await expect(view.getByRole("button", { name: "Open the Twenty-servo humanoid example" })).toHaveCount(0);
  await expect(view).toContainText("IDs 21, 22, 23, 24 and 25");

  const joints = async () => ((await arm.getAttribute("data-joints")) ?? "").split(",").map(Number);
  const input = page.getByRole("region", { name: "Console" }).getByLabel("Console input");
  for (const line of ["import vizio", "vizio.bus_servo(13).move(2600)", "vizio.bus_servo(19).move(2500)"]) {
    await input.fill(line);
    await input.press("Enter");
  }
  // ID 13 is the waist, on the third adapter; ID 19 the neck, on the fourth. (2600 − 2048) × 2π / 4096 = 0.85 rad.
  await expect.poll(async () => (await joints())[12], { timeout: 20_000 }).toBeGreaterThan(0.75);
  await expect.poll(async () => (await joints())[18], { timeout: 20_000 }).toBeGreaterThan(0.6);
});

// The second 3D robot (rulings R158): Comau's N-220-27, loaded only when it is
// picked, its six axes following the same six servos.
test("3D: the Comau N-220-27 loads when picked, its axes follow the servos, and the choice survives a reload", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await tutorial(page).getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("button", { name: "Examples" }).click();
  await page.getByRole("dialog", { name: "Examples" }).getByRole("button", { name: "Open the Six-servo bus arm example" }).click();
  await page.getByRole("tab", { name: "3D" }).click();
  const view = page.getByRole("region", { name: "3D view" });
  const arm = view.locator("[data-sim3d]");
  await expect(arm).toHaveAttribute("data-sim3d", "ready", { timeout: 60_000 });
  await expect(arm).toHaveAttribute("data-robot", "so-arm100");
  const comauMeshes = () => requests.filter((u) => /link_\d_(red|black|gray)-[^/]*\.stl$|base_link_(red|gray)-[^/]*\.stl$/.test(u));
  expect(comauMeshes()).toEqual([]); // nothing of the Comau before it is picked

  await view.locator("[data-sim3d-robot]").selectOption("comau-n220");
  await expect(arm).toHaveAttribute("data-robot", "comau-n220");
  await expect(arm).toHaveAttribute("data-sim3d", "ready", { timeout: 60_000 });
  expect(comauMeshes()).toHaveLength(12);
  await expect(view).toContainText("no hobby servo drives one");
  await expect(view).toContainText("N-220-27 by Comau");
  await expect(view).toContainText("CC BY 4.0");
  await expect(view.getByRole("row", { name: /Axis 6/ })).toBeVisible();
  const joints = async () => ((await arm.getAttribute("data-joints")) ?? "").split(",").map(Number);
  // Every servo at its middle: every axis at Comau's zero.
  await expect.poll(async () => (await joints()).every((q) => Math.abs(q) < 0.02), { timeout: 15_000 }).toBe(true);

  await page.getByRole("tab", { name: "Console" }).click();
  const input = page.getByRole("region", { name: "Console" }).getByLabel("Console input");
  await input.fill("servo 2 2400");
  await input.press("Enter");
  await page.getByRole("tab", { name: "3D" }).click();
  // (2400 − 2048) × 2π / 4096 = 0.54 rad on axis 2.
  await expect.poll(async () => (await joints())[1], { timeout: 20_000 }).toBeGreaterThan(0.45);
  expect((await joints())[1]).toBeLessThan(0.6);
  // The crate's own command, as the view gives it: axis 1 to (2700 − 2048) × 2π / 4096 = 1.0 rad, through the crate.
  await expect(view).toContainText("position 2700");
  await page.getByRole("tab", { name: "Console" }).click();
  await input.fill("servo 1 2700");
  await input.press("Enter");
  await page.getByRole("tab", { name: "3D" }).click();
  await expect.poll(async () => (await joints())[0], { timeout: 20_000 }).toBeGreaterThan(0.9);
  if ((await arm.getAttribute("data-webgl")) === "yes") await expect(view.locator("canvas")).toBeVisible();

  await page.reload();
  await page.getByRole("tab", { name: "3D" }).click();
  await expect(page.getByRole("region", { name: "3D view" }).locator("[data-sim3d]")).toHaveAttribute("data-robot", "comau-n220", { timeout: 60_000 });
});

// Rulings R175: the Plant monitor example on the new analog sensors. The Serial Monitor reads them under
// their own names, the soil sensor gives DFRobot's dry reading at 0 % moisture, and the diagram draws both gauges.
test("the plant monitor example: the Serial Monitor reads the soil and light sensors, and the diagram shows their gauges", async ({ page }) => {
  await page.routeWebSocket(/127\.0\.0\.1:7341/, (ws) => void ws.close());
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await tutorial(page).getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("button", { name: "Examples" }).click();
  await page.getByRole("dialog", { name: "Examples" }).getByRole("button", { name: "Open the Plant monitor example" }).click();
  await expect(page.locator("[data-part]")).toHaveCount(5);
  await expect(page.locator(".warn-badge")).toHaveText("No problems");
  await page.getByRole("button", { name: "Console" }).click();
  const panel = page.getByRole("region", { name: "Console" });
  await expect(panel.getByRole("list", { name: "Devices" }).getByRole("listitem")).toHaveCount(4);
  await expect(page.locator('[data-layer="sim"] [data-sim-gauge="moisture"]')).toBeAttached();
  await expect(page.locator('[data-layer="sim"] [data-sim-gauge="light"]')).toHaveAttribute("data-sim-percent", "50");
  const input = panel.getByLabel("Console input");
  await input.fill("read light");
  await input.press("Enter");
  // Half light on the Uno's 5 V: half of its 10 bits.
  await expect(panel.getByRole("log")).toContainText(/light: 51[12]/);
  await panel.getByRole("slider", { name: /Soil moisture/ }).fill("0");
  await input.fill("read soil");
  await input.press("Enter");
  await expect(panel.getByRole("log")).toContainText("soil: 520");
  await expect(page.locator('[data-layer="sim"] [data-sim-gauge="moisture"]')).toHaveAttribute("data-sim-percent", "0");
});
