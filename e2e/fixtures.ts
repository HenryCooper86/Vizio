import { test as base, expect, type Page, type Request } from "@playwright/test";

// Every test fails on an uncaught page error, any console.error, or a failed
// request to the app's own origin. Leaving a page cancels what it was still
// loading (thumbnails, recordings, lazy chunks): a request cut off that way is
// forgiven, and only that way. One aborted on a page the test is still on, or
// failing for any other reason, is a problem.
export const test = base.extend({
  page: async ({ page, baseURL }, use) => {
    const problems: string[] = [];
    const origin = new URL(baseURL ?? "http://127.0.0.1:4173").origin;
    const documentOf = (url: string) => url.split("#")[0];
    // How many documents each page has left, and the count when each request began.
    const left = new Map<Page, number>();
    const begun = new WeakMap<Request, number>();
    const aborted = new Set<{ page: Page; url: string; at: number }>();
    const watch = (p: Page) => {
      let current = documentOf(p.url());
      left.set(p, 0);
      p.on("framenavigated", (frame) => {
        if (frame !== p.mainFrame()) return;
        const next = documentOf(frame.url());
        if (next === current) return;
        current = next;
        const now = (left.get(p) ?? 0) + 1;
        left.set(p, now);
        // The page these were aborted on is gone.
        for (const request of aborted) if (request.page === p && request.at < now) aborted.delete(request);
      });
      p.on("request", (r) => begun.set(r, left.get(p) ?? 0));
      p.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
      p.on("console", (m) => {
        if (m.type() === "error") problems.push(`console.error: ${m.text()}`);
      });
      p.on("requestfailed", (r) => {
        if (!r.url().startsWith(origin)) return;
        if (r.failure()?.errorText === "net::ERR_ABORTED") {
          // A video's own request is the browser's to cut off: it stops one when it has buffered
          // enough, or when the clip pauses as it scrolls away, and asks again for the rest.
          if (r.resourceType() === "media") return;
          const now = left.get(p) ?? 0;
          const at = begun.get(r) ?? now;
          // Asked for by a document the page has since left, or held until the page leaves this one.
          if (at === now) aborted.add({ page: p, url: r.url(), at });
          return;
        }
        problems.push(`request failed: ${r.url()}`);
      });
      p.on("response", (r) => {
        if (r.url().startsWith(origin) && r.status() >= 400) problems.push(`HTTP ${r.status()}: ${r.url()}`);
      });
    };
    watch(page);
    page.context().on("page", watch);
    // No Vizio Lab runs on the test machine, and a refused socket is a console error. Close the lab
    // ports as a companion that isn't there would; a test that mocks a companion registers its own
    // route afterwards, and the later route wins.
    await page.routeWebSocket(/^ws:\/\/127\.0\.0\.1:734\d\//, (ws) => void ws.close());
    // The console runs the starter program by itself (R192); the tests that type into it were
    // written for a quiet one. A test about the player sets the key itself, after this.
    await page.addInitScript(() => {
      try {
        if (localStorage.getItem("vizio-maker-v1:console-autoplay") === null) localStorage.setItem("vizio-maker-v1:console-autoplay", "0");
      } catch {
        /* no storage */
      }
    });
    await use(page);
    for (const request of aborted) problems.push(`request aborted on the current page: ${request.url}`);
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

/** Shares the example car from `page` (its Share button is named `share`) and opens the link in a new tab, read-only. */
export async function openShared(page: Page, share: string): Promise<Page> {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await page.getByRole("button", { name: share, exact: true }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("#d=");
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const shared = await page.context().newPage();
  await shared.goto(link);
  await expect(shared.locator(".topbar .save-readonly")).toBeVisible();
  return shared;
}

/**
 * At `width`, a shared link's top bar is one row with nothing cut off but the
 * read-only note, which keeps a few words and its full text in its title and
 * accessible name.
 */
export async function expectReadOnlyBarOneRow(page: Page, width: number, reason: string) {
  await page.setViewportSize({ width, height: 800 });
  const bar = page.locator(".topbar");
  const at = `${width} px`;
  await expect
    .poll(
      () =>
        bar.evaluate((e) => {
          const boxes = [...e.children]
            .filter((k) => getComputedStyle(k).display !== "none" && getComputedStyle(k).position !== "absolute")
            .map((k) => k.getBoundingClientRect());
          return Math.max(...boxes.map((b) => b.top)) < Math.min(...boxes.map((b) => b.bottom));
        }),
      { message: `${at}: one row` },
    )
    .toBe(true);
  expect(await bar.evaluate((e) => e.getBoundingClientRect().height), `${at}: bar height`).toBeLessThan(70);
  expect(await bar.evaluate((e) => e.scrollWidth <= e.clientWidth), `${at}: no overflow`).toBe(true);
  // Every button at full size and on screen.
  const cut = await bar.locator("button").evaluateAll((els, w) =>
    els
      .filter((b) => b.getBoundingClientRect().width > 0)
      .filter((b) => b.scrollWidth > b.clientWidth + 1 || b.getBoundingClientRect().right > w)
      .map((b) => b.getAttribute("aria-label") ?? b.textContent),
    width,
  );
  expect(cut, `${at}: buttons cut off`).toEqual([]);
  const note = bar.getByRole("status", { name: reason, exact: true });
  await expect(note).toBeVisible();
  await expect(note).toHaveAttribute("title", reason);
  expect(await note.textContent(), `${at}: the note's text stays whole`).toBe(reason);
  const box = (await note.boundingBox())!;
  // The CSS sets no floor (the note gives way before any button); in the fonts
  // tested it still keeps "Not saved" and more (about 52 px of text at 12 px).
  expect(box.width, `${at}: a few words of the note show`).toBeGreaterThanOrEqual(64);
  expect(box.x + box.width, `${at}: the note on screen`).toBeLessThanOrEqual(width);
}
