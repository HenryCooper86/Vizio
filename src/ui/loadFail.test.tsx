import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { newDesign } from "../design/schema";
import { IMPORT_LOAD_FAIL, LOAD_FAIL } from "../export/loadFail";
import { ExportMenu } from "./ExportMenu";

// Chunks that can't be fetched (offline, a stale tab after a deploy).
vi.mock("../export/csv", () => {
  throw new Error("Failed to fetch dynamically imported module: https://x/assets/csv.js");
});
vi.mock("../export/summary", () => {
  throw new Error("Failed to fetch dynamically imported module: https://x/assets/summary.js");
});
vi.mock("../export/json", () => {
  throw new Error("Failed to fetch dynamically imported module: https://x/assets/json.js");
});
vi.mock("../export/png", () => {
  throw new Error("Failed to fetch dynamically imported module: https://x/assets/png.js");
});
vi.mock("../export/diagramSvg", () => {
  throw new Error("Failed to fetch dynamically imported module: https://x/assets/diagramSvg.js");
});

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("export code that can't load", () => {
  // T9: every guarded export, not only CSV, says the plain line and
  // downloads nothing.
  for (const item of ["Parts list (CSV)", "Pin table (CSV)", "Diagram (PNG)", "Diagram (SVG)", "Design backup (JSON)"])
    it(`shows the plain message for ${item}`, async () => {
      const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
      const onNotice = vi.fn();
      render(<ExportMenu design={newDesign("T")} currency="usd" onNotice={onNotice} />);
      await userEvent.click(screen.getByRole("button", { name: "Export" }));
      await userEvent.click(screen.getByRole("menuitem", { name: item }));
      await waitFor(() => expect(onNotice).toHaveBeenCalledWith({ kind: "error", text: LOAD_FAIL, code: "chunk-load-failed", params: {} }));
      expect(click).not.toHaveBeenCalled();
    });

  it("closes the blank summary window and shows the plain message", async () => {
    const w = { document: { open: vi.fn(), write: vi.fn(), close: vi.fn() }, close: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue(w as unknown as Window);
    const onNotice = vi.fn();
    render(<ExportMenu design={newDesign("T")} currency="usd" onNotice={onNotice} />);
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Printable summary" }));
    await waitFor(() => expect(onNotice).toHaveBeenCalledWith({ kind: "error", text: LOAD_FAIL, code: "chunk-load-failed", params: {} }));
    expect(w.close).toHaveBeenCalled();
    expect(w.document.write).not.toHaveBeenCalled();
  });

  it("says the importer couldn't load, not an export", async () => {
    expect(IMPORT_LOAD_FAIL).toBe("Couldn't load the importer. Check your connection and try again.");
  });

  it("shows the plain message in the import alert", async () => {
    render(<App getHash={() => ""} clearHash={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Designs" }));
    const input = screen.getByLabelText("Import JSON") as HTMLInputElement;
    await act(async () => {
      fireEvent.change(input, { target: { files: [new File(["{}"], "x.json")] } });
    });
    await waitFor(() => expect(within(screen.getByRole("dialog")).getByRole("alert")).toHaveTextContent(IMPORT_LOAD_FAIL));
  });
});
