import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { newDesign } from "../design/schema";
import { ExportMenu } from "./ExportMenu";

const gate = vi.hoisted(() => {
  const g = { summary: vi.fn((..._a: unknown[]) => "<p>summary</p>"), calls: [] as string[], release: () => {}, wait: Promise.resolve() };
  g.wait = new Promise<void>((r) => (g.release = r));
  return g;
});

vi.mock("../export/png", async (orig) => ({
  ...(await orig<typeof import("../export/png")>()),
  diagramPng: () => Promise.reject(new Error("Couldn't make the PNG. Try the SVG export instead.")),
}));

vi.mock("../export/summary", async () => {
  gate.calls.push("import started");
  await gate.wait;
  return { summaryHtml: gate.summary };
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
    render(<ExportMenu design={newDesign("T")} currency="usd" onNotice={() => {}} />);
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
    render(<ExportMenu design={newDesign("T")} currency="usd" onNotice={onNotice} />);
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Printable summary" }));
    await vi.waitFor(() => expect(onNotice).toHaveBeenCalledWith({ kind: "info", text: expect.stringContaining("Summary downloaded") }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(names).toEqual(["t-summary.html"]);
    expect(created).toHaveLength(1);
  });

  it("a PNG that fails to render shows its own message and downloads nothing", async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const onNotice = vi.fn();
    render(<ExportMenu design={newDesign("T")} currency="usd" onNotice={onNotice} />);
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Diagram (PNG)" }));
    await vi.waitFor(() =>
      expect(onNotice).toHaveBeenCalledWith({ kind: "error", text: "Couldn't make the PNG. Try the SVG export instead." }),
    );
    expect(click).not.toHaveBeenCalled();
  });

  it("the parts CSV is made in the current currency", async () => {
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:x");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const csv = await import("../export/csv");
    const spy = vi.spyOn(csv, "partsListCsv");
    const d = newDesign("T");
    render(<ExportMenu design={d} currency="cny" onNotice={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Parts list (CSV)" }));
    await vi.waitFor(() => expect(spy).toHaveBeenCalledWith(d, "cny", "en", "jd"));
  });

  it("passes the chosen shop to the CSV", async () => {
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:x");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const csv = await import("../export/csv");
    const spy = vi.spyOn(csv, "partsListCsv");
    const d = newDesign("T");
    render(<ExportMenu design={d} currency="usd" shop="taobao" onNotice={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Parts list (CSV)" }));
    await vi.waitFor(() => expect(spy).toHaveBeenCalledWith(d, "usd", "en", "taobao"));
  });

  it("passes the chosen shop to the summary", async () => {
    gate.release();
    gate.summary.mockClear();
    const doc = { open: vi.fn(), write: vi.fn(), close: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue({ document: doc, close: vi.fn() } as unknown as Window);
    const d = newDesign("T");
    render(<ExportMenu design={d} currency="usd" shop="taobao" onNotice={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Printable summary" }));
    await vi.waitFor(() => expect(gate.summary).toHaveBeenCalledWith(d, "usd", "en", "taobao"));
  });

  // That the export code stays out of the entry is checked on the module
  // graph itself, in exportChunks.test.ts.
});
