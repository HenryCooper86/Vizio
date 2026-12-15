import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { newDesign } from "../design/schema";
import { obstacleCar as obstacleCarDesign } from "../examples/obstacleCar";
import type { Design } from "../design/types";
import { CATALOG, getPart } from "../parts/catalog";
import { partBox } from "./layout";
import { STUDIO } from "./palette";
import { readOnlyReason } from "./readOnlyReason";
import { LangProvider } from "../i18n/LangProvider";
import { encodeShare } from "../share/share";
import type { SaveResult } from "../storage/store";

const okStore = () => ({ saveDesign: vi.fn((_d: Design): SaveResult => ({ ok: true })) });
const partCount = () => document.querySelectorAll("[data-part]").length;

describe("library", () => {
  it("groups by category in order Boards, Motors, Drivers, Sensors, Displays, Power, Helpers, then the maker's own parts", () => {
    render(<App initial={newDesign("T")} store={okStore()} />);
    const lib = screen.getByRole("complementary", { name: "Parts library" });
    const headings = within(lib).getAllByRole("heading", { level: 2 });
    const names = ["Parts library", "Boards", "Motors", "Drivers", "Sensors", "Displays", "Power", "Helpers", "Your parts"];
    expect(headings).toHaveLength(names.length);
    names.forEach((name, i) => expect(headings[i]).toHaveAccessibleName(name));
  });

  it("gives every built-in part its own thumbnail", () => {
    render(<App initial={newDesign("T")} store={okStore()} />);
    const library = screen.getByRole("complementary", { name: "Parts library" });
    for (const part of CATALOG) {
      expect(library.querySelector(`[data-part-type="${part.id}"] img`), part.name)
        .toHaveAttribute("src", expect.stringContaining(`/${part.id}.webp`));
    }
  });

  it("shows the motor driver with its bench preview, and its description as a tooltip", () => {
    render(<App initial={newDesign("T")} store={okStore()} />);
    const lib = screen.getByRole("complementary", { name: "Parts library" });
    const tile = within(lib).getByRole("button", { name: "L298N motor driver" }); // the icon adds nothing to the name
    expect(tile).toHaveAttribute("title", getPart("l298n")!.description);
    expect(tile.querySelector("img")).toHaveAttribute("alt", "");
    expect(tile.querySelector("img")?.src).toContain("l298n.webp");
    expect(tile.style.getPropertyValue("--tint")).toBe(STUDIO.kind.Drivers.tint);
  });

  it('search filters ("servo" shows the servos, the bus servo adapter and the servo driver only)', async () => {
    render(<App initial={newDesign("T")} store={okStore()} />);
    const lib = screen.getByRole("complementary", { name: "Parts library" });
    await userEvent.type(within(lib).getByRole("searchbox", { name: "Search parts" }), "servo");
    // "Make your own part" stays at the end, whatever the search finds.
    const names = within(lib).getAllByRole("button").filter((b) => b.hasAttribute("data-part-type")).map((b) => b.textContent ?? "");
    expect(names).toHaveLength(6);
    for (const name of ["SG90", "MG90S", "MG996R", "STS3215 bus servo", "Bus Servo Adapter (A)", "PCA9685 16-channel servo driver"])
      expect(names.some((n) => n.includes(name)), name).toBe(true);
  });

  it("search reveals parts in a folded category and clearing it restores the fold", async () => {
    render(<App initial={newDesign("T")} store={okStore()} />);
    const lib = within(screen.getByRole("complementary", { name: "Parts library" }));
    await userEvent.click(lib.getByRole("button", { name: "Boards" }));
    expect(lib.queryByRole("button", { name: "Arduino Uno R3" })).toBeNull();
    const search = lib.getByRole("searchbox");
    await userEvent.type(search, "Uno");
    expect(lib.getByRole("button", { name: "Arduino Uno R3" })).toBeInTheDocument();
    await userEvent.clear(search);
    expect(lib.getByRole("button", { name: "Boards" })).toHaveAttribute("aria-expanded", "false");
  });

  it("clicking a part adds it, and Undo removes it", async () => {
    render(<App initial={newDesign("T")} store={okStore()} />);
    expect(partCount()).toBe(0);
    const lib = screen.getByRole("complementary", { name: "Parts library" });
    await userEvent.click(within(lib).getByRole("button", { name: /Arduino Uno R3/ }));
    expect(partCount()).toBe(1);
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(partCount()).toBe(0);
  });

  it("places each new part clear of the ones already there", async () => {
    const store = okStore();
    render(<App initial={newDesign("T")} store={store} />);
    const lib = screen.getByRole("complementary", { name: "Parts library" });
    for (const name of [/Arduino Uno R3/, /L298N/, /TT gear motor/, /TT gear motor/, /HC-SR04/, /6×AA/]) {
      await userEvent.click(within(lib).getByRole("button", { name }));
    }
    // The design is saved as it changes, so on a slow machine an early save holds fewer parts:
    // wait for the one that has all six.
    await vi.waitFor(() => expect(store.saveDesign.mock.calls.at(-1)?.[0].parts).toHaveLength(6));
    const saved: Design = store.saveDesign.mock.calls.at(-1)![0];
    const boxes = saved.parts.map((p) => ({ x: p.x, y: p.y, ...partBox(p) }));
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
        expect(apart, `${a.x},${a.y} overlaps ${b.x},${b.y}`).toBe(true);
      }
  });
});

describe("library drawer (A55)", () => {
  // Backlog ruling R15: the search takes focus only with a fine pointer (a
  // mouse); on touch, focusing it would raise the keyboard over the list.
  const pointer = (fine: boolean) =>
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) => ({ matches: fine && query === "(pointer: fine)", media: query }) as MediaQueryList,
    );
  // jsdom has no matchMedia: stub one for this block only, so later tests
  // still see jsdom as it is.
  beforeEach(() => {
    if (!window.matchMedia) vi.stubGlobal("matchMedia", () => ({ matches: false }));
    pointer(true);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("with a touch pointer, focuses the drawer's heading, not the search", async () => {
    pointer(false);
    render(<App initial={newDesign("T")} store={okStore()} />);
    await userEvent.click(screen.getByRole("button", { name: "Parts" }));
    const lib = screen.getByRole("complementary", { name: "Parts library" });
    expect(within(lib).getByRole("heading", { name: "Parts library" })).toHaveFocus();
    expect(window.matchMedia).toHaveBeenCalledWith("(pointer: fine)");
  });

  it("focuses the search on open, closes on Escape and gives focus back to Parts", async () => {
    render(<App initial={newDesign("T")} store={okStore()} />);
    const parts = screen.getByRole("button", { name: "Parts" });
    await userEvent.click(parts);
    const lib = screen.getByRole("complementary", { name: "Parts library" });
    expect(lib).toHaveClass("is-open");
    expect(within(lib).getByRole("searchbox", { name: "Search parts" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(lib).not.toHaveClass("is-open");
    expect(parts).toHaveFocus();
  });

  it("gives focus back to Parts when closed with its button", async () => {
    render(<App initial={newDesign("T")} store={okStore()} />);
    const parts = screen.getByRole("button", { name: "Parts" });
    await userEvent.click(parts);
    await userEvent.click(screen.getByRole("button", { name: "Close parts" }));
    expect(parts).toHaveFocus();
  });
});

describe("keyboard", () => {
  async function addOne() {
    const lib = screen.getByRole("complementary", { name: "Parts library" });
    await userEvent.click(within(lib).getByRole("button", { name: /Arduino Uno R3/ }));
  }

  it("Ctrl+Z undoes, Shift+Ctrl+Z redoes", async () => {
    render(<App initial={newDesign("T")} store={okStore()} />);
    await addOne();
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(partCount()).toBe(0);
    await userEvent.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
    expect(partCount()).toBe(1);
  });

  it("Cmd+Z undoes and Ctrl+Y redoes", async () => {
    render(<App initial={newDesign("T")} store={okStore()} />);
    await addOne();
    await userEvent.keyboard("{Meta>}z{/Meta}");
    expect(partCount()).toBe(0);
    await userEvent.keyboard("{Control>}y{/Control}");
    expect(partCount()).toBe(1);
  });

  it("does not undo while typing in an input", async () => {
    render(<App initial={newDesign("T")} store={okStore()} />);
    await addOne();
    await userEvent.click(screen.getByRole("searchbox", { name: "Search parts" }));
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(partCount()).toBe(1);
  });
});

describe("workspace controls", () => {
  it("holds the zoom controls: zoom in and out, reset to 100% and fit", async () => {
    render(<App initial={newDesign("T")} store={okStore()} />);
    const bar = screen.getByRole("group", { name: "Zoom" });
    const level = () => within(bar).getByRole("button", { name: /reset to 100%/ }).textContent;
    expect(level()).toBe("100%");
    await userEvent.click(within(bar).getByRole("button", { name: "Zoom in" }));
    expect(parseInt(level()!)).toBeGreaterThan(100);
    await userEvent.click(within(bar).getByRole("button", { name: /reset to 100%/ }));
    expect(level()).toBe("100%");
    await userEvent.click(within(bar).getByRole("button", { name: "Zoom out" }));
    expect(parseInt(level()!)).toBeLessThan(100);
    await userEvent.click(within(bar).getByRole("button", { name: "Fit to content" }));
    expect(level()).toBe("100%"); // jsdom has no layout size, so fit lands on 100%
  });

  // A65: the zoom level is in the button's name, and changes are announced.
  it("names the zoom level and announces changes politely", async () => {
    render(<App initial={newDesign("T")} store={okStore()} />);
    const bar = screen.getByRole("group", { name: "Zoom" });
    expect(within(bar).getByRole("button", { name: "Zoom 100%, reset to 100%" })).toBeInTheDocument();
    const live = bar.querySelector("[data-zoom-announce]")!;
    expect(live).toHaveAttribute("aria-live", "polite");
    expect(live).toHaveTextContent("");
    await userEvent.click(within(bar).getByRole("button", { name: "Zoom in" }));
    expect(within(bar).getByRole("button", { name: "Zoom 125%, reset to 100%" })).toBeInTheDocument();
    expect(live).toHaveTextContent("Zoom 125%");
  });

  // T8: the fit a design opens with isn't news, and wheel steps are said
  // once they settle, not one by one.
  describe("zoom announcements", () => {
    const sized = () =>
      vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
        x: 0, y: 0, top: 0, left: 0, right: 400, bottom: 300, width: 400, height: 300, toJSON: () => ({}),
      } as DOMRect);
    afterEach(() => {
      vi.restoreAllMocks();
      vi.useRealTimers();
    });

    it("doesn't announce the zoom a design opens at", () => {
      sized();
      render(<App initial={obstacleCarDesign()} store={okStore()} />);
      const bar = screen.getByRole("group", { name: "Zoom" });
      expect(within(bar).getByRole("button", { name: /^Zoom \d+%, reset to 100%$/ })).not.toHaveAccessibleName(
        "Zoom 100%, reset to 100%",
      );
      expect(bar.querySelector("[data-zoom-announce]")).toHaveTextContent("");
    });

    it("says the wheel's zoom once it settles", () => {
      vi.useFakeTimers();
      sized();
      const { container } = render(<App initial={newDesign("T")} store={okStore()} />);
      const live = screen.getByRole("group", { name: "Zoom" }).querySelector("[data-zoom-announce]")!;
      const svg = container.querySelector("svg[data-canvas]")!;
      for (let i = 0; i < 3; i++) fireEvent.wheel(svg, { deltaY: -100, clientX: 200, clientY: 150 });
      expect(live).toHaveTextContent("");
      act(() => vi.advanceTimersByTime(1000));
      const level = screen.getByRole("button", { name: /reset to 100%$/ }).textContent;
      expect(live).toHaveTextContent(`Zoom ${level}`);
    });
  });

  it("shows a short ✓ Saved that still reads in full to a screen reader", () => {
    render(<App initial={newDesign("T")} store={okStore()} />);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Saved on this device");
    expect(status.querySelector(".sr-only")?.textContent).toBe(" on this device");
    expect(status).toHaveAttribute("title", "Saved on this device");
  });
});

describe("a shared link's read-only note", () => {
  // From 760 px the note may be cut short with an ellipsis (CSS only), so the
  // full words stay in its text, its tooltip and its accessible name.
  for (const lang of ["en", "zh"] as const) {
    it(`keeps its full text in its title and accessible name (${lang})`, async () => {
      const link = await encodeShare(newDesign("Shared"), "http://x/");
      render(
        <LangProvider initial={lang}>
          <App getHash={() => link.slice(link.indexOf("#"))} clearHash={vi.fn()} />
        </LangProvider>,
      );
      const reason = readOnlyReason(lang);
      const note = await screen.findByRole("status", { name: reason });
      expect(note).toHaveClass("save-readonly");
      expect(note).toHaveAttribute("title", reason);
      expect(note.textContent).toBe(reason);
    });
  }
});

describe("save state", () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  it('shows "Saved on this device", then "Couldn\'t save" when the store fails', async () => {
    const store = okStore();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<App initial={newDesign("T")} store={store} />);
    expect(screen.getByRole("status")).toHaveTextContent("Saved on this device");

    const lib = screen.getByRole("complementary", { name: "Parts library" });
    await user.click(within(lib).getByRole("button", { name: /Arduino Uno R3/ }));
    expect(screen.getByRole("status")).toHaveTextContent("Saving");
    expect(store.saveDesign).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(450));
    expect(store.saveDesign).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toHaveTextContent("Saved on this device");

    store.saveDesign.mockReturnValue({ ok: false, message: "Storage is full." });
    await user.click(within(lib).getByRole("button", { name: /HC-SR04/ }));
    await act(() => vi.advanceTimersByTimeAsync(450));
    expect(screen.getByRole("status")).toHaveTextContent("Couldn't save");
    expect(screen.getByRole("status")).toHaveTextContent("Storage is full.");
  });
});

describe("top bar", () => {
  it("has a Vizio heading and an Export menu button", () => {
    render(<App initial={newDesign("T")} store={okStore()} />);
    expect(screen.getByRole("heading", { name: "Vizio" })).toBeInTheDocument();
    for (const name of ["Designs", "Share"]) {
      expect(screen.getByRole("button", { name })).not.toHaveAttribute("aria-disabled");
    }
    const exp = screen.getByRole("button", { name: "Export" });
    expect(exp).not.toHaveAttribute("aria-disabled");
    expect(exp).toHaveAttribute("aria-haspopup", "menu");
    expect(exp).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("region", { name: "Wiring diagram" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Pin table, parts list and power" })).toBeInTheDocument();
  });

  it("opens the Export menu, lists its items and closes on Escape", async () => {
    render(<App initial={newDesign("T")} store={okStore()} />);
    const exp = screen.getByRole("button", { name: "Export" });
    await userEvent.click(exp);
    expect(exp).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual([
      "Parts list (CSV)", "Pin table (CSV)", "Diagram (PNG)", "Diagram (SVG)", "Picture (PNG)", "Picture (SVG)", "Breadboard (PNG)", "Breadboard (SVG)", "KiCad schematic (.kicad_sch)", "Printable summary", "Design backup (JSON)", "Embed code (HTML)", "Pin setup code…",
    ]);
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Pin table (CSV)" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(exp).toHaveFocus();
  });

  it("renames the design on Enter", async () => {
    render(<App initial={newDesign("T")} store={okStore()} />);
    const input = screen.getByRole("textbox", { name: "Design name" });
    await userEvent.clear(input);
    await userEvent.type(input, "My robot{Enter}");
    expect(input).toHaveValue("My robot");
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(input).toHaveValue("T");
  });
});

describe("Export → Embed code", () => {
  it("copies an iframe of the design's embed view and says so", async () => {
    const user = userEvent.setup();
    render(<App initial={newDesign("My <car>")} store={okStore()} />);
    await user.click(screen.getByRole("button", { name: "Export" }));
    await user.click(screen.getByRole("menuitem", { name: "Embed code (HTML)" }));
    expect(await screen.findByText("Embed code copied. Paste it into your page's HTML.")).toBeInTheDocument();
    const code = await navigator.clipboard.readText();
    expect(code).toMatch(/^<iframe src="http:\/\/localhost[^"]*\/embed\.html#d=[^"]+" title="My &lt;car&gt;" /);
  });
});
