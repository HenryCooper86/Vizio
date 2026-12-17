import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LangProvider } from "../../i18n/LangProvider";
import { DocumentsPicker } from "./DocumentsPicker";
import { useDocuments } from "./useDocuments";
import type { DocumentsApi } from "./useDocuments";

const text = (name: string, content: string) => new File([content], name, { type: "text/plain" });
let api!: DocumentsApi;
function Harness() {
  api = useDocuments({ extractBinary: async () => ({ text: "from pdf", warnings: [{ code: "partial-pages" }] }) });
  return <DocumentsPicker docs={api} />;
}
const show = (lang: "en" | "zh" = "en") => render(<LangProvider initial={lang}><Harness /></LangProvider>);
const filesInput = () => screen.getByLabelText("Choose files to attach") as HTMLInputElement;

describe("DocumentsPicker", () => {
  it("lists added files, selects them for the context, and removes one", async () => {
    show();
    expect(screen.getByText(/Files stay in this tab and are sent to your provider only when you press Send\./)).toBeTruthy();
    fireEvent.change(filesInput(), { target: { files: [text("a.md", "alpha"), text("b.txt", "bravo"), text("c.bin", "x")] } });
    await screen.findByText("a.md");
    expect(screen.getByText("b.txt")).toBeTruthy();
    expect(screen.getByText(/c\.bin: This format is not supported/)).toBeTruthy();
    expect(screen.getAllByText("5 of 5 characters")).toHaveLength(2);
    expect(api.context().text).toContain("alpha");
    expect(api.context().text).toContain("bravo");
    // deselect a.md
    fireEvent.click(screen.getByLabelText("Send a.md with my messages"));
    expect(api.context().text).not.toContain("alpha");
    expect(screen.getByText("5 characters · not selected")).toBeTruthy();
    // remove b.txt
    const row = screen.getByText("b.txt").closest("li")!;
    fireEvent.click(within(row).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(screen.queryByText("b.txt")).toBeNull());
    expect(api.documents.map((d) => d.name)).toEqual(["a.md"]);
  });

  it("marks a partial reading and previews the text as plain text", async () => {
    show();
    fireEvent.change(filesInput(), { target: { files: [new File(["%PDF"], "sheet.pdf")] } });
    await screen.findByText("sheet.pdf");
    expect(screen.getByText("Only the first 100 pages were read.")).toBeTruthy();
    expect(screen.getByText(/· partial/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    const pre = document.querySelector("pre.assistant-docs-text")!;
    expect(pre.textContent).toBe("from pdf");
  });

  it("shows a duplicate as an issue and clears everything", async () => {
    show();
    fireEvent.change(filesInput(), { target: { files: [text("a.md", "same")] } });
    await screen.findByText("a.md");
    fireEvent.change(filesInput(), { target: { files: [text("a.md", "same")] } });
    await screen.findByText(/a\.md: Already attached; skipped\./);
    fireEvent.click(screen.getByRole("button", { name: "Clear files" }));
    await waitFor(() => expect(screen.queryByText("a.md")).toBeNull());
    expect(api.documents).toEqual([]);
    expect(api.context().text).toBe("");
  });

  it("is inert while a request runs", async () => {
    show();
    fireEvent.change(filesInput(), { target: { files: [text("a.md", "alpha")] } });
    await screen.findByText("a.md");
    act(() => api.setBusy(true));
    expect((screen.getByRole("button", { name: "Add files" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Remove" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText("Send a.md with my messages") as HTMLInputElement).disabled).toBe(true);
    await act(() => api.add([text("z.md", "zzz")]));
    expect(api.documents.map((d) => d.name)).toEqual(["a.md"]);
  });

  it("speaks Chinese", async () => {
    show("zh");
    expect(screen.getByRole("button", { name: "添加文件" })).toBeTruthy();
    expect(screen.getByText(/文件只留在此标签页中/)).toBeTruthy();
  });

  it("Escape in the preview dialog does not reach a parent's key handler", async () => {
    const seen = vi.fn();
    function Wrapped() {
      api = useDocuments({ extractBinary: async () => ({ text: "from pdf", warnings: [] }) });
      return (
        <div onKeyDown={seen}>
          <DocumentsPicker docs={api} />
        </div>
      );
    }
    render(<LangProvider initial="en"><Wrapped /></LangProvider>);
    fireEvent.change(filesInput(), { target: { files: [text("a.md", "alpha")] } });
    await screen.findByText("a.md");
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    const dlg = document.querySelector("dialog.assistant-docs-preview")!;
    fireEvent.keyDown(dlg, { key: "Escape" });
    expect(seen).not.toHaveBeenCalled();
  });
});
