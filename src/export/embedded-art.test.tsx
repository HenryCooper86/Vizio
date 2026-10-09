import { afterEach, expect, it, vi } from "vitest";
import { portableProjectSvg } from "./export";
import { createProject } from "../model/projects";

vi.mock("../assets/VehicleArt", async (original) => ({
  ...(await original<typeof import("../assets/VehicleArt")>()),
  VehicleArt: () => (
    <g>
      <image href="/assets/car-hash.png" />
      <image href="/assets/car-hash.png" />
      <image href="/assets/mask-hash.png" />
    </g>
  ),
}));
afterEach(() => vi.unstubAllGlobals());

it("embeds each distinct studio image once and leaves no external dependencies", async () => {
  const fetcher = vi.fn(async () => ({
    ok: true,
    blob: async () => new Blob(["pixels"], { type: "image/png" }),
  }));
  vi.stubGlobal("fetch", fetcher);
  const svg = await portableProjectSvg(createProject());
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  expect(doc.querySelector("parsererror")).toBeNull();
  expect(doc.querySelectorAll("image")).toHaveLength(3);
  expect(
    [...doc.querySelectorAll("image")].every((image) =>
      image.getAttribute("href")?.startsWith("data:image/png;base64,"),
    ),
  ).toBe(true);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(svg).not.toContain("/assets/");
});

it("fails clearly if artwork cannot be embedded instead of exporting missing images", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: false })),
  );
  await expect(portableProjectSvg(createProject())).rejects.toThrow(
    "model artwork could not be loaded",
  );
});
