import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WarningsHiddenContext } from "../challenges/hiding";
import { addPart, addWire } from "../design/commands";
import { newDesign } from "../design/schema";
import { LangProvider } from "../i18n/LangProvider";
import { strayEnglish } from "../i18n/testing";
import { obstacleCar } from "../examples/obstacleCar";
import { EXAMPLES } from "../examples";
import { encodeShare } from "../share/share";
import App from "../App";
import { ExportMenu } from "./ExportMenu";
import { PinSetupDialog } from "./PinSetupDialog";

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

  it("gives two boards of one type their own file names", async () => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:x");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    await openDialog(withParts("arduino-uno-r3", "arduino-uno-r3"));
    await userEvent.click(screen.getByRole("button", { name: "Download" }));
    const pick = screen.getByRole("combobox");
    await userEvent.selectOptions(pick, pick.querySelectorAll("option")[1]!.value);
    await userEvent.click(screen.getByRole("button", { name: "Download" }));
    expect(names).toEqual(["rover-arduino-uno-r3.ino", "rover-arduino-uno-r3-2.ino"]);
  });

  it("says so plainly when no code can be made for a board that is there", () => {
    const d = withParts("arduino-uno-r3", "pi-pico-2");
    render(
      <LangProvider initial="en">
        <PinSetupDialog open design={d} make={() => null} onDownload={() => {}} onClose={() => {}} />
      </LangProvider>,
    );
    const dlg = screen.getByRole("dialog");
    expect(dlg).toHaveTextContent("Vizio couldn't write code for this board.");
    expect(dlg).not.toHaveTextContent("Add a board first.");
    // The picker stays, so another board can be chosen.
    expect(screen.getByRole("combobox")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copy" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();
  });

  it("works on a shared, read-only design", async () => {
    localStorage.clear();
    const url = await encodeShare(obstacleCar(), "http://x/");
    render(<App getHash={() => url.slice(url.indexOf("#"))} clearHash={vi.fn()} />);
    expect(await screen.findByText("You're viewing a shared design.")).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("button", { name: "Export" })[0]);
    await userEvent.click(screen.getByRole("menuitem", { name: "Pin setup code…" }));
    const dlg = await screen.findByRole("dialog", { name: "Pin setup code" });
    expect(dlg.querySelector("pre")).toHaveTextContent("pinMode(HC_SR04_TRIG, OUTPUT);");
    expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download" })).toBeInTheDocument();
  });

  it("has no stray English in Chinese, beyond code and library names", async () => {
    const dlg = await openDialog(obstacleCar("zh"), "zh");
    // Constant names are identifiers, not words.
    const text = (dlg.textContent ?? "").replace(/\b[A-Z0-9]+(?:_[A-Z0-9]+)+\b/g, " ");
    const code = ["const", "int", "void", "setup", "loop", "pinMode", "INPUT", "OUTPUT"];
    const names = ["Arduino", "MicroPython", "Python", "gpiozero", "Hobot"];
    expect(strayEnglish(text, [...code, ...names])).toEqual([]);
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

describe("the starter program in the pin setup dialog", () => {
  const led = () => {
    const a = addPart(newDesign("Rover"), "arduino-uno-r3", { x: 0, y: 0 });
    const b = addPart(a.design, "led-5mm", { x: 0, y: 0 });
    return addWire(b.design, { part: b.partId!, pin: "anode" }, { part: a.partId!, pin: "d8" }).design;
  };

  it("offers pin setup first, then the starter program, by mouse and by keyboard", async () => {
    const dlg = await openDialog(led());
    const [setup, starter] = screen.getAllByRole("radio");
    expect(screen.getByRole("group", { name: "Code" })).toBeInTheDocument();
    expect(setup).toBeChecked();
    expect(setup).toHaveAccessibleName("Pin setup");
    expect(starter).toHaveAccessibleName("Starter program");
    const before = dlg.querySelector("pre")!.textContent;
    expect(before).not.toContain("turn++");
    await userEvent.click(starter);
    expect(dlg.querySelector("pre")).toHaveTextContent("turn++;");
    expect(dlg.querySelector("pre")).toHaveAccessibleName("Starter program");
    setup.focus();
    await userEvent.keyboard(" ");
    expect(setup).toBeChecked();
    expect(dlg.querySelector("pre")!.textContent).toBe(before);
  });

  it("copies and downloads the program that shows", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:x");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    await openDialog(led());
    await userEvent.click(screen.getByRole("radio", { name: "Starter program" }));
    await userEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(writeText.mock.calls[0][0]).toContain("void loop() {\n  turn++;");
    await userEvent.click(screen.getByRole("button", { name: "Download" }));
    expect(names).toEqual(["rover-arduino-uno-r3-starter.ino"]);
  });

  it("says so when nothing wired can go in one", async () => {
    const dlg = await openDialog();
    await userEvent.click(screen.getByRole("radio", { name: "Starter program" }));
    expect(dlg).toHaveTextContent("Nothing wired to this board can go in a starter program yet.");
    expect(screen.queryByRole("button", { name: "Copy" })).toBeNull();
  });

  it("is not offered while a challenge hides the warnings", async () => {
    render(
      <LangProvider initial="en">
        <WarningsHiddenContext.Provider value>
          <ExportMenu design={led()} currency="usd" onNotice={() => {}} />
        </WarningsHiddenContext.Provider>
      </LangProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Pin setup code…" }));
    const dlg = await screen.findByRole("dialog");
    expect(dlg.querySelector("pre")).toHaveTextContent("void setup()");
    expect(screen.queryByRole("radio")).toBeNull();
    expect(dlg).not.toHaveTextContent("Starter program");
  });

  it("is in Chinese, with no stray English beyond code and library names", async () => {
    const dlg = await openDialog(obstacleCar("zh"), "zh");
    await userEvent.click(screen.getByRole("radio", { name: "入门程序" }));
    const comments = dlg.querySelector("pre")!.textContent!.split("\n").flatMap((l) => /\/\/(.*)$/.exec(l)?.[1] ?? []);
    const said = [...dlg.querySelector("pre")!.textContent!.matchAll(/F\("((?:[^"\\]|\\.)*)"\)/g)].map((m) => m[1]);
    expect(comments.length).toBeGreaterThan(8);
    expect(strayEnglish([...comments, ...said].join("\n"), ["Arduino", "IDE", "Echo", "Trig", "HIGH", "LOW", "percent"])).toEqual([]);
    expect(dlg).toHaveTextContent("逐个试一试每个已接线的元件");
  });
});

describe("the way from a Pico's starter program to the board", () => {
  const pico = () => EXAMPLES.find((e) => e.id === "pico-weather-station")!.build("en");
  const openWith = async (design: ReturnType<typeof pico>, onRealBoard?: (id: string) => void) => {
    render(
      <LangProvider initial="en">
        <ExportMenu design={design} currency="usd" onNotice={() => {}} onRealBoard={onRealBoard} />
      </LangProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Pin setup code…" }));
    const dlg = await screen.findByRole("dialog");
    await userEvent.click(screen.getByRole("radio", { name: "Starter program" }));
    return dlg;
  };

  it("opens the real board monitor on the Pico, and closes the dialog", async () => {
    const onRealBoard = vi.fn();
    const d = pico();
    await openWith(d, onRealBoard);
    await userEvent.click(screen.getByRole("button", { name: "Put it on a Pico over USB…" }));
    expect(onRealBoard).toHaveBeenCalledWith(d.parts.find((p) => p.type === "pi-pico-2")!.id);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("is not offered for another board", async () => {
    await openWith(obstacleCar("en"), vi.fn());
    expect(screen.queryByRole("button", { name: "Put it on a Pico over USB…" })).toBeNull();
  });

  it("is not offered with the pin setup showing", async () => {
    await openWith(pico(), vi.fn());
    await userEvent.click(screen.getByRole("radio", { name: "Pin setup" }));
    expect(screen.queryByRole("button", { name: "Put it on a Pico over USB…" })).toBeNull();
  });

  it("is not offered where the browser has no Web Serial (App then passes no way)", async () => {
    await openWith(pico());
    expect(screen.queryByRole("button", { name: "Put it on a Pico over USB…" })).toBeNull();
  });
});
