import { expect, it, vi } from "vitest";
import {
  encodeShareLink,
  decodeShareFragment,
  isShareFragment,
} from "./share";
import { bytesToBase64Url, base64UrlToBytes } from "./base64url";
import { createProject, makeComponent, makeVehicle } from "../model/projects";

const project = createProject("Shared concept");
project.vehicle = makeVehicle("tricycle", "top");
project.items = [
  makeComponent("camera", { x: 0, y: 0 }),
  makeComponent("camera", { x: 80, y: 0 }),
];

it("round-trips a whole concept through a share fragment", async () => {
  const link = await encodeShareLink(project, "https://vizio.example/");
  expect(link.startsWith("https://vizio.example/#c=")).toBe(true);
  expect(isShareFragment(link.slice(link.indexOf("#")))).toBe(true);
  const restored = await decodeShareFragment(link.slice(link.indexOf("#")));
  expect(restored.name).toBe("Shared concept");
  expect(restored.vehicle).toEqual(project.vehicle);
  expect(restored.items).toEqual(project.items);
});

it("falls back to plain encoding when compression is unavailable", async () => {
  const compression = globalThis.CompressionStream;
  const decompression = globalThis.DecompressionStream;
  (globalThis as Record<string, unknown>).CompressionStream = undefined;
  (globalThis as Record<string, unknown>).DecompressionStream = undefined;
  try {
    vi.resetModules();
    const share = await import("./share");
    const link = await share.encodeShareLink(project, "https://v/");
    expect(link).toContain("#c=p.");
    const restored = await share.decodeShareFragment(link.slice(link.indexOf("#")));
    expect(restored.items).toEqual(project.items);
  } finally {
    (globalThis as Record<string, unknown>).CompressionStream = compression;
    (globalThis as Record<string, unknown>).DecompressionStream = decompression;
  }
});

it("rejects damaged fragments and oversized concepts", async () => {
  await expect(decodeShareFragment("#c=z.bm90LWdsaWY")).rejects.toThrow(
    /damaged|compressed/,
  );
  await expect(decodeShareFragment("#x=1")).rejects.toThrow(/does not contain/);
  const huge = {
    ...project,
    items: Array.from({ length: 12000 }, (_, i) => {
      const item = makeComponent("camera", { x: i, y: 0 });
      item.label = Array.from(
        { length: 64 },
        () => Math.floor(Math.random() * 16).toString(16),
      ).join("");
      return item;
    }),
  };
  await expect(encodeShareLink(huge as never, "https://v/")).rejects.toThrow(
    /too large for a share link/,
  );
});

it("keeps base64url byte-safe", () => {
  const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255, 0]);
  const encoded = bytesToBase64Url(bytes);
  expect(encoded).not.toMatch(/[+/=]/);
  expect([...base64UrlToBytes(encoded)]).toEqual([...bytes]);
});
