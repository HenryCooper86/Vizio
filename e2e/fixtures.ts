import { test as base, expect, type Page } from "@playwright/test";

// Every test fails on an uncaught page error, any console.error, or a failed
// request to the app's own origin.
export const test = base.extend({
  page: async ({ page, baseURL }, use) => {
    const problems: string[] = [];
    const origin = new URL(baseURL ?? "http://127.0.0.1:4173").origin;
    const watch = (p: Page) => {
      p.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
      p.on("console", (m) => {
        if (m.type() === "error") problems.push(`console.error: ${m.text()}`);
      });
      p.on("requestfailed", (r) => {
        if (r.url().startsWith(origin)) problems.push(`request failed: ${r.url()}`);
      });
      p.on("response", (r) => {
        if (r.url().startsWith(origin) && r.status() >= 400) problems.push(`HTTP ${r.status()}: ${r.url()}`);
      });
    };
    watch(page);
    page.context().on("page", watch);
    await use(page);
    expect(problems, "page errors, console errors or failed requests").toEqual([]);
  },
});

export { expect };

// Real mouse drag from one pin's on-screen centre to another's. `from` and
// `to` are data-pin values, like "uno1:d9".
export async function dragPin(page: Page, from: string, to: string) {
  const centre = async (pin: string) => {
    const loc = page.locator(`[data-pin="${pin}"]`);
    await loc.scrollIntoViewIfNeeded();
    const box = await loc.boundingBox();
    if (!box) throw new Error(`pin ${pin} has no box`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const a = await centre(from);
  const b = await centre(to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 5 });
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
}

/** Answers every call to the Claude API with a canned stream; nothing real is ever sent. */
export async function fakeClaude(page: Page, answer: string) {
  const bodies: string[] = [];
  await page.route("https://api.anthropic.com/**", async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") {
      return route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "*",
          "access-control-allow-methods": "POST, OPTIONS",
        },
      });
    }
    bodies.push(req.postData() ?? "");
    const ev = (o: object) => `data: ${JSON.stringify(o)}\n\n`;
    await route.fulfill({
      status: 200,
      headers: { "content-type": "text/event-stream", "access-control-allow-origin": "*" },
      body:
        ev({ type: "content_block_delta", delta: { type: "text_delta", text: answer } }) +
        ev({ type: "message_delta", delta: { stop_reason: "end_turn" } }) +
        ev({ type: "message_stop" }),
    });
  });
  return bodies;
}
