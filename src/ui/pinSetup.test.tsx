import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { addPart } from "../design/commands";
import { newDesign } from "../design/schema";
import { LangProvider } from "../i18n/LangProvider";
import { ExportMenu } from "./ExportMenu";

afterEach(() => vi.restoreAllMocks());

const withParts = (...types: string[]) => {
  let d = newDesign("Rover");
  for (const t of types) d = addPart(d, t, { x: 0, y: 0 }).design;
  return d;
};

async function openDialog(design = withParts("arduino-uno-r3"), lang?: "en" | "zh") {
  render(
    <LangProvider initial={lang}>
      <ExportMenu design={design} currency="usd" onNotice={() => {}} />
    </LangProvider>,
  );
  await userEvent.click(screen.getByRole("button", { name: lang === "zh" ? "导出" : "Export" }));
  await userEvent.click(screen.getByRole("menuitem", { name: lang === "zh" ? "引脚设置代码…" : "Pin setup code…" }));
  return screen.findByRole("dialog");
}

describe("pin setup dialog", () => {
  it("opens from the Export menu with the code and its language", async () => {
    const dlg = await openDialog();
    expect(dlg).toHaveTextContent("Arduino (C++)");
    expect(dlg.querySelector("pre")).toHaveTextContent("void setup()");
  });

  it("is in Chinese too", async () => {
    const dlg = await openDialog(withParts("arduino-uno-r3"), "zh");
    expect(dlg).toHaveTextContent("Arduino (C++)");
    expect(screen.getByRole("button", { name: "复制" })).toBeInTheDocument();
  });

  it("shows a picker for two boards and switches the code", async () => {
    const dlg = await openDialog(withParts("arduino-uno-r3", "pi-pico-2"));
    const pick = screen.getByRole("combobox");
    const first = dlg.querySelector("pre")!.textContent;
    await userEvent.selectOptions(pick, pick.querySelectorAll("option")[1]!.value);
    expect(dlg.querySelector("pre")!.textContent).not.toBe(first);
    expect(dlg).toHaveTextContent("MicroPython");
  });

  it("says to add a board first, with no Copy", async () => {
    const dlg = await openDialog(newDesign("Empty"));
    expect(dlg).toHaveTextContent("Add a board first.");
    expect(screen.queryByRole("button", { name: "Copy" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();
  });

  it("copies the code and says Copied", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const dlg = await openDialog();
    await userEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(writeText).toHaveBeenCalledWith(dlg.querySelector("pre")!.textContent);
    expect(await screen.findByText("Copied")).toBeInTheDocument();
  });

  it("says so when copying fails", async () => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn().mockRejectedValue(new Error("no")) }, configurable: true });
    await openDialog();
    await userEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(await screen.findByText("Couldn't copy")).toBeInTheDocument();
  });

  it("downloads the file by its name", async () => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:x");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    await openDialog();
    await userEvent.click(screen.getByRole("button", { name: "Download" }));
    expect(names).toHaveLength(1);
    expect(names[0]).toMatch(/^rover.*\.ino$/);
  });

  it("returns focus to the Export button on Escape and on Close", async () => {
    await openDialog();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.getByRole("button", { name: "Export" })).toHaveFocus());
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Pin setup code…" }));
    await screen.findByRole("dialog");
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Export" })).toHaveFocus());
  });
});
