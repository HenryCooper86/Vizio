// The studio round's part card, own-part form and library (rulings R153): a
// placed part's note and colour, its pins list, wiring two pins from lists,
// an editable copy of a catalog part, a pin's side, the form's preview, and
// the parts file. The Chinese has no English.

import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { addPart, addWire } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { LangProvider } from "../i18n/LangProvider";
import { PART_TEXT_NAMES, strayEnglish } from "../i18n/testing";
import { resetCustomParts } from "../parts/customRegistry";
import { sensor } from "../parts/customTesting";
import { partsFileText } from "../parts/partsFile";
import { encodeShare } from "../share/share";
import { storeFor, type SaveResult } from "../storage/store";
import { LIGHT } from "./palette";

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

const memStore = () => ({ ...storeFor(mem), saveDesign: vi.fn((_d: Design): SaveResult => ({ ok: true })) });
const lastSaved = (s: ReturnType<typeof memStore>): Design => s.saveDesign.mock.calls.at(-1)![0];

function app(design: Design, lang: "en" | "zh" = "en") {
  const store = memStore();
  const r = render(
    <LangProvider initial={lang}>
      <App initial={design} store={store} getHash={() => ""} clearHash={vi.fn()} />
    </LangProvider>,
  );
  return { ...r, store };
}

function bench() {
  let d = newDesign("Bench");
  const uno = addPart(d, "arduino-uno-r3", { x: 0, y: 0 });
  const sonar = addPart(uno.design, "hc-sr04", { x: 400, y: 0 });
  d = sonar.design;
  return { d, uno: uno.partId!, sonar: sonar.partId! };
}

const card = () => document.querySelector<HTMLElement>(".selection-card")!;
const library = () => screen.getByRole("complementary", { name: "Parts library" });
const dialog = () => document.querySelector<HTMLDialogElement>("dialog.custom-part-dialog")!;
const pick = async (user: ReturnType<typeof userEvent.setup>, name: string, lang: "en" | "zh" = "en") => {
  act(() => screen.getByRole("button", { name: lang === "en" ? `${name}, select part` : `${name}，选择元件` }).focus());
  await user.keyboard("{Enter}");
};
const words = (el: Element): string => {
  const out: string[] = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) out.push(walk.currentNode.textContent ?? "");
  return out.join(" ");
};

describe("a part's card", () => {
  it("keeps a note with the part, one undo step, saved with the design", async () => {
    const user = userEvent.setup();
    const { d } = bench();
    const { store } = app(d);
    await pick(user, "HC-SR04 ultrasonic sensor");
    const note = within(card()).getByLabelText("Note");
    await user.type(note, "Front bumper");
    await user.tab();
    await waitFor(() => expect(lastSaved(store).parts[1].note).toBe("Front bumper"));
    await user.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(lastSaved(store).parts[1]).not.toHaveProperty("note"));
  });

  it("gives the part a colour the diagram draws, and takes it back", async () => {
    const user = userEvent.setup();
    const { d } = bench();
    const { store, container } = app(d);
    await pick(user, "HC-SR04 ultrasonic sensor");
    const group = within(card()).getByRole("group", { name: "Colour" });
    await user.click(within(group).getByRole("radio", { name: "Pink" }));
    await waitFor(() => expect(lastSaved(store).parts[1].color).toBe("pink"));
    expect(container.innerHTML).toContain(LIGHT.partAccent.pink.color);
    await user.click(within(group).getByRole("radio", { name: "Its kind's colour" }));
    await waitFor(() => expect(lastSaved(store).parts[1]).not.toHaveProperty("color"));
    expect(container.innerHTML).not.toContain(LIGHT.partAccent.pink.color);
  });

  it("lists every pin with what it is and where it goes; a pin's row selects it", async () => {
    const user = userEvent.setup();
    const { d, uno, sonar } = bench();
    app(addWire(d, { part: sonar, pin: "trig" }, { part: uno, pin: "d9" }).design);
    await pick(user, "HC-SR04 ultrasonic sensor");
    const pins = card().querySelector<HTMLElement>("[data-part-pins]")!;
    expect(within(pins).getByText("Pins (4)")).toBeInTheDocument();
    await user.click(within(pins).getByText("Pins (4)"));
    const rows = within(pins).getAllByRole("listitem");
    expect(rows).toHaveLength(4);
    expect(pins).toHaveTextContent("wired to Arduino Uno R3 · D9");
    expect(pins).toHaveTextContent("free");
    await user.click(within(pins).getByRole("button", { name: "Select pin Trig" }));
    expect(card()).toHaveTextContent("Pin");
    expect(card()).toHaveTextContent("Trig");
  });

  it("wires two pins chosen from lists, exactly as a drawn wire", async () => {
    const user = userEvent.setup();
    const { d, uno, sonar } = bench();
    const { store } = app(d);
    await pick(user, "HC-SR04 ultrasonic sensor");
    await user.click(within(card()).getByRole("button", { name: "Connect a pin" }));
    const form = within(card().querySelector<HTMLElement>("[data-connect-form]")!);
    expect(form.getByRole("button", { name: "Add wire" })).toBeDisabled();
    await user.selectOptions(form.getByLabelText("This part's pin"), "vcc");
    await user.selectOptions(form.getByLabelText("To part"), uno);
    await user.selectOptions(form.getByLabelText("To pin"), "5v");
    await user.click(form.getByRole("button", { name: "Add wire" }));
    await waitFor(() => expect(lastSaved(store).wires).toHaveLength(1));
    expect(lastSaved(store).wires[0]).toMatchObject({ a: { part: sonar, pin: "vcc" }, b: { part: uno, pin: "5v" } });
    expect(card().querySelector("[data-connect-form]")).toBeNull();
    // The same two pins again: said, not added.
    await user.click(within(card()).getByRole("button", { name: "Connect a pin" }));
    const again = within(card().querySelector<HTMLElement>("[data-connect-form]")!);
    await user.selectOptions(again.getByLabelText("This part's pin"), "vcc");
    await user.selectOptions(again.getByLabelText("To part"), uno);
    await user.selectOptions(again.getByLabelText("To pin"), "5v");
    await user.click(again.getByRole("button", { name: "Add wire" }));
    expect(again.getByRole("alert")).toHaveTextContent("already wired together");
    expect(lastSaved(store).wires).toHaveLength(1);
  });

  it("a read-only design shows the note and the pins, and offers no edit", async () => {
    const user = userEvent.setup();
    const { d } = bench();
    const noted = { ...d, parts: d.parts.map((p, i) => (i === 1 ? { ...p, note: "Front bumper" } : p)) };
    const link = await encodeShare(noted, "http://x/");
    render(<App getHash={() => link.slice(link.indexOf("#"))} clearHash={vi.fn()} store={memStore()} />);
    await screen.findByRole("button", { name: "Make my own copy" });
    await pick(user, "HC-SR04 ultrasonic sensor");
    expect(card()).toHaveTextContent("Front bumper");
    expect(card().querySelector("textarea")).toBeNull();
    expect(card().querySelector("[data-part-colour]")).toBeNull();
    expect(card().querySelector("[data-connect-pin]")).toBeNull();
    expect(card().querySelector("[data-copy-as-own]")).toBeNull();
    expect(card().querySelector("[data-part-pins]")).not.toBeNull();
  });
});

describe("an editable copy of a catalog part", () => {
  it("opens the form filled in from the part, and saves nothing until Save", async () => {
    const user = userEvent.setup();
    const { d } = bench();
    const { store } = app(d);
    await pick(user, "HC-SR04 ultrasonic sensor");
    await user.click(within(card()).getByRole("button", { name: "Make an editable copy" }));
    const f = within(dialog());
    expect(dialog()).toHaveAttribute("open");
    expect(f.getByLabelText("Name")).toHaveValue("HC-SR04 ultrasonic sensor (my copy)");
    expect(dialog().querySelector("[data-copy-note]")).toHaveTextContent("copy of HC-SR04 ultrasonic sensor");
    expect(dialog().querySelectorAll("[data-pin-row]")).toHaveLength(4);
    expect(store.listCustomParts()).toHaveLength(0);
    await user.click(f.getByRole("button", { name: "Save part" }));
    const [spec] = store.listCustomParts();
    expect(spec.pins.map((p) => p.label)).toEqual(["VCC", "Trig", "Echo", "GND"]);
    // The placed catalog part is untouched: the design was never changed.
    expect(store.saveDesign).not.toHaveBeenCalled();
  });

  it("is not offered for a board", async () => {
    const user = userEvent.setup();
    app(bench().d);
    await pick(user, "Arduino Uno R3");
    expect(card().querySelector("[data-copy-as-own]")).toBeNull();
  });
});

describe("the own-part form", () => {
  it("puts a pin on the chosen side, and keeps the colour and icon", async () => {
    const user = userEvent.setup();
    const { store } = app(newDesign("Bench"));
    await user.click(within(library()).getByRole("button", { name: "Make your own part" }));
    const f = within(dialog());
    await user.type(f.getByLabelText("Name"), "Probe");
    const sides = dialog().querySelectorAll<HTMLSelectElement>("[data-pin-side]");
    await user.selectOptions(sides[1], "bottom");
    await user.click(within(f.getByRole("group", { name: "Colour" })).getByRole("radio", { name: "Teal" }));
    await user.click(within(f.getByRole("group", { name: "Icon" })).getByRole("radio", { name: "Icon 3" }));
    // The preview draws the valid form.
    await waitFor(() => expect(dialog().querySelector("[data-part-preview] svg")).toHaveAttribute("data-preview-ink", LIGHT.partAccent.teal.color));
    await user.click(f.getByRole("button", { name: "Save part" }));
    const [spec] = store.listCustomParts();
    expect(spec).toMatchObject({ name: "Probe", accent: "teal" });
    expect(spec.icon).toMatch(/^[a-z0-9-]+$/);
    expect(spec.pins[0]).not.toHaveProperty("side");
    expect(spec.pins[1]).toMatchObject({ side: "bottom" });
  });
});

describe("the library", () => {
  it("offers to make a part named what a search didn't find", async () => {
    const user = userEvent.setup();
    app(newDesign("Bench"));
    await user.type(within(library()).getByRole("searchbox", { name: "Search parts" }), "TF-Luna");
    await user.click(within(library()).getByRole("button", { name: "Make “TF-Luna” as your own part" }));
    expect(within(dialog()).getByLabelText("Name")).toHaveValue("TF-Luna");
  });

  it("imports the valid parts of a parts file and says what it did", async () => {
    const user = userEvent.setup();
    const { store } = app(newDesign("Bench"));
    const text = JSON.stringify({ ...JSON.parse(partsFileText([sensor()])), parts: [sensor(), { nope: true }] });
    const input = library().querySelector<HTMLInputElement>("[data-parts-file]")!;
    await user.upload(input, new File([text], "parts.json", { type: "application/json" }));
    await waitFor(() => expect(store.listCustomParts()).toHaveLength(1));
    expect(await screen.findByText(/Imported: 1 added, 0 updated, 1 skipped/)).toBeInTheDocument();
    expect(within(library()).getByRole("button", { name: "Soil probe" })).toBeInTheDocument();
  });

  it("refuses a file that isn't a parts file", async () => {
    const user = userEvent.setup();
    const { store } = app(newDesign("Bench"));
    const input = library().querySelector<HTMLInputElement>("[data-parts-file]")!;
    await user.upload(input, new File([JSON.stringify(newDesign())], "design.json", { type: "application/json" }));
    expect(await screen.findByText("That file isn't a Vizio parts file.")).toBeInTheDocument();
    expect(store.listCustomParts()).toHaveLength(0);
  });
});

describe("in Chinese", () => {
  it("the card's new fields and the form's new sections have no English left", async () => {
    const user = userEvent.setup();
    app(bench().d, "zh");
    await pick(user, "HC-SR04 ultrasonic sensor", "zh");
    await user.click(card().querySelector<HTMLElement>("[data-connect-pin]")!);
    await user.click(card().querySelector<HTMLElement>("[data-part-pins] summary")!);
    expect(strayEnglish(words(card()), PART_TEXT_NAMES)).toEqual([]);
    await user.click(card().querySelector<HTMLElement>("[data-copy-as-own]")!);
    // The preview draws the part's own name (cut to fit), which is the maker's and never translated.
    const form = dialog().cloneNode(true) as HTMLElement;
    form.querySelector("[data-part-preview] svg")?.remove();
    expect(strayEnglish(words(form), PART_TEXT_NAMES)).toEqual([]);
  });
});
