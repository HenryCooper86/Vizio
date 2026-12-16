// Records the overview's clips and stills from the running app. Not part of the
// site. It drives the editor in Chromium as a visitor would (opens an example,
// types console commands, presses buttons), so what a clip shows is what the
// app does; the only thing added is a pointer where one is needed, and CSS that
// lets one panel of the app fill the frame.
//
//   npm run dev                                         (in another terminal)
//   node src/welcome/tools/record-clips.mjs [name ...]  (default: all)
//
// Needs ffmpeg with libx264. Writes src/welcome/clips/.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const BASE = process.env.VIZIO_DEV ?? "http://127.0.0.1:5173/";
const OUT = fileURLToPath(new URL("../clips/", import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ffmpeg = (...args) => execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", ...args], { stdio: ["ignore", "inherit", "inherit"] });

const WORDS = {
  en: { examples: "Examples", designs: "Designs", newDesign: "New design", fit: "Fit to content" },
  zh: { examples: "示例", designs: "设计", newDesign: "新建设计" },
};

async function editor(browser, { theme = "dark", lang = "en", w = 1440, h = 900, dpr = 1, autoplay = false } = {}) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  await context.routeWebSocket(/^ws:\/\/127\.0\.0\.1:734\d\//, (ws) => void ws.close());
  const page = await context.newPage();
  page.on("pageerror", (e) => console.warn("page error:", e.message));
  await page.addInitScript(
    (set) => {
      for (const [k, v] of Object.entries(set)) localStorage.setItem(`vizio-maker-v1:${k}`, v);
    },
    { theme, lang, tutorial: JSON.stringify({ answer: "dismissed" }), "console-autoplay": autoplay ? "1" : "0" },
  );
  return page;
}

async function openExample(page, id, lang = "en") {
  await page.goto(BASE);
  await page.getByRole("button", { name: WORDS[lang].examples, exact: true }).first().click();
  await page.locator(`[data-example="${id}"] button`).first().click();
  await sleep(1200);
}

/** The panel `selector` names takes the window's top left corner, over everything else, at the size filmed.
 *  The window itself keeps its size, so the app keeps its wide layout. */
const fill = (page, selector, [w, h], x = 0) =>
  page.addStyleTag({
    content: `${selector}{position:fixed!important;inset:0 auto auto ${x}px!important;z-index:9999;width:${w}px!important;height:${h}px!important;max-width:none!important;max-height:none!important;margin:0!important;border:0!important;border-radius:0!important;background-color:var(--canvas)!important}`,
  });

/** Frames from the browser's own screencast while `act` runs. */
async function film(page, act) {
  const dir = mkdtempSync(join(tmpdir(), "vizio-clip-"));
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  let filming = true;
  cdp.on("Page.screencastFrame", (f) => {
    if (!filming) return;
    const file = join(dir, `${String(frames.length).padStart(6, "0")}.jpg`);
    writeFileSync(file, Buffer.from(f.data, "base64"));
    frames.push({ file, at: f.metadata.timestamp });
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 96, everyNthFrame: 1 });
  const marks = {};
  const mark = (name) => (marks[name] = Date.now() / 1000);
  await act(mark);
  const end = Date.now() / 1000;
  filming = false;
  await cdp.send("Page.stopScreencast");
  // Each frame stays until the next; the last until filming stopped.
  const list = frames.map((f, i) => `file '${f.file}'\nduration ${Math.max(0.001, (frames[i + 1]?.at ?? end) - f.at).toFixed(5)}`);
  const script = join(dir, "frames.txt");
  writeFileSync(script, `${list.join("\n")}\nfile '${frames.at(-1).file}'\n`);
  const from = (marks.from ?? frames[0].at) - frames[0].at;
  const to = (marks.to ?? end) - frames[0].at;
  return { dir, script, from: Math.max(0, from), length: to - Math.max(0, from), count: frames.length };
}

/** A silent MP4 with its index first, and a JPEG of its first frame. `blend`
 *  seconds of the end are faded into the start, so the loop has no jump. */
function encode(name, film, { blend = 0, fps = 30, crf = 27, crop, size, poster = 0 } = {}) {
  const { dir, script, from, length } = film;
  const raw = join(dir, "raw.mkv");
  const cut = crop ? `,crop=${crop.join(":")}` : "";
  // The frames are JPEGs (full range, BT.601); the clip is BT.709 and says so, so its colours are the page's own.
  const to709 = `scale=${size ? `${size[0]}:${size[1]}` : "iw:ih"}:flags=lanczos:in_range=full:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709`;
  const tags = ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"];
  ffmpeg("-f", "concat", "-safe", "0", "-i", script, "-vf", `fps=${fps}${cut},${to709},format=yuv420p`, "-ss", String(from), "-t", String(length), "-c:v", "libx264", "-crf", "8", "-preset", "veryfast", ...tags, raw);
  const out = join(OUT, `${name}.mp4`);
  const graph = blend
    ? `[0:v]split[a][b];[a]trim=${blend}:${length},setpts=PTS-STARTPTS,fps=${fps},settb=AVTB[body];[b]trim=0:${blend},setpts=PTS-STARTPTS,fps=${fps},settb=AVTB[head];[body][head]xfade=transition=fade:duration=${blend}:offset=${(length - 2 * blend).toFixed(3)},format=yuv420p[v]`
    : "[0:v]null[v]";
  ffmpeg("-i", raw, "-filter_complex", graph, "-map", "[v]", "-an", "-c:v", "libx264", "-preset", "veryslow", "-crf", String(crf), "-profile:v", "high", ...tags, "-movflags", "+faststart", out);
  ffmpeg("-ss", String(poster), "-i", out, "-frames:v", "1", "-q:v", "4", join(OUT, `${name}.jpg`));
  rmSync(dir, { recursive: true, force: true });
  console.log(`${name}.mp4 ${(statSync(out).size / 1000).toFixed(0)} kB, ${length.toFixed(1)} s from ${film.count} frames`);
}

// --- The robots: the 3D tab's own view, its servos sent positions from the console. ---

/** A servo's steps for `deg` degrees from its joint's middle (4096 steps a turn). */
const at = (deg) => Math.round(2048 + (deg * 4096) / 360);
const python = (id, deg, speed = 2400) => `vizio.bus_servo(${id}).move(${at(deg)}, ${speed}, 60)`;
const serial = (id, deg) => `servo ${id} ${at(deg)}`;

// Each is a loop of poses: [milliseconds until the next, { servo id: degrees }].
const ROBOTS = {
  // A trot in the air: the legs on one diagonal swing while the other two push.
  dog: {
    example: "pi5-robot-dog",
    say: python,
    poses: [
      [420, { 2: -24, 3: 34, 11: -24, 12: 34, 5: 16, 6: -10, 8: 16, 9: -10 }],
      [420, { 2: 16, 3: -10, 11: 16, 12: -10, 5: -24, 6: 34, 8: -24, 9: 34 }],
    ],
    loops: 5,
  },
  // The legs step and the body turns with them; the left arm swings, then waves.
  humanoid: {
    example: "pi5-humanoid",
    say: python,
    poses: [
      [750, { 1: -34, 4: 48, 7: -16, 10: -8, 13: 10, 14: 26, 17: 34, 19: -8 }],
      [750, { 1: 16, 4: 8, 7: 34, 10: -48, 13: -10, 14: -38, 17: 62, 19: 8 }],
    ],
    loops: 4,
  },
  g2: {
    example: "pi5-g2",
    say: python,
    poses: [
      [1000, { 5: 16, 6: 18, 9: 30, 10: 40, 11: -58, 18: 62, 13: -62, 20: -90 }],
      [1000, { 5: -16, 6: -18, 9: 70, 10: -10, 11: -66, 18: 50, 13: -96, 20: -48 }],
    ],
    loops: 4,
    canvas: [780, 1040],
    corner: [90, 150],
  },
  wheels: {
    example: "pi5-wheeled-dog",
    say: python,
    poses: [
      [600, { 5: -26, 6: 44, 8: 8, 9: -14, 11: -8, 12: 14, 14: 26, 15: -44, 7: 120, 10: 120, 13: 120, 16: 120 }],
      [600, { 5: 8, 6: -14, 8: -26, 9: 44, 11: 26, 12: -44, 14: -8, 15: 14, 7: -120, 10: -120, 13: -120, 16: -120 }],
    ],
    loops: 5,
  },
  // Reach, close, lift and turn away.
  arm: {
    example: "esp32-bus-arm",
    say: serial,
    poses: [
      [900, { 1: 18, 2: 20, 3: 10, 4: 12, 6: 30 }],
      [600, { 1: 18, 2: 34, 3: 2, 4: 16, 6: -30 }],
      [900, { 1: -28, 2: -8, 3: 18, 4: -14, 5: 40, 6: -30 }],
      [900, { 1: -28, 2: 10, 3: -8, 4: 20, 5: 0, 6: 30 }],
    ],
    loops: 2,
    canvas: [840, 1120],
    corner: [110, 120],
  },
};

async function robot(browser, name) {
  const r = ROBOTS[name];
  const page = await editor(browser, { h: 1160 });
  await openExample(page, r.example);
  // The view tints a link for a moment after its servo moves. All of them move here, so the tint would be
  // the robot's colour throughout: it is drawn black, which adds nothing, before the view reads its colours.
  await page.addStyleTag({ content: ":root{--accent:#000000!important}" });
  await page.getByRole("tab", { name: "3D" }).click();
  await page.locator('[data-sim3d="ready"]').waitFor({ timeout: 60_000 });
  await fill(page, ".sim3d-canvas", r.canvas ?? [600, 800]);
  await sleep(1200);
  const prompt = page.locator(".console-input input").first();
  const round = async () => {
    for (const [ms, joints] of r.poses) {
      const next = Date.now() + ms;
      for (const [id, deg] of Object.entries(joints)) {
        await prompt.evaluate((el, line) => {
          Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set.call(el, line);
          el.dispatchEvent(new Event("input", { bubbles: true }));
        }, r.say(id, deg));
        await prompt.press("Enter");
      }
      await sleep(Math.max(0, next - Date.now()));
    }
  };
  await round();
  const shot = await film(page, async (mark) => {
    await round();
    mark("from");
    for (let i = 0; i < r.loops; i++) await round();
    await round();
    mark("to");
  });
  const period = r.poses.reduce((n, [ms]) => n + ms, 0) / 1000;
  encode(`robot-${name}`, { ...shot, length: period * r.loops + 0.3 }, { blend: 0.3, crf: 26, crop: [600, 800, ...(r.corner ?? [0, 0])] });
  await page.context().close();
}

// --- The console and the 3D bench side by side: the starter program running the car by itself. ---

async function run(browser, lang) {
  const page = await editor(browser, { h: 1000, lang, autoplay: true });
  await openExample(page, "obstacle-car", lang);
  await page.getByRole("tab", { name: "3D" }).click();
  await page.locator('[data-bench="ready"]').waitFor({ timeout: 60_000 });
  await fill(page, ".bench .sim3d-canvas", [920, 800], 520);
  await fill(page, ".console-log", [520, 800]);
  await page.addStyleTag({ content: ".console-log{padding:28px!important;background:var(--panel)!important;font-size:15.5px!important;line-height:1.65!important;box-sizing:border-box;scrollbar-width:none}" });
  await sleep(1500);
  // The camera turns by a drag on the empty ground in the corner. A drag that starts on a part slides
  // that part over the desk instead, which is nothing the program does.
  const corner = [1425, 15];
  const orbit = async (dx, dy) => {
    await page.mouse.move(...corner);
    await page.mouse.down();
    for (let i = 1; i <= 20; i++) {
      await page.mouse.move(corner[0] + (dx * i) / 20, corner[1] + (dy * i) / 20);
      await sleep(12);
    }
    await page.mouse.up();
    await sleep(500);
  };
  // Low and close, a motor in front and the other behind: the red flags on their shafts are what moves.
  await orbit(-250, 0);
  await page.locator("[data-bench-zoom=in]").evaluate((b) => b.click());
  await orbit(-60, -60);
  // From the program's own loop: both motors run, stop while it reads the distance, and run again. The
  // camera stands still, so the motors and the live wires are all that moves.
  const reads = () => page.locator(".console-log").evaluate((el) => el.textContent.split("read distance").length - 1);
  const nextRead = async () => {
    for (const n = await reads(); (await reads()) <= n; ) await sleep(20);
    return Date.now();
  };
  const turn = -(await nextRead()) + (await nextRead());
  const seconds = (3 * turn) / 1000;
  const shot = await film(page, async (mark) => {
    await nextRead();
    mark("from");
    await sleep(seconds * 1000 + 600);
    mark("to");
  });
  const moved = await page.locator("[data-moved]").getAttribute("data-moved");
  if (moved !== "0") throw new Error(`run-${lang}: ${moved} part(s) slid over the desk while filming`);
  encode(`run-${lang}`, { ...shot, length: seconds + 0.6 }, { blend: 0.6, crf: 25, crop: [1440, 800, 0, 0], poster: 1.5 });
  await page.context().close();
}

// --- "Connect it for me", in the Picture view: an Uno and a bare motor, one press, a wired motor. ---

async function connect(browser, lang, theme) {
  const page = await editor(browser, { w: 1280, h: 868, lang, theme });
  await page.goto(BASE);
  await page.getByRole("button", { name: WORDS[lang].designs, exact: true }).click();
  await page.getByRole("button", { name: WORDS[lang].newDesign, exact: true }).click();
  await sleep(500);
  for (const part of ["arduino-uno-r3", "tt-gear-motor"]) {
    await page.locator(`[data-part-type="${part}"]`).click();
    await sleep(300);
  }
  await page.locator("[data-picture-btn]").click();
  await page.locator("[data-picture]").waitFor();
  await page.locator(".bottom-panel button[aria-expanded]").last().click();
  await page.locator("[data-library-collapse]").click();
  await sleep(1200);
  await page.addStyleTag({ content: "#clip-pointer{position:fixed;z-index:99999;left:0;top:0;width:30px;height:30px;pointer-events:none;filter:drop-shadow(0 2px 3px #0006)}#clip-pointer.is-down{scale:.84}" });
  await page.evaluate(() => {
    const el = document.createElement("div");
    el.id = "clip-pointer";
    el.innerHTML = '<svg viewBox="0 0 24 24" width="30" height="30"><path d="M4 2l15 11-7 1-3.600 7z" fill="#111" stroke="#fff" stroke-width="1.600" stroke-linejoin="round"/></svg>';
    document.body.append(el);
    addEventListener("mousemove", (e) => (el.style.transform = `translate(${e.clientX - 4}px,${e.clientY - 2}px)`), true);
    addEventListener("mousedown", () => el.classList.add("is-down"), true);
    addEventListener("mouseup", () => el.classList.remove("is-down"), true);
  });
  let here = [700, 720];
  await page.mouse.move(...here);
  const glide = async (locator, ms = 650) => {
    const b = await locator.boundingBox();
    const to = [b.x + Math.min(b.width * 0.6, 120), b.y + b.height * 0.6];
    const began = Date.now();
    for (let k = 0; k < 1; ) {
      k = Math.min(1, (Date.now() - began) / ms);
      const e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
      await page.mouse.move(here[0] + (to[0] - here[0]) * e, here[1] + (to[1] - here[1]) * e);
      await sleep(12);
    }
    here = to;
  };
  const press = async () => { await page.mouse.down(); await sleep(110); await page.mouse.up(); };
  const shot = await film(page, async (mark) => {
    mark("from");
    await sleep(700);
    await glide(page.locator("[data-part-select]").nth(1));
    await press();
    await sleep(700);
    await glide(page.locator("[data-connect-plan]"));
    await press();
    await sleep(900);
    const apply = page.locator(".card-connect-plan .primary");
    await apply.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "smooth" }));
    await sleep(700);
    await glide(apply, 500);
    await press();
    await sleep(900);
    await glide(page.locator(".card-close"), 600);
    await press();
    await sleep(3200);
    mark("to");
  });
  encode(`connect-${lang}-${theme}`, shot, { crf: 25, crop: [1280, 680, 0, 112] });
  await page.context().close();
}

// --- One design, drawn four ways: stills of the car in each view. ---

async function views(browser, theme) {
  const page = await editor(browser, { w: 1360, h: 1000, dpr: 1.5, theme });
  const size = [1120, 700];
  const snap = async (name) => {
    await page.mouse.move(1350, 990);
    await sleep(500);
    const png = join(tmpdir(), `vizio-${name}.png`);
    await page.screenshot({ path: png, clip: { x: 0, y: 0, width: size[0], height: size[1] } });
    ffmpeg("-i", png, "-q:v", "3", join(OUT, `view-${name}-${theme}.jpg`));
    rmSync(png);
    console.log(`view-${name}-${theme}.jpg ${(statSync(join(OUT, `view-${name}-${theme}.jpg`)).size / 1000).toFixed(0)} kB`);
  };
  await openExample(page, "obstacle-car");
  await page.addStyleTag({ content: ".warn-badge,.picture-tools{visibility:hidden!important}" });
  await fill(page, ".diagram-view", size);
  const fit = async () => { await page.getByRole("button", { name: WORDS.en.fit, exact: true }).first().evaluate((b) => b.click()); await sleep(700); };
  await fit();
  await snap("diagram");
  await page.locator("[data-picture-btn]").evaluate((b) => b.click());
  await sleep(1800);
  await fit();
  await snap("picture");
  await page.locator("[data-picture-bread-btn]").evaluate((b) => b.click());
  await sleep(1500);
  await fit();
  await snap("breadboard");
  await page.locator("[data-picture-btn]").evaluate((b) => b.click());
  await sleep(500);
  await page.getByRole("tab", { name: "3D" }).evaluate((b) => b.click());
  await page.locator('[data-bench="ready"]').waitFor({ timeout: 60_000 });
  await fill(page, ".bench .sim3d-canvas", size);
  await sleep(1500);
  await page.locator("[data-bench-zoom=in]").evaluate((b) => b.click());
  await sleep(1200);
  await snap("bench");
  await page.context().close();
}

const JOBS = Object.fromEntries(Object.keys(ROBOTS).map((name) => [`robot-${name}`, (b) => robot(b, name)]));
for (const lang of ["en", "zh"]) {
  JOBS[`run-${lang}`] = (b) => run(b, lang);
  for (const theme of ["light", "dark"]) JOBS[`connect-${lang}-${theme}`] = (b) => connect(b, lang, theme);
}
for (const theme of ["light", "dark"]) JOBS[`view-${theme}`] = (b) => views(b, theme);

mkdirSync(OUT, { recursive: true });
const wanted = process.argv.slice(2);
const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
try {
  for (const [name, job] of Object.entries(JOBS)) if (!wanted.length || wanted.some((w) => name.startsWith(w))) await job(browser);
} finally {
  await browser.close();
}
