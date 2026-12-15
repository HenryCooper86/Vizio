// The export code stays out of the entry: loading the app and its export menu
// loads none of it until an export is chosen. Each export module records when
// it is first loaded (vi.mock's factory runs on that first import), so this
// follows the real module graph, however an import is written.
import { describe, expect, it, vi } from "vitest";

const loaded = vi.hoisted(() => [] as string[]);
vi.mock("../export/csv", async (orig) => (loaded.push("csv"), orig()));
vi.mock("../export/json", async (orig) => (loaded.push("json"), orig()));
vi.mock("../export/png", async (orig) => (loaded.push("png"), orig()));
vi.mock("../export/summary", async (orig) => (loaded.push("summary"), orig()));
vi.mock("../export/diagramSvg", async (orig) => (loaded.push("diagramSvg"), orig()));
vi.mock("../export/kicad", async (orig) => (loaded.push("kicad"), orig()));
vi.mock("../picture/export", async (orig) => (loaded.push("picture"), orig()));
vi.mock("../picture/PictureView", async (orig) => (loaded.push("pictureView"), orig()));

describe("export code loads on demand", () => {
  it("the app and its export menu load no export code up front", async () => {
    await import("../App");
    await import("./ExportMenu");
    await import("./DesignsDialog");
    expect(loaded).toEqual([]);
  });

  it("the check sees a load when one happens", async () => {
    await import("../export/csv");
    expect(loaded).toEqual(["csv"]);
  });
});
