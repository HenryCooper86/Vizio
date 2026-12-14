// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOG } from "../parts/catalog";
import { FEEDBACK_HREF, wrongPartHref } from "./links";

const form = (name: string) => `.github/ISSUE_TEMPLATE/${name}`;

describe("the links to GitHub", () => {
  it("open a form that exists, with fields the form has", () => {
    for (const href of [FEEDBACK_HREF, wrongPartHref("Arduino Uno R3", "https://vizio.bionicloud.net/wiring/")]) {
      const url = new URL(href);
      expect(url.origin + url.pathname).toBe("https://github.com/HenryCooper86/Vizio/issues/new");
      const template = url.searchParams.get("template")!;
      expect(existsSync(form(template)), template).toBe(true);
      const ids = [...readFileSync(form(template), "utf8").matchAll(/^\s+id: (\w+)$/gm)].map((m) => m[1]);
      for (const key of url.searchParams.keys()) if (key !== "template" && key !== "title") expect(ids, key).toContain(key);
    }
  });

  it("carry a part's name whole, whatever is in it", () => {
    for (const def of CATALOG) {
      const url = new URL(wrongPartHref(def.name));
      expect(url.searchParams.get("part")).toBe(def.name);
      expect([...url.searchParams.keys()].sort()).toEqual(["part", "template", "title"]);
    }
  });
});
