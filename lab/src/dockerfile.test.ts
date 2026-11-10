// @vitest-environment node
// The image installs ws and node-pty by exact version; they must be the ones
// the app's package.json pins, which the bundle was built and tested against.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("lab/Dockerfile", () => {
  it("installs node-pty and ws at package.json's versions", () => {
    const dev = (JSON.parse(read("../../package.json")) as { devDependencies: Record<string, string> }).devDependencies;
    const dockerfile = read("../Dockerfile");
    for (const name of ["node-pty", "ws"]) {
      expect(dev[name]).toMatch(/^\d+\.\d+\.\d+$/);
      expect(dockerfile).toContain(`${name}@${dev[name]}`);
    }
  });

  it("pins every Python package it installs from PyPI", () => {
    const dockerfile = read("../Dockerfile");
    const line = dockerfile.match(/^ARG PY_PACKAGES="([^"]+)"$/m)?.[1] ?? "";
    expect(line.split(" ").every((p) => /^[A-Za-z0-9-]+==[\w.]+$/.test(p))).toBe(true);
    expect(dockerfile).toMatch(/pytest==\d/);
  });
});
