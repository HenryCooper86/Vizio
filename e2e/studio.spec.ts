// The studio round in a real browser (rulings R153–R155): the assistant
// proposes a change through its tools and Apply puts it in the design as one
// undo step; a part's card keeps a note and wires two pins from lists; a
// catalog part opens as an editable copy; the look's typefaces are served
// from this site.

import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";

/** A Claude that first calls apply_edits with `ops`, then answers in words. Returns the request bodies. */
async function editingClaude(page: Page, ops: unknown[], answer: string) {
  const bodies: string[] = [];
  await page.route("https://api.anthropic.com/**", async (route) => {
    const req = route.request();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, OPTIONS" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    bodies.push(req.postData() ?? "");
    const ev = (o: object) => `data: ${JSON.stringify(o)}\n\n`;
    const first = bodies.length === 1;
    await route.fulfill({
      status: 200,
      headers: { "content-type": "text/event-stream", ...cors },
      body: first
        ? ev({ type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "tu_1", name: "apply_edits", input: {} } }) +
          ev({ type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: JSON.stringify({ ops }) } }) +
          ev({ type: "message_delta", delta: { stop_reason: "tool_use" } }) +
          ev({ type: "message_stop" })
        : ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: answer } }) +
          ev({ type: "message_delta", delta: { stop_reason: "end_turn" } }) +
          ev({ type: "message_stop" }),
    });
  });
  return bodies;
}

test("the assistant drafts a servo: the preview shows it, nothing changes until Apply, and Undo takes it back", async ({ page }) => {
  const bodies = await editingClaude(
    page,
    [
      { op: "add_part", type: "sg90", ref: "s", name: "Pan servo" },
      { op: "connect", from: { part: "s", pin: "signal" }, to: { part: "Arduino Uno R3", pin: "D9" } },
    ],
    "I've added a pan servo on D9.",
  );
  await page.goto("/");
  const parts = page.locator(".body [data-part]");
  await expect(parts.first()).toBeVisible();
  const before = await parts.count();
  await page.getByRole("button", { name: "Assistant" }).click();
  const panel = page.getByRole("region", { name: "Assistant" });
  await panel.getByLabel("Key", { exact: true }).fill("dummy-key-not-real");
  await panel.getByRole("button", { name: "Save" }).click();
  await panel.getByRole("textbox", { name: "Message the assistant" }).fill("add a pan servo on D9");
  await panel.getByRole("button", { name: "Send" }).click();

  const preview = page.getByRole("dialog", { name: "Preview the assistant's changes" });
  await expect(preview).toBeVisible();
  await expect(preview.locator("[data-preview-changes]")).toContainText("Add Pan servo");
  await expect(preview.locator("[data-preview-changes]")).toContainText("Pan servo");
  await expect(preview.getByRole("img", { name: "Your design with the changes" })).toBeVisible();
  await expect(panel).toContainText("I've added a pan servo on D9.");
  await expect(panel.locator("[data-assistant-steps]")).toContainText("Made 2 changes to the draft");
  expect(bodies).toHaveLength(2);
  expect(JSON.parse(bodies[0]).tools.map((t: { name: string }) => t.name)).toContain("apply_edits");
  // The second request hands the tool's result back.
  expect(JSON.parse(bodies[1]).messages.at(-1).content[0]).toMatchObject({ type: "tool_result", tool_use_id: "tu_1" });
  for (const b of bodies) expect(b).not.toContain("dummy-key-not-real");
  await expect(parts).toHaveCount(before); // still a draft

  await preview.getByRole("button", { name: "Apply changes" }).click();
  await expect(preview).toHaveCount(0);
  await expect(parts).toHaveCount(before + 1);
  await expect(page.getByRole("button", { name: "Pan servo, select part" })).toBeVisible();
  await expect(panel).toContainText("Draft applied.");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(parts).toHaveCount(before);
});

test("with the preview off a draft goes straight in; Undo this takes it back", async ({ page }) => {
  await editingClaude(page, [{ op: "add_part", type: "sg90", name: "Tilt servo" }], "Added a tilt servo.");
  await page.goto("/");
  const parts = page.locator(".body [data-part]");
  await expect(parts.first()).toBeVisible();
  const before = await parts.count();
  await page.keyboard.press("a");
  const panel = page.getByRole("region", { name: "Assistant" });
  await panel.getByLabel("Key", { exact: true }).fill("dummy-key-not-real");
  await panel.getByRole("button", { name: "Save" }).click();
  await panel.getByRole("checkbox", { name: "Preview changes before applying" }).uncheck();
  await panel.getByRole("textbox", { name: "Message the assistant" }).fill("add a tilt servo");
  await panel.getByRole("textbox", { name: "Message the assistant" }).press("Enter");
  await expect(parts).toHaveCount(before + 1);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await panel.getByRole("button", { name: "Undo this" }).click();
  await expect(parts).toHaveCount(before);
  await expect(panel.getByRole("button", { name: "Undo this" })).toBeDisabled();
});

test("a part's card: a note that survives a reload, and a wire made from lists", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await page.getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("button", { name: "HC-SR04 ultrasonic sensor, select part" }).focus();
  await page.keyboard.press("Enter");
  const card = page.locator(".selection-card");
  await card.getByLabel("Note").fill("Front bumper");
  await card.getByLabel("Name").focus(); // leaving the field commits it
  await card.getByRole("radio", { name: "Pink" }).check({ force: true });
  await expect(page.locator(".save-state")).toContainText("Saved");

  await card.getByRole("button", { name: "Connect a pin" }).click();
  const form = card.locator("[data-connect-form]");
  await form.getByLabel("This part's pin").selectOption("trig");
  await form.getByLabel("To part").selectOption({ label: "Arduino Uno R3" });
  await form.getByLabel("To pin").selectOption("d4");
  const wires = await page.locator("[data-wire]").count();
  await form.getByRole("button", { name: "Add wire" }).click();
  await expect(page.locator("[data-wire]")).toHaveCount(wires + 1);

  await page.reload();
  await page.getByRole("button", { name: "HC-SR04 ultrasonic sensor, select part" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".selection-card").getByLabel("Note")).toHaveValue("Front bumper");
  await expect(page.locator(".selection-card").getByRole("radio", { name: "Pink" })).toBeChecked();
});

test("a catalog part opens as an editable copy with a live preview, and saves as your own part", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await page.getByRole("button", { name: "No thanks" }).click();
  await page.getByRole("button", { name: "HC-SR04 ultrasonic sensor, select part" }).focus();
  await page.keyboard.press("Enter");
  await page.locator(".selection-card").getByRole("button", { name: "Make an editable copy" }).click();
  const dialog = page.locator("dialog.custom-part-dialog");
  await expect(dialog.getByLabel("Name")).toHaveValue("HC-SR04 ultrasonic sensor (my copy)");
  await expect(dialog.locator("[data-part-preview] svg")).toBeVisible();
  await dialog.getByLabel("Name").fill("My sonar");
  await expect(dialog.locator("[data-part-preview] svg")).toContainText("My sonar");
  await dialog.getByRole("button", { name: "Save part" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole("complementary", { name: "Parts library" }).getByRole("button", { name: "My sonar", exact: true })).toBeVisible();
});

test("the look: both typefaces come from this site, and the menu bar follows the workspace theme", async ({ page }) => {
  const fonts: string[] = [];
  page.on("request", (r) => {
    if (r.resourceType() === "font") fonts.push(r.url());
  });
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(fonts.length).toBeGreaterThan(0);
  for (const url of fonts) expect(new URL(url).origin).toBe(new URL(page.url()).origin);
  const loaded = await page.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replace(/"/g, "")));
  expect(loaded).toContain("IBM Plex Sans");
  expect(loaded).toContain("Chakra Petch");
  const bar = () => page.locator(".topbar").evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(await bar()).toBe("rgb(255, 255, 255)");
  await page.emulateMedia({ colorScheme: "dark" });
  expect(await bar()).toBe("rgb(19, 26, 58)");
});
