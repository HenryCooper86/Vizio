// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PUBLIC_FILES, precacheList, precacheVersion, workerSource } from "./precache";

const template = readFileSync("src/offline/sw.template.js", "utf8");
const built = ["index.html", "assets/main-abc.js", "assets/styles-abc.css", "assets/plex-400.woff2", "assets/plex-400.woff", "assets/uno.webp", "assets/micropython-abc.wasm", "assets/link-abc.stl", "assets/robot-abc.mp4", "assets/robot-abc.jpg", "THIRD_PARTY_NOTICES.txt"];

describe("what the service worker fetches at install", () => {
  it("is the editor's code, styles, typefaces and part pictures, never the engines, meshes or recordings", () => {
    expect(precacheList(built)).toEqual([...["/assets/main-abc.js", "/assets/plex-400.woff2", "/assets/styles-abc.css", "/assets/uno.webp"], ...PUBLIC_FILES].sort());
  });

  it("is the same list for the same build, whatever order the files come in", () => {
    expect(precacheList([...built].reverse())).toEqual(precacheList(built));
  });

  it("names the cache by the list and the worker's code, so either changing makes a new cache", () => {
    const list = precacheList(built);
    expect(precacheVersion(template, list)).toMatch(/^[0-9a-f]{12}$/);
    expect(precacheVersion(template, [...list, "/assets/new.js"])).not.toBe(precacheVersion(template, list));
    expect(precacheVersion(`${template}\n// changed`, list)).not.toBe(precacheVersion(template, list));
  });
});

describe("the worker's source", () => {
  it("is the template with both placeholders filled, and parses as a script", () => {
    const source = workerSource(template, built);
    expect(source).not.toMatch(/__VERSION__|__PRECACHE__/);
    expect(source).toContain(JSON.stringify(precacheList(built)));
    expect(() => new Function(source)).not.toThrow();
  });

  it("refuses a template that lost a placeholder", () => {
    expect(() => workerSource(template.replace("__PRECACHE__", "[]"), built)).toThrow(/__PRECACHE__/);
  });

  it("touches only this site's own GET requests, and asks the network first for a page", () => {
    expect(template).toMatch(/request\.method !== "GET"/);
    expect(template).toMatch(/url\.origin !== self\.location\.origin\) return/);
    expect(template).toMatch(/async function page[\s\S]*?await fetch\(request\)[\s\S]*?catch/);
  });
});
