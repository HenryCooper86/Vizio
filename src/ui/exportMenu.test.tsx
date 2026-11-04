import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { newDesign } from "../design/schema";
import { ExportMenu } from "./ExportMenu";

const gate = vi.hoisted(() => {
  const g = { calls: [] as string[], release: () => {}, wait: Promise.resolve() };
  g.wait = new Promise<void>((r) => (g.release = r));
  return g;
});

vi.mock("../export/summary", async () => {
  gate.calls.push("import started");
  await gate.wait;
  return { summaryHtml: () => "<p>summary</p>" };
});

afterEach(() => vi.restoreAllMocks());

describe("export menu", () => {
  it("opens the summary window in the click, before the summary code has loaded", async () => {
    const doc = { open: vi.fn(), write: vi.fn(), close: vi.fn() };
    const w = { document: doc, close: vi.fn() };
    const open = vi.spyOn(window, "open").mockImplementation(() => {
      gate.calls.push("window.open");
      return w as unknown as Window;
    });
    render(<ExportMenu design={newDesign("T")} onNotice={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Printable summary" }));
    expect(open).toHaveBeenCalledWith("", "_blank");
    expect(gate.calls[0]).toBe("window.open");
    expect(doc.write).not.toHaveBeenCalled(); // the import is still pending
    gate.release();
    await vi.waitFor(() => expect(doc.write).toHaveBeenCalledWith("<p>summary</p>"));
    expect(doc.close).toHaveBeenCalled();
  });

  it("downloads the summary and says so when the window is blocked", async () => {
    gate.release();
    vi.spyOn(window, "open").mockReturnValue(null);
    const created: Blob[] = [];
    vi.spyOn(URL, "createObjectURL").mockImplementation((b) => (created.push(b as Blob), "blob:x"));
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const names: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    const onNotice = vi.fn();
    render(<ExportMenu design={newDesign("T")} onNotice={onNotice} />);
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Printable summary" }));
    await vi.waitFor(() => expect(onNotice).toHaveBeenCalledWith({ kind: "info", text: expect.stringContaining("Summary downloaded") }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(names).toEqual(["t-summary.html"]);
    expect(created).toHaveLength(1);
  });

  it("keeps the export code out of the entry: ExportMenu imports it only dynamically", () => {
    const src = readFileSync("src/ui/ExportMenu.tsx", "utf8");
    expect(src).not.toMatch(/^import .*\.\.\/export\/(?!loadFail)/m);
  });
});
