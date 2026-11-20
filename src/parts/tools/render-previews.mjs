// Run from the repo root with node src/parts/tools/render-previews.mjs [part-id ...].
// Vite serves the same typed shapes and renderer used by the bench.
import { writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { createServer } from "vite";

const server = await createServer({
  configFile: false,
  server: { host: "127.0.0.1", port: 0, hmr: false },
  optimizeDeps: { include: ["three", "three/examples/jsm/environments/RoomEnvironment.js", "three/examples/jsm/geometries/RoundedBoxGeometry.js", "three/examples/jsm/utils/BufferGeometryUtils.js"] },
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch();
  const page = await browser.newPage();
  await page.route("**/__previews", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Catalog renderer</title>" }));
  await page.goto(new URL("/__previews", server.resolvedUrls.local[0]).href);
  const ids = await page.evaluate(async () => {
    const { renderPart, partIds } = await import("/src/parts/tools/previewScene.ts");
    window.renderPart = renderPart;
    return partIds;
  });
  const requested = process.argv.slice(2);
  for (const id of requested.length ? requested : ids) {
    if (!ids.includes(id)) throw new Error("Missing shape for " + id);
    const url = await page.evaluate((part) => window.renderPart(part), id);
    const target = new URL("../../ui/partPreviews/" + id + ".webp", import.meta.url);
    await writeFile(target, Buffer.from(url.split(",")[1], "base64"));
  }
} finally {
  await browser?.close();
  await server.close();
}
