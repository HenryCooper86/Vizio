import { afterEach, expect, it, vi } from "vitest";
import { projectSvg, pngBlob } from "./export";
import { createStarterProject } from "../model/projects";

vi.mock("../assets/VehicleArt", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../assets/VehicleArt")>()),
  VehicleArt: ({ style = "realistic" }: { style?: string }) => (
    <g data-art-style={style} data-art-kind="vehicle" />
  ),
}));
vi.mock("../assets/ComponentArt", () => ({
  ComponentArt: ({ style = "realistic" }: { style?: string }) => (
    <g data-art-style={style} data-art-kind="component" />
  ),
}));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each(["realistic", "cad", "stylized"] as const)(
  "propagates %s style to all artwork in standalone SVG exports",
  (visualStyle) => {
    const project = { ...createStarterProject(), visualStyle };
    const doc = new DOMParser().parseFromString(
      projectSvg(project),
      "image/svg+xml",
    );
    const artwork = [...doc.querySelectorAll("[data-art-style]")];
    expect(artwork).toHaveLength(
      1 + project.items.filter((item) => item.kind === "component").length,
    );
    expect(
      artwork.every(
        (art) => art.getAttribute("data-art-style") === visualStyle,
      ),
    ).toBe(true);
    expect(doc.querySelector("parsererror")).toBeNull();
  },
);

it("rasterizes the selected style when exporting a PNG", async () => {
  const sources: Blob[] = [];
  vi.stubGlobal("URL", {
    createObjectURL: (blob: Blob) => {
      sources.push(blob);
      return "blob:test";
    },
    revokeObjectURL: vi.fn(),
  });
  vi.stubGlobal(
    "Image",
    class {
      onload?: () => void;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillStyle: "",
    fillRect: vi.fn(),
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(
    (callback) => callback(new Blob(["png"], { type: "image/png" })),
  );
  const result = await pngBlob({
    ...createStarterProject(),
    visualStyle: "cad",
  });
  expect(result.type).toBe("image/png");
  const source = await new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(sources[0]);
  });
  expect(source).toContain('data-art-style="cad"');
  expect(source).not.toContain('data-art-style="realistic"');
});
