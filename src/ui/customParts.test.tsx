// The maker's own parts in the app (rulings R151): the form makes one that
// shows under "Your parts" and is placed and wired like any part; it checks
// every field and says what to fix; editing updates the open design; deleting
// asks first; a read-only design offers no form; the Chinese has no English.

import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { addPart, addWire } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { CUSTOM_PARTS } from "../i18n/customParts";
import { LangProvider } from "../i18n/LangProvider";
import { PART_TEXT_NAMES, strayEnglish } from "../i18n/testing";
import { resetCustomParts } from "../parts/customRegistry";
import { SENSOR_ID, sensor, useLibrary } from "../parts/customTesting";
import { encodeShare } from "../share/share";
import { saveCustomPart } from "../storage/customParts";
import { storeFor, type SaveResult } from "../storage/store";

class MemoryStorage implements Storage {
  data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  clear() {
    this.data.clear();
  }
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  key(i: number) {
    return [...this.data.keys()][i] ?? null;
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
  setItem(k: string, v: string) {
    this.data.set(k, String(v));
  }
}

let mem: MemoryStorage;
beforeEach(() => {
  mem = new MemoryStorage();
  resetCustomParts();
});
afterEach(() => resetCustomParts());

/** A store on its own memory: designs saved through a spy, the maker's parts kept for real. */
const memStore = () => ({ ...storeFor(mem), saveDesign: vi.fn((_d: Design): SaveResult => ({ ok: true })) });
const lastSaved = (s: ReturnType<typeof memStore>): Design => s.saveDesign.mock.calls.at(-1)![0];

function app(design: Design = newDesign("Bench"), lang: "en" | "zh" = "en") {
  const store = memStore();
  const r = render(
    <LangProvider initial={lang}>
      <App initial={design} store={store} getHash={() => ""} clearHash={vi.fn()} />
    </LangProvider>,
  );
  return { ...r, store };
}

/** Every text node of `el`, a space apart. */
const words = (el: Element): string => {
  const out: string[] = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) out.push(walk.currentNode.textContent ?? "");
  return out.join(" ");
};

const library = () => screen.getByRole("complementary", { name: "Parts library" });
const dialog = () => document.querySelector<HTMLDialogElement>("dialog.custom-part-dialog")!;
const pinRow = (n: number) => within(dialog().querySelectorAll<HTMLElement>("[data-pin-row]")[n]);

/** Opens the form from the library and fills in a part with two pins: VCC (3.0–3.6 V) and GND. */
async function makeProbe(user: ReturnType<typeof userEvent.setup>) {
  await user.click(within(library()).getByRole("button", { name: "Make your own part" }));
  const d = within(dialog());
  await user.type(d.getByLabelText("Name"), "Soil probe");
  await user.type(pinRow(0).getByLabelText("Lowest voltage (V)"), "3");
  await user.type(pinRow(0).getByLabelText("Highest voltage (V)"), "3.6");
  await user.type(pinRow(0).getByLabelText("Most current it draws (mA)"), "2");
  await user.click(d.getByRole("button", { name: "Save part" }));
}

describe("making a part", () => {
  it("saves it on this device, lists it under Your parts, and places and wires it like any part", async () => {
    const user = userEvent.setup();
    const design = addPart(newDesign("Bench"), "arduino-uno-r3", { x: 0, y: 0 }).design;
    const { store, container } = app(design);
    await makeProbe(user);
    expect(dialog()).not.toHaveAttribute("open");
    const [spec] = store.listCustomParts();
    expect(spec).toMatchObject({
      name: "Soil probe",
      category: "Sensors",
      pins: [
        { id: "p1", label: "VCC", kind: "power-in", required: true, minV: 3, maxV: 3.6, peakMa: 2 },
        { id: "p2", label: "GND", kind: "ground", required: true },
      ],
    });
    // Nothing the maker left blank was filled in.
    expect(spec.pins[0]).not.toHaveProperty("typicalMa");

    const own = within(library()).getByRole("heading", { name: "Your parts" }).closest("section")!;
    await user.click(within(own).getByRole("button", { name: "Soil probe" }));
    expect(container.querySelectorAll(`[data-part]`)).toHaveLength(2);
    await waitFor(() => expect(lastSaved(store).customParts).toEqual([spec]));

    act(() => screen.getByRole("button", { name: "Soil probe, pin VCC" }).focus());
    await user.keyboard("{Enter}");
    act(() => screen.getByRole("button", { name: "Arduino Uno R3, pin 3.3V" }).focus());
    await user.keyboard("{Enter}");
    await user.click(screen.getByRole("tab", { name: "Pin table" }));
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Soil probe · VCC");
  });

  it("checks every field: says how many to fix, marks each, and moves focus to the first", async () => {
    const user = userEvent.setup();
    app();
    await user.click(within(library()).getByRole("button", { name: "Make your own part" }));
    const d = within(dialog());
    await user.type(pinRow(0).getByLabelText("Lowest voltage (V)"), "5");
    await user.type(pinRow(0).getByLabelText("Highest voltage (V)"), "3.3");
    await user.clear(pinRow(1).getByLabelText("Label"));
    await user.type(pinRow(1).getByLabelText("Label"), "VCC");
    await user.click(d.getByRole("button", { name: "Add pin" }));
    // The new pin's label has focus, ready to type.
    expect(pinRow(2).getByLabelText("Label")).toHaveFocus();
    await user.click(d.getByRole("button", { name: "Save part" }));

    expect(d.getByRole("alert")).toHaveTextContent("Fix the 4 fields marked below.");
    const name = d.getByLabelText("Name");
    expect(name).toHaveFocus();
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name).toHaveAccessibleDescription("Enter a name.");
    expect(pinRow(0).getByLabelText("Highest voltage (V)")).toHaveAccessibleDescription("The highest voltage can't be below the lowest.");
    expect(pinRow(1).getByLabelText("Label")).toHaveAccessibleDescription("Another pin has this label.");
    expect(pinRow(2).getByLabelText("Label")).toHaveAccessibleDescription("Enter a label.");
    expect(dialog()).toHaveAttribute("open");

    // Fixing a field takes its message away as the maker types.
    await user.type(name, "Probe");
    expect(name).not.toHaveAttribute("aria-invalid");
    expect(d.getByRole("alert")).toHaveTextContent("Fix the 3 fields marked below.");
  });

  it("asks only for what each kind of pin needs, and keeps a number field to numbers", async () => {
    const user = userEvent.setup();
    app();
    await user.click(within(library()).getByRole("button", { name: "Make your own part" }));
    const row = pinRow(1);
    expect(row.queryByLabelText("Lowest voltage (V)")).toBeNull();
    await user.selectOptions(row.getByLabelText("Kind"), "signal-in");
    expect(row.getByLabelText("Logic level")).toBeInTheDocument();
    expect(within(row.getByLabelText("Logic level")).getByRole("option", { name: "Same as VCC" })).toBeInTheDocument();
    await user.selectOptions(row.getByLabelText("Logic level"), "fixed");
    const level = row.getByLabelText("Logic level (V)");
    expect(level).toHaveAttribute("type", "number");
    expect(level).toHaveAttribute("min", "0");
    expect(row.getByLabelText("Board pin it needs")).toBeInTheDocument();
    expect(row.getByLabelText("Takes 5 V signals")).not.toBeChecked();
  });

  it("moves and removes pins with buttons, keeping each pin's own id", async () => {
    const user = userEvent.setup();
    const { store } = app();
    await user.click(within(library()).getByRole("button", { name: "Make your own part" }));
    const d = within(dialog());
    await user.type(d.getByLabelText("Name"), "Order");
    await user.click(d.getByRole("button", { name: "Move pin 2 up" }));
    expect(pinRow(0).getByLabelText("Label")).toHaveValue("GND");
    await user.click(d.getByRole("button", { name: "Add pin" }));
    await user.type(pinRow(2).getByLabelText("Label"), "OUT");
    await user.click(d.getByRole("button", { name: "Remove pin 2" }));
    await user.click(d.getByRole("button", { name: "Save part" }));
    expect(store.listCustomParts()[0].pins.map((p) => [p.id, p.label])).toEqual([
      ["p2", "GND"],
      ["p3", "OUT"],
    ]);
  });

  it("closes from its title row without saving", async () => {
    const user = userEvent.setup();
    const { store } = app();
    await user.click(within(library()).getByRole("button", { name: "Make your own part" }));
    await user.type(within(dialog()).getByLabelText("Name"), "Never saved");
    await user.click(within(dialog()).getByRole("button", { name: "Close" }));
    expect(dialog()).not.toHaveAttribute("open");
    expect(store.listCustomParts()).toEqual([]);
    // Focus goes back to the button that opened it.
    expect(within(library()).getByRole("button", { name: "Make your own part" })).toHaveFocus();
  });
});

describe("editing and deleting", () => {
  /** A design with the probe wired to an Uno, the probe in this device's library too. */
  function wired() {
    saveCustomPart(sensor(), mem);
    useLibrary(sensor());
    let d = addPart(newDesign("Garden"), "arduino-uno-r3", { x: 0, y: 0 }).design;
    const uno = d.parts[0].id;
    const r = addPart(d, SENSOR_ID, { x: 300, y: 0 });
    d = r.design;
    d = addWire(d, { part: r.partId!, pin: "p1" }, { part: uno, pin: "3v3" }).design;
    d = addWire(d, { part: r.partId!, pin: "p3" }, { part: uno, pin: "a0" }).design;
    resetCustomParts(); // the app loads the library itself
    return { d, probe: r.partId! };
  }

  it("the card says the figures were entered by hand, and its Edit updates the open design in one undo step", async () => {
    const user = userEvent.setup();
    const { d, probe } = wired();
    const { store, container } = app(d);
    await user.click(container.querySelector<SVGElement>(`[data-part="${probe}"] [data-body]`)!);
    const card = screen.getByRole("region", { name: "Soil probe" });
    expect(card).toHaveTextContent(CUSTOM_PARTS.en.card.note);
    // No parts reference entry for a part of the maker's own.
    expect(within(card).queryByRole("link")).toBeNull();
    await user.click(within(card).getByRole("button", { name: "Edit part" }));
    expect(within(dialog()).getByRole("heading", { name: "Edit your part" })).toBeInTheDocument();
    const out = pinRow(2).getByLabelText("Label");
    await user.clear(out);
    await user.type(out, "AOUT");
    await user.click(within(dialog()).getByRole("button", { name: "Save part" }));
    expect(store.listCustomParts()[0].pins[2].label).toBe("AOUT");
    expect(screen.getByRole("button", { name: "Soil probe, pin AOUT" })).toBeInTheDocument();
    await waitFor(() => expect(lastSaved(store).customParts![0].pins[2].label).toBe("AOUT"));
    // The wire stays: the pin kept its id.
    expect(lastSaved(store).wires).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByRole("button", { name: "Soil probe, pin OUT" })).toBeInTheDocument();
  });

  it("delete asks first, says the designs keep their copy, and leaves the placed part as it was", async () => {
    const user = userEvent.setup();
    const { d } = wired();
    const { store, container } = app(d);
    await user.click(within(library()).getByRole("button", { name: "Edit Soil probe" }));
    await user.click(within(dialog()).getByRole("button", { name: "Delete part" }));
    const confirm = within(dialog()).getByRole("group", { name: /Delete Soil probe from your parts\?/ });
    expect(confirm).toHaveTextContent("Designs that use it keep their own copy");
    expect(within(confirm).getByRole("button", { name: "Keep it" })).toHaveFocus();
    await user.click(within(confirm).getByRole("button", { name: "Delete" }));
    expect(store.listCustomParts()).toEqual([]);
    expect(container.querySelectorAll("[data-part]")).toHaveLength(2);
    // The design still carries its copy, so the library lists it as this design's only.
    expect(within(library()).getByRole("button", { name: /Soil probe.*In this design only/ })).toBeInTheDocument();
  });
});

describe("a read-only design", () => {
  it("renders and checks an own part, and offers no form", async () => {
    useLibrary(sensor());
    const d = addPart(newDesign("Shared"), SENSOR_ID, { x: 0, y: 0 }).design;
    const link = await encodeShare(d, "http://x/");
    resetCustomParts();
    const { container } = render(
      <App getHash={() => link.slice(link.indexOf("#"))} clearHash={vi.fn()} store={memStore()} />,
    );
    await screen.findByRole("button", { name: "Make my own copy" });
    expect(container.querySelector("[data-part]")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Make your own part" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Edit / })).toBeNull();
    expect(screen.getByRole("button", { name: /1 to finish|to finish/ })).toBeInTheDocument();
    const part = container.querySelector<SVGElement>("[data-part] [data-body]")!;
    await userEvent.click(part);
    const card = screen.getByRole("region", { name: "Soil probe" });
    expect(card).toHaveTextContent(CUSTOM_PARTS.en.card.note);
    expect(within(card).queryByRole("button", { name: "Edit part" })).toBeNull();
  });
});

describe("in Chinese", () => {
  it("the form, the library group and the card have no stray English", async () => {
    const user = userEvent.setup();
    saveCustomPart(sensor(), mem);
    const { container } = app(addPart(newDesign("Bench"), "arduino-uno-r3", { x: 0, y: 0 }).design, "zh");
    const lib = screen.getByRole("complementary", { name: "元件库" });
    const extra = [...PART_TEXT_NAMES, "Vizio", "Soil probe", "VCC", "GND", "OUT", "A capacitive soil probe, 3.3 V only."];
    expect(strayEnglish(words(lib.querySelector("[data-own-parts]")!), extra)).toEqual([]);
    await user.click(within(lib).getByRole("button", { name: "新建自制元件" }));
    await user.click(within(dialog()).getByRole("button", { name: "保存元件" }));
    await user.selectOptions(pinRow(1).getByLabelText("类型"), "signal-out");
    expect(strayEnglish(words(dialog()), extra)).toEqual([]);
    await user.click(within(dialog()).getByRole("button", { name: "取消" }));
    await user.click(within(lib).getByRole("button", { name: "Soil probe" }));
    await user.click(container.querySelector<SVGElement>(`[data-part]:last-of-type [data-body]`)!);
    const card = document.querySelector(".selection-card")!;
    expect(card.textContent).toContain(CUSTOM_PARTS.zh.card.note);
    expect(strayEnglish(words(card), extra)).toEqual([]);
  });
});
