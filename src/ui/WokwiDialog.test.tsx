// "Open a Wokwi project" in the Designs dialog (R184): file or pasted text,
// the new design it opens, the report, failures, a refused open, Chinese.

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Design } from "../design/types";
import { LangProvider } from "../i18n/LangProvider";
import { strayEnglish } from "../i18n/testing";
import { WOKWI } from "../i18n/wokwi";
import { storeFor } from "../storage/store";
import { DesignsDialog } from "./DesignsDialog";
import type { LoadResult } from "./useDesign";

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  localStorage.clear();
});

const fixture = (name: string) => readFileSync(`src/import/__fixtures__/${name}.json`, "utf8");
type OnOpen = (d: Design, discardPending?: boolean, dropEdits?: boolean) => LoadResult;

function mount(lang: "en" | "zh" = "en", onOpenDesign = vi.fn<OnOpen>(() => ({ ok: true }))) {
  const store = storeFor();
  const onClose = vi.fn();
  render(
    <LangProvider initial={lang}>
      <DesignsDialog store={store} open currentId="none" onOpenDesign={onOpenDesign} onRenameCurrent={() => {}} onDeletedCurrent={() => {}} onClose={onClose} onNotice={() => {}} />
    </LangProvider>,
  );
  return { store, onOpenDesign, onClose };
}

async function openWokwi(lang: "en" | "zh" = "en") {
  await userEvent.click(screen.getByRole("button", { name: WOKWI[lang].title }));
  return screen.findByRole("dialog", { name: WOKWI[lang].title });
}

describe("Open a Wokwi project", () => {
  it("opens pasted text as a new saved design and shows the report and the closing line", async () => {
    const { store, onOpenDesign } = mount();
    const dialog = await openWokwi();
    expect(dialog).toHaveTextContent("goes nowhere");
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: fixture("uno-led-resistor") } });
    await userEvent.click(within(dialog).getByRole("button", { name: WOKWI.en.open }));
    expect(onOpenDesign).toHaveBeenCalledTimes(1);
    const opened = onOpenDesign.mock.calls[0][0];
    expect(opened).toMatchObject({ name: "Wokwi project" });
    expect(opened.parts.map((x) => x.type)).toEqual(["arduino-uno-r3", "led-5mm"]);
    expect(store.listDesigns().map((d) => d.id)).toEqual([opened.id]);
    expect(dialog).toHaveTextContent("Opened as a new design: 2 parts and 2 wires.");
    expect(dialog).toHaveTextContent("led1 (wokwi-led) is now LED with resistor");
    expect(dialog).toHaveTextContent("r1 (220 Ω) is part of led1 now");
    expect(dialog).toHaveTextContent(WOKWI.en.closing);
    expect(within(dialog).queryByRole("textbox")).toBeNull();
  });

  it("reads a chosen file", async () => {
    const { onOpenDesign } = mount();
    const dialog = await openWokwi();
    const input = dialog.querySelector<HTMLInputElement>('input[type="file"]')!;
    await userEvent.upload(input, new File([fixture("uno-breadboard-pullup")], "diagram.json", { type: "application/json" }));
    await waitFor(() => expect(onOpenDesign).toHaveBeenCalled());
    expect(dialog).toHaveTextContent("wokwi-breadboard-half");
    expect(dialog).toHaveTextContent("Vizio has no breadboard");
    expect(dialog).toHaveTextContent("rpull:1 to uno:5V");
  });

  it("says why a file is refused, opens nothing and saves nothing", async () => {
    const { store, onOpenDesign } = mount();
    const dialog = await openWokwi();
    const box = within(dialog).getByRole("textbox");
    await userEvent.click(within(dialog).getByRole("button", { name: WOKWI.en.open }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent(WOKWI.en.empty);
    fireEvent.change(box, { target: { value: "{ nope" } });
    await userEvent.click(within(dialog).getByRole("button", { name: WOKWI.en.open }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("isn't a Wokwi project file");
    fireEvent.change(box, { target: { value: JSON.stringify({ parts: [{ type: "wokwi-logic-analyzer", id: "la" }] }) } });
    await userEvent.click(within(dialog).getByRole("button", { name: WOKWI.en.open }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("none of this project's parts");
    expect(dialog).toHaveTextContent("la (wokwi-logic-analyzer): Vizio has no part like it.");
    expect(onOpenDesign).not.toHaveBeenCalled();
    expect(store.listDesigns()).toEqual([]);
  });

  it("offers Open anyway when the editor refuses, and leaves nothing behind meanwhile", async () => {
    const onOpenDesign = vi.fn<OnOpen>().mockReturnValueOnce({ ok: false, reason: "unsaved" }).mockReturnValue({ ok: true });
    const { store } = mount("en", onOpenDesign);
    const dialog = await openWokwi();
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: fixture("pico2-sonar") } });
    await userEvent.click(within(dialog).getByRole("button", { name: WOKWI.en.open }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("couldn't be saved");
    expect(store.listDesigns()).toEqual([]);
    await userEvent.click(within(dialog).getByRole("button", { name: WOKWI.en.openAnyway }));
    expect(onOpenDesign).toHaveBeenLastCalledWith(expect.anything(), false, true);
    expect(store.listDesigns()).toHaveLength(1);
    expect(dialog).toHaveTextContent(WOKWI.en.closing);
  });

  it("speaks Chinese, with no English left but names", async () => {
    mount("zh");
    const dialog = await openWokwi("zh");
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: fixture("uno-breadboard-pullup") } });
    await userEvent.click(within(dialog).getByRole("button", { name: WOKWI.zh.open }));
    expect(dialog).toHaveTextContent(WOKWI.zh.closing);
    expect(dialog).toHaveTextContent("Vizio 没有面包板");
    const names = ["Wokwi", "Vizio", "diagram.json", "wokwi-arduino-uno", "wokwi-pushbutton", "wokwi-breadboard-half", "wokwi-resistor", "wokwi-logic-analyzer", "Arduino Uno R3", "Push button (6x6 mm)", "Arduino", "Uno", "LED", "uno", "btn1", "btn", "bb1", "rpull", "logic1", "D0", "pins", "i2c", "NEMA", "I²C", "Ω", "GND", "V", "mm"];
    expect(strayEnglish(dialog.textContent ?? "", names)).toEqual([]);
  });
});
