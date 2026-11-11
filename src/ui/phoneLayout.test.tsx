// The phone layout: a one-row top bar with a More menu, the pin list on phones,
// and the part description in the part card.
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import App from "../App";
import { installTestPorts, removeTestPorts } from "../checks/testing";
import { addCable, addPart, addWire } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { getPart } from "../parts/catalog";
import type { SaveResult } from "../storage/store";
import { pinTable } from "../tables/pinTable";
import { MoreMenu } from "./MoreMenu";
import { READ_ONLY_REASON } from "./readOnlyReason";
import { NARROW, PHONE } from "./useMedia";

const okStore = () => ({ saveDesign: vi.fn((): SaveResult => ({ ok: true })) });

/** A matchMedia stub: the listed queries match; `flip` changes them and fires change events. */
function stubMedia(initial: string[]) {
  const on = new Set(initial);
  const handlers = new Map<string, Set<() => void>>();
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return on.has(query);
    },
    media: query,
    addEventListener: (_: string, h: () => void) => {
      if (!handlers.has(query)) handlers.set(query, new Set());
      handlers.get(query)!.add(h);
    },
    removeEventListener: (_: string, h: () => void) => handlers.get(query)?.delete(h),
  }));
  return {
    flip(query: string, matches: boolean) {
      if (matches) on.add(query);
      else on.delete(query);
      act(() => handlers.get(query)?.forEach((h) => h()));
    },
  };
}
afterEach(() => vi.unstubAllGlobals());

function unoAndSensor(): { design: Design; uno: string; sensor: string } {
  const uno = addPart(newDesign("Bench"), "arduino-uno-r3", { x: 240, y: 240 });
  const sensor = addPart(uno.design, "hc-sr04", { x: 240, y: 0 });
  return { design: sensor.design, uno: uno.partId!, sensor: sensor.partId! };
}

const bar = () => within(screen.getByRole("banner"));
const names = () => bar().getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent?.trim());
const finger = (x: number, y: number) => ({ clientX: x, clientY: y, pointerId: 1, pointerType: "touch", button: 0, isPrimary: true });
const tap = (c: HTMLElement, el: Element) => {
  fireEvent.pointerDown(el, finger(300, 300));
  fireEvent.pointerUp(c.querySelector("svg[data-canvas]")!, finger(300, 300));
};

describe("narrow top bar", () => {
  it("Parts, name, Undo, Redo, Fit, Export, More; no zoom +/-; Designs/Share/Tutorial inside More", () => {
    stubMedia([NARROW]);
    render(<App initial={unoAndSensor().design} store={okStore()} />);
    expect(names()).toEqual(["Parts", "Undo", "Redo", "Fit to content", "Export", "More"]);
    expect(bar().getByRole("textbox", { name: "Design name" })).toBeInTheDocument();
    expect(bar().queryByRole("button", { name: /^Zoom/ })).toBeNull();
    for (const n of ["Designs", "Examples", "Share", "Console", "Assistant", "Tutorial"]) expect(bar().queryByRole("button", { name: n })).toBeNull();
    fireEvent.click(bar().getByRole("button", { name: "More" }));
    const menu = screen.getByRole("menu", { name: "More" });
    expect(within(menu).getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Designs", "Examples", "Share", "Console", "Assistant", "Tutorial", "中文"]);
    // The save status is an icon with its words kept for screen readers.
    expect(bar().getByRole("status")).toHaveAttribute("title", "Saved on this device");
    expect(bar().getByRole("status")).toHaveTextContent("Saved on this device");
  });

  it("Designs in More opens the Designs dialog", () => {
    stubMedia([NARROW]);
    render(<App initial={unoAndSensor().design} store={okStore()} />);
    fireEvent.click(bar().getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Designs" }));
    expect(screen.getByRole("dialog", { name: /designs/i })).toBeInTheDocument();
  });

  it("More's Tutorial is disabled read-only", () => {
    const onTutorial = vi.fn();
    render(<MoreMenu readOnly onOpenDesigns={vi.fn()} onOpenExamples={() => {}} onShare={vi.fn()} onTutorial={onTutorial} />);
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    const item = screen.getByRole("menuitem", { name: "Tutorial" });
    expect(item).toHaveAttribute("aria-disabled", "true");
    expect(item).toHaveAttribute("title", READ_ONLY_REASON);
    fireEvent.click(item);
    expect(onTutorial).not.toHaveBeenCalled();
    expect(screen.getByRole("menu", { name: "More" })).toBeInTheDocument();
  });

  it("More closes on Escape and on an outside tap", () => {
    stubMedia([NARROW]);
    render(<App initial={unoAndSensor().design} store={okStore()} />);
    const more = bar().getByRole("button", { name: "More" });
    fireEvent.click(more);
    fireEvent.keyDown(screen.getByRole("menuitem", { name: "Designs" }), { key: "ArrowDown" });
    expect(screen.getByRole("menuitem", { name: "Examples" })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("menuitem", { name: "Examples" }), { key: "Escape" });
    expect(screen.queryByRole("menu", { name: "More" })).toBeNull();
    expect(more).toHaveFocus();
    fireEvent.click(more);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu", { name: "More" })).toBeNull();
  });
});

describe("Redo on a phone", () => {
  it("moves into More, first in the list, disabled with nothing to redo", () => {
    stubMedia([NARROW, PHONE]);
    render(<App initial={unoAndSensor().design} store={okStore()} />);
    expect(bar().queryByRole("button", { name: "Redo" })).toBeNull();
    expect(bar().getByRole("button", { name: "Undo" })).toBeInTheDocument();
    fireEvent.click(bar().getByRole("button", { name: "More" }));
    const items = within(screen.getByRole("menu", { name: "More" })).getAllByRole("menuitem");
    expect(items.map((i) => i.textContent)).toEqual(["Redo", "Designs", "Examples", "Share", "Console", "Assistant", "Tutorial", "中文"]);
    expect(items[0]).toHaveAttribute("aria-disabled", "true");
  });

  it("redoes after an undo", () => {
    stubMedia([NARROW, PHONE]);
    const { design, uno, sensor } = unoAndSensor();
    const { container } = render(<App initial={design} store={okStore()} />);
    // Make one wire by taps, undo it, then redo it from More.
    tap(container, container.querySelector(`[data-pin="${sensor}:vcc"]`)!);
    tap(container, container.querySelector(`[data-pin="${uno}:5v"]`)!);
    expect(container.querySelectorAll("[data-wire]")).toHaveLength(1);
    fireEvent.click(bar().getByRole("button", { name: "Undo" }));
    expect(container.querySelectorAll("[data-wire]")).toHaveLength(0);
    fireEvent.click(bar().getByRole("button", { name: "More" }));
    const redo = screen.getByRole("menuitem", { name: "Redo" });
    expect(redo).not.toHaveAttribute("aria-disabled");
    fireEvent.click(redo);
    expect(container.querySelectorAll("[data-wire]")).toHaveLength(1);
  });

  it("stays in the bar between 481 and 759 px, and More has no Redo", () => {
    stubMedia([NARROW]);
    render(<App initial={unoAndSensor().design} store={okStore()} />);
    expect(bar().getByRole("button", { name: "Redo" })).toBeInTheDocument();
    fireEvent.click(bar().getByRole("button", { name: "More" }));
    expect(screen.queryByRole("menuitem", { name: "Redo" })).toBeNull();
  });
});

describe("wide top bar", () => {
  it("has every tool, with one button each for theme and language", () => {
    stubMedia([]);
    render(<App initial={unoAndSensor().design} store={okStore()} />);
    expect(names()).toEqual([
      "Parts",
      "Undo",
      "Redo",
      "Zoom out",
      "Zoom 100%, reset to 100%",
      "Zoom in",
      "Show flow",
      "Fit to content",
      "Designs",
      "Examples",
      "Share",
      "Console",
      "Assistant",
      "Tutorial",
      "Theme: Match system",
      "中文",
      "Export",
    ]);
  });
});

describe("crossing 759 px", () => {
  it("with More open and a wire pending doesn't throw and switches the bar", () => {
    const m = stubMedia([NARROW]);
    const { design, sensor } = unoAndSensor();
    const { container } = render(<App initial={design} store={okStore()} />);
    fireEvent.click(bar().getByRole("button", { name: "More" }));
    expect(screen.getByRole("menu", { name: "More" })).toBeInTheDocument();
    m.flip(NARROW, false);
    expect(screen.queryByRole("menu", { name: "More" })).toBeNull();
    expect(bar().getByRole("button", { name: "Zoom in" })).toBeInTheDocument();
    expect(bar().getByRole("button", { name: "Designs" })).toBeInTheDocument();
    // And back, with a wire waiting.
    tap(container, container.querySelector(`[data-pin="${sensor}:vcc"]`)!);
    expect(container.querySelectorAll("[data-pending]").length).toBe(1);
    m.flip(NARROW, true);
    expect(bar().getByRole("button", { name: "More" })).toBeInTheDocument();
    expect(bar().queryByRole("button", { name: "Zoom in" })).toBeNull();
    expect(container.querySelectorAll("[data-pending]").length).toBe(1);
  });

  it("opening More cancels a pending wire", () => {
    stubMedia([NARROW]);
    const { design, sensor } = unoAndSensor();
    const { container } = render(<App initial={design} store={okStore()} />);
    tap(container, container.querySelector(`[data-pin="${sensor}:vcc"]`)!);
    expect(container.querySelectorAll("[data-pending]").length).toBe(1);
    fireEvent.click(bar().getByRole("button", { name: "More" }));
    expect(container.querySelectorAll("[data-pending]").length).toBe(0);
    expect(document.querySelector("[data-wire-hint]")).toBeNull();
  });
});

describe("phone pin list", () => {
  function wired() {
    const { design, uno, sensor } = unoAndSensor();
    return addWire(design, { part: sensor, pin: "vcc" }, { part: uno, pin: "5v" }).design;
  }

  it("is a list with one entry per pinTable row, and tapping selects", () => {
    stubMedia([NARROW, PHONE]);
    const design = wired();
    const { container } = render(<App initial={design} store={okStore()} />);
    const panel = screen.getByRole("tabpanel", { name: "Pin table" });
    expect(panel.querySelector("table")).toBeNull();
    const items = panel.querySelectorAll("ul.pin-list > li");
    const rows = pinTable(design);
    expect(items).toHaveLength(rows.length);
    expect(items[0]).toHaveTextContent(`${rows[0].from} → ${rows[0].to}`);
    expect(items[0]).toHaveTextContent("Power");
    fireEvent.click(items[0]);
    expect(items[0]).toHaveAttribute("data-selected", "true");
    expect(container.querySelector(".selection-card")).toHaveTextContent("Wire");
  });

  describe("with a cable", () => {
    beforeAll(installTestPorts);
    afterAll(removeTestPorts);
    it("lists the cable with its name and tapping selects it", () => {
      stubMedia([NARROW, PHONE]);
      const board = addPart(newDesign("Ribbon"), "test-board", { x: 0, y: 0 });
      const cam = addPart(board.design, "test-camera", { x: 400, y: 0 });
      const design = addCable(cam.design, { part: cam.partId!, port: "cam" }, { part: board.partId!, port: "cam1" }).design;
      const { container } = render(<App initial={design} store={okStore()} />);
      const items = screen.getByRole("tabpanel", { name: "Pin table" }).querySelectorAll("ul.pin-list > li");
      const row = pinTable(design)[0];
      expect(items).toHaveLength(1);
      expect(items[0]).toHaveTextContent(`${row.from} → ${row.to}`);
      expect(items[0]).toHaveTextContent("Test csi-15 cable");
      fireEvent.click(items[0]);
      expect(items[0]).toHaveAttribute("data-selected", "true");
      expect(container.querySelector(".selection-card")).toHaveTextContent("Cable");
    });
  });

  it("stays a table above 480 px", () => {
    stubMedia([NARROW]);
    render(<App initial={wired()} store={okStore()} />);
    const panel = screen.getByRole("tabpanel", { name: "Pin table" });
    expect(panel.querySelector("table")).not.toBeNull();
    expect(panel.querySelector("ul.pin-list")).toBeNull();
  });
});

describe("part card", () => {
  it("shows the catalog description", () => {
    stubMedia([]);
    const { design, sensor } = unoAndSensor();
    const { container } = render(<App initial={design} store={okStore()} />);
    fireEvent.pointerDown(container.querySelector(`[data-part="${sensor}"] [data-body]`)!, {
      clientX: 5, clientY: 5, pointerId: 1, pointerType: "mouse", button: 0, isPrimary: true,
    });
    fireEvent.pointerUp(container.querySelector("svg[data-canvas]")!, { clientX: 5, clientY: 5, pointerId: 1, pointerType: "mouse", button: 0 });
    const card = container.querySelector(".selection-card")!;
    expect(card).toHaveTextContent(getPart("hc-sr04")!.description);
  });
});

describe("phone top bar styles", () => {
  it("keeps one row and opens menus from the bar (best effort: jsdom has no layout)", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync("src/styles.css", "utf8");
    const phone = css.slice(css.indexOf("@media (max-width: 480px)"));
    expect(phone).toMatch(/\.topbar:not\([^)]*\)[^{]*\{[^}]*flex-wrap:\s*nowrap/);
    expect(phone).toMatch(/\.design-name\s*\{[^}]*flex:\s*1 1 96px;[^}]*min-width:\s*96px/);
    const narrow = css.slice(css.indexOf("@media (max-width: 759px)"), css.indexOf("@media (max-width: 480px)"));
    expect(narrow).toMatch(/\.export-menu\s*\{\s*position:\s*static/);
    expect(narrow).toMatch(/\.export-list\s*\{[^}]*right:\s*8px/);
  });
});
