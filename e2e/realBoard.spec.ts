// The real board over USB (R189, R223), with a made-up Pico behind the
// browser's serial port: the starter program goes onto it, and every message
// can be read, in the panel's own height and in the shortest one.
import type { Locator, Page } from "@playwright/test";
import { fakeBoard } from "../src/serial/fakeMicroPython";
import { expect, test } from "./fixtures";

/** Gives the page a serial port with `board` on it. The board lives here; only its bytes cross. */
async function plugIn(page: Page, board: ReturnType<typeof fakeBoard>) {
  const port = board.serialPort();
  await port.open({ baudRate: 115200 });
  const writer = port.writable!.getWriter();
  await page.exposeFunction("boardHears", (bytes: number[]) => writer.write(Uint8Array.from(bytes)));
  await page.addInitScript(() => {
    const w = window as unknown as { boardHears(b: number[]): Promise<void>; boardSays(b: number[]): void };
    const made = {
      readable: null as ReadableStream<Uint8Array> | null,
      writable: null as WritableStream<Uint8Array> | null,
      async open() {
        made.readable = new ReadableStream({ start: (c) => void (w.boardSays = (b) => c.enqueue(Uint8Array.from(b))) });
        made.writable = new WritableStream({ write: (chunk) => w.boardHears([...chunk]) });
      },
      async close() {},
    };
    Object.defineProperty(navigator, "serial", { configurable: true, value: { requestPort: async () => made } });
  });
  const reader = port.readable!.getReader();
  void (async () => {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      await page.evaluate((b) => (window as unknown as { boardSays(b: number[]): void }).boardSays(b), [...value]);
    }
  })().catch(() => {}); // the page closed
}

/** Nothing of `el` is cut off: it is as tall as its text, and all of it is inside the monitor's own box. */
async function expectReadable(el: Locator) {
  await expect(el).toBeInViewport({ ratio: 1 });
  expect(await el.evaluate((e) => e.scrollHeight <= e.clientHeight + 1)).toBe(true);
}

for (const own of [null, "160"]) {
  test(`the starter program goes onto a Pico and every message can be read, ${own ? "in a short panel" : "with no height chosen"}`, async ({ page }) => {
    const board = fakeBoard({ files: { "main.py": "print('mine')" } });
    await plugIn(page, board);
    await page.addInitScript((h) => {
      localStorage.setItem("vizio-maker-v1:tutorial", JSON.stringify({ answer: "dismissed" }));
      if (h) localStorage.setItem("vizio-maker-v1:panel-height", h);
    }, own);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.getByRole("button", { name: "Designs", exact: true }).click();
    await page.getByRole("button", { name: "New design" }).click();
    await page.locator('[data-part-type="pi-pico-2"]').click();
    await page.locator('[data-part-type="push-button-6mm"]').click();
    await page.locator("[data-part]").filter({ hasText: "Push button" }).click({ position: { x: 70, y: 12 } });
    await page.locator("[data-connect-plan]").click();
    await page.locator("[data-connect-apply]").click();
    await page.getByRole("tab", { name: "Console" }).click();
    await page.getByRole("button", { name: "Real board", exact: true }).click();
    await page.getByRole("button", { name: "Choose a board…" }).click();
    const connected = page.locator("[data-serial-status]");
    await expect(connected).toHaveText("Connected at 115200 baud.");
    await expectReadable(connected);
    await page.getByRole("button", { name: "Put the starter program on the Pico" }).click();
    const said = page.locator("[data-upload-status]");
    await expect(said).toContainText("Your old main.py is kept as main-before-vizio.py.");
    await expectReadable(said);
    expect(board.file("main.py")).toContain("Starter program, made by Vizio");
    expect(board.file("main-before-vizio.py")).toBe("print('mine')");
    // The column beside it scrolls too: its switches keep their height.
    expect((await page.getByRole("button", { name: "Real MicroPython" }).boundingBox())!.height).toBeGreaterThan(20);
    if (!own) {
      // Room for all of it at once: the first row, the log and the line to send.
      await expectReadable(connected);
      await expect(page.getByRole("log", { name: "What the board says" })).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole("textbox", { name: "A line to send to the board" })).toBeInViewport({ ratio: 1 });
    }
    await page.screenshot({ path: test.info().outputPath("real-board.png") });
  });
}
