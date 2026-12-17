import { test, expect, fakeClaude } from "./fixtures";
import type { Page } from "@playwright/test";

const noSideScroll = async (page: Page) => {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(wide, "page scrolls sideways").toBe(false);
};

const dismissOffer = (page: Page) =>
  page.locator('section[aria-label="Tutorial"]').getByRole("button", { name: "No thanks" }).click();

async function addPartFromDrawer(page: Page, type: string, partsButton = "Parts") {
  const tile = page.locator(`[data-part-type="${type}"]`);
  await page.getByRole("button", { name: partsButton, exact: true }).tap();
  await tile.tap();
  // The drawer closes after an add; wait for that before the next step.
  await expect(tile).toBeHidden();
}

// Centre of the pin's circle, in page coordinates.
async function pinCentre(page: Page, pin: string) {
  const box = await page.locator(`[data-pin="${pin}"] circle`).first().boundingBox();
  if (!box) throw new Error(`pin ${pin} has no box`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

// Taps a pin and waits for the expected outcome: the first tap of a wire shows
// the hint naming that pin, the second tap adds a wire. An ambiguous tap only
// zooms in and shows a note, so re-read the pin centre and tap again.
async function tapPin(page: Page, pin: string, step: "first" | "second", label = "") {
  // A zoom shows a second-line note under the hint, whatever the language.
  const zoomed = page.locator(".wire-hint .wire-hint-note");
  const wires = page.locator("[data-wire]");
  const wiresBefore = await wires.count();
  const done = async () => {
    if (step === "second") return (await wires.count()) > wiresBefore;
    const texts = await page.locator(".wire-hint").allTextContents();
    // English "· VCC — tap the other pin"; Chinese "· VCC——点按另一个引脚".
    return texts.some((t) => t.includes(`· ${label} — tap the other pin`) || t.includes(`· ${label}——点按另一个引脚`));
  };
  const viewport = () => page.locator("[data-viewport]").getAttribute("transform");
  const noteText = async () => ((await zoomed.isVisible()) ? ((await zoomed.textContent()) ?? "") : "");
  // The note stays until the next tap, so a new note is told by its text changing and a
  // zoom by the view changing. A note with no zoom means the tap was refused (a pin
  // covered, or already at the top zoom).
  for (let i = 0; i < 4; i++) {
    const before = await viewport();
    const noteBefore = await noteText();
    const c = await pinCentre(page, pin);
    await page.touchscreen.tap(c.x, c.y);
    await expect
      .poll(async () => (await done()) || (await viewport()) !== before || (await noteText()) !== noteBefore, {
        timeout: 5000,
      })
      .toBe(true);
    if (await done()) return;
    if ((await viewport()) === before) {
      throw new Error(`tap on ${pin} was refused: "${await noteText()}"`);
    }
  }
  throw new Error(`could not pick ${pin} on the ${step} tap: still ambiguous after 4 tries`);
}

async function setUpUnoAndSensor(page: Page) {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await dismissOffer(page);
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Designs" }).click();
  await page.getByRole("button", { name: "New design" }).click();
  await addPartFromDrawer(page, "arduino-uno-r3");
  await expect(page.locator("[data-part]")).toHaveCount(1);
  await addPartFromDrawer(page, "hc-sr04");
  await expect(page.locator("[data-part]")).toHaveCount(2);
  const ids = await page.locator("[data-part]").evaluateAll((els) => els.map((e) => e.getAttribute("data-part") ?? ""));
  return ids;
}

test("phone: the example fits with no sideways scroll", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await noSideScroll(page);

  await page.getByRole("button", { name: "Parts", exact: true }).click();
  await expect(page.locator('[data-part-type="arduino-uno-r3"]')).toBeVisible();
  await noSideScroll(page);
  await page.getByRole("button", { name: "Close parts" }).click();
  await expect(page.locator('[data-part-type="arduino-uno-r3"]')).toBeHidden();

  await dismissOffer(page);
  await page.locator("[data-part]").first().tap();
  await expect(page.locator(".selection-card")).toBeVisible();
  await noSideScroll(page);

  await page.getByRole("button", { name: "More" }).click();
  await expect(page.getByRole("menuitem", { name: "Share" })).toBeVisible();
  await noSideScroll(page);

  await page.getByRole("menuitem", { name: "Examples" }).tap();
  const gallery = page.getByRole("dialog", { name: "Examples" });
  const search = gallery.getByRole("searchbox");
  await search.fill("weather");
  await expect(gallery.getByRole("button", { name: "Open the Weather station example" })).toBeVisible();
  await gallery.getByRole("button", { name: "Clear search" }).tap();
  await expect(search).toBeFocused();
  expect(await gallery.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test("phone: tap one pin then another makes a wire", async ({ page }) => {
  const [uno, sensor] = await setUpUnoAndSensor(page);
  await tapPin(page, `${sensor}:vcc`, "first", "VCC");
  await expect(page.locator(".wire-hint")).toContainText("tap the other pin");
  await tapPin(page, `${uno}:5v`, "second");
  await expect(page.locator("[data-wire]")).toHaveCount(1);
  const card = page.locator(".selection-card");
  await expect(card).toContainText("VCC");
  await expect(card).toContainText("5V");
});

test("phone: the pin table is a list", async ({ page }) => {
  const [uno, sensor] = await setUpUnoAndSensor(page);
  await tapPin(page, `${sensor}:vcc`, "first", "VCC");
  await tapPin(page, `${uno}:5v`, "second");
  await expect(page.locator("[data-wire]")).toHaveCount(1);
  await page.getByRole("tab", { name: "Pin table" }).tap();
  await expect(page.locator("ul.pin-list li")).toHaveCount(1);
});

test("phone: a share link opens read-only", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  const count = await page.locator("[data-part]").count();
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Share" }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("#d=");
  const link = await page.evaluate(() => navigator.clipboard.readText());

  const shared = await context.newPage();
  await shared.goto(link);
  await expect(shared.getByText("You're viewing a shared design.")).toBeVisible();
  await expect(shared.locator("[data-part]")).toHaveCount(count);
  await noSideScroll(shared);
});

// The hands-on tutorial by touch, from Start to Finish.
const LANGS = {
  en: {
    region: "Tutorial", start: "Start", parts: "Parts", next: "Next", finish: "Finish",
    tapWord: "Tap", dragWord: /drag/i, steps: (n: number) => `Step ${n} of 6`, clean: "No problems",
  },
  zh: {
    region: "教程", start: "开始", parts: "元件", next: "下一步", finish: "完成",
    tapWord: "点按", dragWord: /拖/, steps: (n: number) => `第 ${n} 步，共 6 步`, clean: "没有问题",
  },
};

for (const [code, L] of Object.entries(LANGS)) {
  test.describe(`phone tutorial by touch (${code})`, () => {
    test.use({ locale: code === "zh" ? "zh-CN" : "en-US" });

    test("runs from Start to Finish with taps", async ({ page }) => {
      const card = page.locator(`section[aria-label="${L.region}"]`);
      // The pins the step points at (its rings), in data-pin form.
      const ringed = () =>
        page.locator("[data-tour-pin]").evaluateAll((els) => els.map((e) => e.getAttribute("data-tour-pin") ?? ""));
      // Every pin a step asks for must be clear of the docked card, and the
      // step must ring exactly those pins.
      const clearOfCard = async (pins: string[]) => {
        await expect.poll(async () => (await ringed()).sort()).toEqual([...pins].sort());
        const box = await card.boundingBox();
        if (!box) throw new Error("tutorial card has no box");
        for (const pin of pins) {
          const c = await pinCentre(page, pin);
          const inside = c.x >= box.x && c.x <= box.x + box.width && c.y >= box.y && c.y <= box.y + box.height;
          expect(inside, `${pin} is under the tutorial card`).toBe(false);
        }
      };
      const touchCopy = async () => {
        const text = (await card.textContent()) ?? "";
        expect(text).toContain(L.tapWord);
        expect(text).not.toMatch(L.dragWord);
      };

      await page.goto("/");
      await expect(page.locator("[data-part]").first()).toBeVisible();
      await card.getByRole("button", { name: L.start }).tap();
      await expect(card).toContainText(L.steps(1));
      await addPartFromDrawer(page, "arduino-uno-r3", L.parts);
      await expect(card).toContainText(L.steps(2));
      await addPartFromDrawer(page, "hc-sr04", L.parts);
      await expect(card).toContainText(L.steps(3));
      const ids = await page.locator("[data-part]").evaluateAll((els) => els.map((e) => e.getAttribute("data-part") ?? ""));
      const [uno, sensor] = ids;

      await touchCopy();
      await clearOfCard([`${sensor}:vcc`, `${uno}:5v`]);
      await tapPin(page, `${sensor}:vcc`, "first", "VCC");
      await tapPin(page, `${uno}:5v`, "second");
      await expect(page.locator("[data-wire]")).toHaveCount(1);
      await expect(card).toContainText(L.steps(4));

      await touchCopy();
      await clearOfCard([`${sensor}:trig`, `${uno}:d9`, `${sensor}:echo`, `${uno}:d10`]);
      await tapPin(page, `${sensor}:trig`, "first", "Trig");
      await tapPin(page, `${uno}:d9`, "second");
      await expect(page.locator("[data-wire]")).toHaveCount(2);
      await tapPin(page, `${sensor}:echo`, "first", "Echo");
      await tapPin(page, `${uno}:d10`, "second");
      await expect(page.locator("[data-wire]")).toHaveCount(3);
      await expect(card).toContainText(L.steps(5));

      // Step 5 quotes the warning, so it has no "Tap" wording: just no mouse-only copy.
      expect((await card.textContent()) ?? "").not.toMatch(L.dragWord);
      // The step points at one of the Uno's grounds: use the one it rings.
      const unoGround = (await ringed()).find((id) => id.startsWith(`${uno}:`));
      if (!unoGround) throw new Error("step 5 rings no Uno ground pin");
      await clearOfCard([`${sensor}:gnd`, unoGround]);
      await tapPin(page, `${sensor}:gnd`, "first", "GND");
      await tapPin(page, unoGround, "second");
      await expect(page.locator("[data-wire]")).toHaveCount(4);
      await expect(page.locator(".warn-badge")).toContainText(L.clean);

      await card.getByRole("button", { name: L.next }).tap();
      await card.getByRole("button", { name: L.finish }).tap();
      await expect(card).toHaveCount(0);
    });
  });
}

// A short phone: the docked card folds wiring steps after the first, and the
// view frames each step's pins above it, clear of every overlay.
test.describe("phone tutorial on a short screen", () => {
  test.use({ viewport: { width: 390, height: 667 } });

  test("frames every wiring step's pins above a compact card, and wires them by touch", async ({ page }) => {
    const card = page.locator('section[aria-label="Tutorial"]');
    const ringed = () =>
      page.locator("[data-tour-pin]").evaluateAll((els) => els.map((e) => e.getAttribute("data-tour-pin") ?? ""));
    // The pins the card framed last: the step's first pin and as many of the rest as fit.
    const framed = async () => ((await card.getAttribute("data-framed")) ?? "").split(" ").filter(Boolean);
    // Each framed pin is uncovered, inside the diagram, and at least 16 px above the card.
    const clear = async (pin: string) => {
      // Nothing covers the pin: what is at its circle's centre is part of the pin itself.
      const mine = await page.locator(`[data-pin="${pin}"] circle`).first().evaluate((el) => {
        const r = el.getBoundingClientRect();
        if (r.width === 0) return false;
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!hit && hit.closest("[data-pin]") === el.closest("[data-pin]");
      });
      if (!mine) return `${pin} is covered`;
      const c = await page.locator(`[data-pin="${pin}"] circle`).first().boundingBox();
      const area = await page.locator("section.diagram").boundingBox();
      const box = await card.boundingBox();
      if (!c || !area || !box) return `${pin}: no box`;
      if (c.x < area.x || c.y < area.y || c.x + c.width > area.x + area.width || c.y + c.height > area.y + area.height)
        return `${pin} is outside the diagram`;
      if (c.y + c.height > box.y - 16) return `${pin} is within 16 px of the card`;
      return "ok";
    };
    const framedClear = async (pins: string[]) => {
      await expect.poll(async () => (await ringed()).sort()).toEqual([...pins].sort());
      // The framing for these pins has run: it names the step's first pin, and only these pins.
      await expect
        .poll(async () => {
          const f = await framed();
          return f.length > 0 && f[0] === pins[0] && f.every((id) => pins.includes(id));
        })
        .toBe(true);
      for (const pin of await framed()) await expect.poll(() => clear(pin)).toBe("ok");
      const box = await card.boundingBox();
      expect(box!.height).toBeLessThanOrEqual(0.4 * 667);
    };

    await page.goto("/");
    await expect(page.locator("[data-part]").first()).toBeVisible();
    await card.getByRole("button", { name: "Start" }).tap();
    await expect(card).toContainText("Step 1 of 6");
    await addPartFromDrawer(page, "arduino-uno-r3");
    await expect(card).toContainText("Step 2 of 6");
    await addPartFromDrawer(page, "hc-sr04");
    await expect(card).toContainText("Step 3 of 6");
    const ids = await page.locator("[data-part]").evaluateAll((els) => els.map((e) => e.getAttribute("data-part") ?? ""));
    const [uno, sensor] = ids;

    // The first wiring step opens expanded, so the maker reads how wiring works once.
    await expect(card.getByRole("button", { name: "Hide step" })).toHaveAttribute("aria-expanded", "true");
    await framedClear([`${sensor}:vcc`, `${uno}:5v`]);
    await tapPin(page, `${sensor}:vcc`, "first", "VCC");
    await tapPin(page, `${uno}:5v`, "second");
    await expect(page.locator("[data-wire]")).toHaveCount(1);
    await expect(card).toContainText("Step 4 of 6");

    // Later wiring steps open folded.
    await expect(card.getByRole("button", { name: "Show step" })).toHaveAttribute("aria-expanded", "false");
    await framedClear([`${sensor}:trig`, `${uno}:d9`, `${sensor}:echo`, `${uno}:d10`]);
    await tapPin(page, `${sensor}:trig`, "first", "Trig");
    await tapPin(page, `${uno}:d9`, "second");
    await expect(page.locator("[data-wire]")).toHaveCount(2);
    await framedClear([`${sensor}:echo`, `${uno}:d10`]);
    await tapPin(page, `${sensor}:echo`, "first", "Echo");
    await tapPin(page, `${uno}:d10`, "second");
    await expect(page.locator("[data-wire]")).toHaveCount(3);
    await expect(card).toContainText("Step 5 of 6");

    const unoGround = (await ringed()).find((id) => id.startsWith(`${uno}:`));
    if (!unoGround) throw new Error("step 5 rings no Uno ground pin");
    await framedClear([`${sensor}:gnd`, unoGround]);
    await tapPin(page, `${sensor}:gnd`, "first", "GND");
    await tapPin(page, unoGround, "second");
    await expect(page.locator("[data-wire]")).toHaveCount(4);
    await expect(page.locator(".warn-badge")).toContainText("No problems");

    await card.getByRole("button", { name: "Next" }).tap();
    await card.getByRole("button", { name: "Finish" }).tap();
    await expect(card).toHaveCount(0);
  });
});

test("phone: Show flow from More animates wires", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await dismissOffer(page);
  await expect(page.locator("[data-flow]")).toHaveCount(0);
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Show flow" }).click();
  await expect(page.locator("[data-flow]").first()).toBeAttached();
});

test("phone: More > Tutorial opens the list, and Move a servo shows its first card", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await dismissOffer(page);
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Tutorial" }).click();
  const list = page.getByRole("dialog", { name: "Tutorials" });
  await expect(list.locator("li[data-id]")).toHaveCount(5); // the tutorials; under them are the two links to read
  await noSideScroll(page);
  await list.getByRole("button", { name: "Move a servo" }).tap();
  const card = page.locator('section[aria-label="Tutorial"]');
  await expect(card).toContainText("Step 1 of");
  await expect(card).toContainText("Add the board");
  await noSideScroll(page);
});

// The point at an element's centre belongs to it (or to something inside it): nothing covers it.
async function uncovered(page: Page, selector: string) {
  return page.locator(selector).first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    if (y < 0 || y > window.innerHeight || x < 0 || x > window.innerWidth) return false;
    const hit = document.elementFromPoint(x, y);
    const label = el.closest("label");
    return !!hit && (el.contains(hit) || hit === el || (!!label && label.contains(hit)));
  });
}

test("phone: Power a board from a battery, through the Powered by USB step by touch", async ({ page }) => {
  const card = page.locator('section[aria-label="Tutorial"]');
  const ringed = () =>
    page.locator("[data-tour-pin]").evaluateAll((els) => els.map((e) => e.getAttribute("data-tour-pin") ?? ""));
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await dismissOffer(page);
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Tutorial" }).click();
  await page.getByRole("dialog", { name: "Tutorials" }).getByRole("button", { name: "Power a board from a battery" }).tap();
  await expect(card).toContainText("Step 1 of 4");
  await addPartFromDrawer(page, "arduino-uno-r3");
  await addPartFromDrawer(page, "aa-pack-6");
  await expect(card).toContainText("Step 2 of 4");
  const ids = await page.locator("[data-part]").evaluateAll((els) => els.map((e) => e.getAttribute("data-part") ?? ""));
  const [uno, pack] = ids;

  await tapPin(page, `${pack}:plus`, "first", "+");
  await tapPin(page, `${uno}:vin`, "second");
  const unoGround = (await ringed()).find((id) => id.startsWith(`${uno}:`) && id !== `${uno}:vin`);
  if (!unoGround) throw new Error("step 2 rings no Uno ground pin");
  await tapPin(page, `${pack}:minus`, "first", "−");
  await tapPin(page, unoGround, "second");
  await expect(page.locator("[data-wire]")).toHaveCount(2);
  await expect(card).toContainText("Step 3 of 4");
  // Worded for a finger after taps.
  await expect(card).toContainText("Tap the");
  await expect(card).not.toContainText("Click");

  // Select the board by tapping its body (clear of the card), then reach the checkbox in its sheet.
  await expect.poll(() => uncovered(page, `[data-part="${uno}"]`)).toBe(true);
  await page.locator(`[data-part="${uno}"]`).tap();
  await expect(page.locator(".selection-card")).toBeVisible();
  const usb = page.getByRole("checkbox", { name: "Powered by USB" });
  await expect(usb).toBeVisible();
  // The docked card must not cover it (it moves to the screen's bottom while the sheet is open).
  await expect.poll(() => uncovered(page, '.selection-card input[type="checkbox"]')).toBe(true);
  await usb.tap();
  await expect(usb).not.toBeChecked();
  await expect(card).toContainText("Step 4 of 4");
  await noSideScroll(page);
});

test("phone: a held Powered by USB step keeps its checkbox and the warning badge clear on a short screen", async ({ page }) => {
  const card = page.locator('section[aria-label="Tutorial"]');
  await page.setViewportSize({ width: 390, height: 667 });
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await dismissOffer(page);
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Tutorial" }).click();
  await page.getByRole("dialog", { name: "Tutorials" }).getByRole("button", { name: "Power a board from a battery" }).tap();
  await addPartFromDrawer(page, "arduino-uno-r3");
  await addPartFromDrawer(page, "aa-pack-6");
  const ids = await page.locator("[data-part]").evaluateAll((els) => els.map((e) => e.getAttribute("data-part") ?? ""));
  const [uno, pack] = ids;
  const ringed = () =>
    page.locator("[data-tour-pin]").evaluateAll((els) => els.map((e) => e.getAttribute("data-tour-pin") ?? ""));
  await tapPin(page, `${pack}:plus`, "first", "+");
  await tapPin(page, `${uno}:vin`, "second");
  const unoGround = (await ringed()).find((id) => id.startsWith(`${uno}:`) && id !== `${uno}:vin`);
  if (!unoGround) throw new Error("step 2 rings no Uno ground pin");
  await tapPin(page, `${pack}:minus`, "first", "−");
  await tapPin(page, unoGround, "second");
  await expect(card).toContainText("Step 3 of 4");
  // A sensor left unwired keeps a warning up once USB is off, which holds the step.
  await addPartFromDrawer(page, "hc-sr04");
  await expect(card).toContainText("Step 3 of 4");
  await expect.poll(() => uncovered(page, `[data-part="${uno}"]`)).toBe(true);
  await page.locator(`[data-part="${uno}"]`).tap();
  await expect(page.locator(".selection-card")).toBeVisible();
  // The sheet scrolls on a short screen: bring the checkbox into view, as a maker would.
  await page.getByRole("checkbox", { name: "Powered by USB" }).scrollIntoViewIfNeeded();
  await expect.poll(() => uncovered(page, '.selection-card input[type="checkbox"]')).toBe(true);
  // Unchecking USB leaves a warning, so the step is held on it.
  await page.getByRole("checkbox", { name: "Powered by USB" }).tap();
  await expect(card).toContainText("Step 3 of 4");
  await expect(page.locator(".warn-badge")).toBeVisible();
  await expect.poll(() => uncovered(page, '.selection-card input[type="checkbox"]')).toBe(true);
  await expect.poll(() => uncovered(page, ".warn-badge")).toBe(true);
});

test("phone: Export > Pin setup code fits with no sideways scroll", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: "Pin setup code…" }).click();
  const dlg = page.getByRole("dialog", { name: "Pin setup code" });
  await expect(dlg.locator("pre")).toContainText("pinMode(");
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(wide).toBe(false);
  const box = await dlg.boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  // The spec's narrowest phone: 360 px wide, the code scrolling sideways inside.
  await page.setViewportSize({ width: 360, height: 740 });
  await expect.poll(() => page.evaluate(() => document.documentElement.clientWidth)).toBe(360);
  const narrow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(narrow).toBe(false);
  const small = await dlg.boundingBox();
  expect(small!.x).toBeGreaterThanOrEqual(0);
  expect(small!.x + small!.width).toBeLessThanOrEqual(360);
  const pre = await dlg.locator("pre").boundingBox();
  expect(pre!.x + pre!.width).toBeLessThanOrEqual(360);
});

test("phone: the assistant opens from More, fills the screen, and closes back to More", async ({ page }) => {
  await fakeClaude(page, "Looks fine.");
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await dismissOffer(page);
  await expect(page.getByRole("button", { name: "Assistant" })).toHaveCount(0);
  await page.getByRole("button", { name: "More" }).tap();
  await page.getByRole("menuitem", { name: "Assistant" }).tap();
  const panel = page.getByRole("region", { name: "Assistant" });
  await expect(panel).toBeVisible();
  const box = (await panel.boundingBox())!;
  expect(box.width).toBeCloseTo(390, 0);
  expect(box.height).toBeCloseTo(844, 0);
  await panel.getByLabel("Key", { exact: true }).fill("dummy-key-not-real");
  await panel.getByRole("button", { name: "Save" }).tap();
  await panel.getByRole("button", { name: "Explain my design" }).tap();
  await expect(panel).toContainText("Looks fine.");
  await noSideScroll(page);
  await panel.getByRole("button", { name: "Close assistant" }).tap();
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole("button", { name: "More" })).toBeFocused();
});

test("phone: Theme in More switches to Dark and is remembered", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await dismissOffer(page);
  await expect(page.locator("[data-theme-btn]")).toHaveCount(0);
  await page.getByRole("button", { name: "More" }).click();
  const group = page.getByRole("menu", { name: "More" }).getByRole("group", { name: "Theme" });
  await expect(group.getByRole("menuitemradio")).toHaveText(["Light", "Dark", "Match system"]);
  await expect(group.getByRole("menuitemradio", { name: "Match system" })).toHaveAttribute("aria-checked", "true");
  await group.getByRole("menuitemradio", { name: "Dark" }).click();
  await expect(page.getByRole("menu", { name: "More" })).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect.poll(() => page.locator(".diagram").evaluate((e) => getComputedStyle(e).backgroundColor)).toBe("rgb(10, 14, 34)");
  await page.reload();
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "More" }).click();
  await expect(page.getByRole("menuitemradio", { name: "Dark" })).toHaveAttribute("aria-checked", "true");
});

test("phone: the bottom panel's tabs include Console, and it collapses", async ({ page }) => {
  // The example car's Uno looks for its lab on 7341; a refused socket is a console error the fixture flags.
  await page.routeWebSocket(/127\.0\.0\.1:7341/, (ws) => void ws.close());
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await dismissOffer(page);
  const tabs = page.getByRole("tablist", { name: "Bottom panel" });
  await expect(tabs.getByRole("tab")).toHaveText(["Pin table", "Parts list", "Power", "Console", "3D"]);
  await tabs.getByRole("tab", { name: "Console" }).tap();
  const panel = page.getByRole("region", { name: "Console" });
  await expect(panel).toBeVisible();
  // The shell comes first; the board and parts section folds below it, closed to start with.
  const side = panel.locator("details.console-side");
  await expect(side).not.toHaveAttribute("open", "");
  await expect(panel.getByLabel("Console input")).toBeVisible();
  const [shell, fold] = await Promise.all([panel.locator(".console-main").boundingBox(), side.boundingBox()]);
  expect(shell!.y).toBeLessThan(fold!.y);
  // Selecting Console raised the panel to at least 60 % of the window.
  const box = await page.getByRole("region", { name: "Pin table, parts list and power" }).boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(page.viewportSize()!.height * 0.6 - 2);
  await noSideScroll(page);
  await page.getByRole("button", { name: "Collapse panel" }).tap();
  await expect(panel).toBeHidden();
  await tabs.getByRole("tab", { name: "Power" }).tap();
  await expect(page.getByRole("tabpanel", { name: "Power" })).toBeVisible();
});

test("phone: the start panel fits with no sideways scroll", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await dismissOffer(page);
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Designs" }).click();
  await page.getByRole("button", { name: "New design" }).click();
  const panel = page.getByRole("region", { name: "Start a design" });
  await expect(panel).toBeVisible();
  await expect(panel).toBeInViewport({ ratio: 1 });
  await noSideScroll(page);
});

// The form for the maker's own part at 390 px: nothing scrolls sideways, and
// a pin of every kind still fits.
test("phone: the form for your own part fits with no sideways scroll", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await dismissOffer(page);
  await page.getByRole("button", { name: "Parts", exact: true }).tap();
  await page.getByRole("button", { name: "Make your own part" }).tap();
  const form = page.getByRole("dialog", { name: "Make your own part" });
  await expect(form).toBeVisible();
  const kinds = ["power-out", "signal-in", "signal-out", "motor"];
  for (const kind of kinds) {
    await form.getByRole("button", { name: "Add pin" }).tap();
    await form.locator("[data-pin-row]").last().locator("[data-pin-kind]").selectOption(kind);
  }
  await form.locator("[data-pin-row]").last().scrollIntoViewIfNeeded();
  await noSideScroll(page);
  const fits = await form.evaluate((d) => d.scrollWidth <= d.clientWidth && d.getBoundingClientRect().right <= window.innerWidth);
  expect(fits, "the form is wider than the screen").toBe(true);
  await form.getByRole("button", { name: "Save part" }).tap();
  await expect(form.getByRole("alert")).toBeVisible();
  await expect(form.getByLabel("Name", { exact: true })).toBeFocused();
  await noSideScroll(page);
});

test("phone: a maker can pause, resume, finish and reopen the wiring checklist", async ({ page }) => {
  await page.goto("/");
  await dismissOffer(page);
  const pinTable = page.getByRole("tab", { name: "Pin table" });
  await pinTable.tap();
  await page.getByRole("button", { name: "Build", exact: true }).tap();
  const mark = page.getByRole("button", { name: "Mark wired", exact: true });
  const progress = page.locator(".build-bar [role=status]");
  const rings = page.locator('[data-layer="build-endpoints"] circle');
  await expect(rings).toHaveCount(2);
  await expect(mark).toBeInViewport({ ratio: 1 });
  await noSideScroll(page);
  for (let i = 0; i < 8; i++) await mark.tap();
  await expect(progress).toHaveText("8 of 16 wired");
  const nextEnds = await page.locator(".build-endpoints").innerText();

  await page.reload();
  await pinTable.tap();
  await page.getByRole("button", { name: "Resume build" }).tap();
  await expect(progress).toHaveText("8 of 16 wired");
  expect(await page.locator(".build-endpoints").innerText()).toBe(nextEnds);
  for (let i = 8; i < 16; i++) await mark.tap();
  await expect(page.getByText("All connections marked wired.")).toBeVisible();
  await expect(rings).toHaveCount(0);
  await page.getByRole("button", { name: "Review connections" }).tap();
  await page.getByRole("button", { name: "Mark unwired" }).tap();
  await expect(progress).toHaveText("15 of 16 wired");
  await expect(mark).toBeVisible();
  await page.getByRole("button", { name: "Close checklist" }).tap();
  await expect(rings).toHaveCount(0);
});
