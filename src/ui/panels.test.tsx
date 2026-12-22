import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import App from "../App";
import { runChecks } from "../checks";
import { installTestPorts, removeTestPorts } from "../checks/testing";
import { addCable, addPart, addWire } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { obstacleCar } from "../examples/obstacleCar";
import { esp32DevkitC } from "../parts/defs/esp32-devkitc";
import { resolvePins, type PartDef } from "../parts/types";
import { describePin, SelectionCard } from "./SelectionCard";
import { pinTable } from "../tables/pinTable";
import { partsList } from "../tables/partsList";
import { powerBudget } from "../tables/powerBudget";
import { BottomPanel } from "./BottomPanel";
import { PowerBudget } from "./PowerBudget";
import type { SaveResult } from "../storage/store";

vi.mock("../tables/powerBudget", async (orig) => {
  const m = await orig<typeof import("../tables/powerBudget")>();
  return { ...m, powerBudget: vi.fn(m.powerBudget) };
});

const okStore = () => ({ saveDesign: vi.fn((): SaveResult => ({ ok: true })) });
const money = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);

/** A Uno with a motor wired straight to D4 (a problem) and a loose sensor (a to-do). */
function troubled(): { design: Design; wireId: string; motorId: string } {
  let d = newDesign("Troubled");
  const uno = addPart(d, "arduino-uno-r3", { x: 0, y: 0 });
  d = uno.design;
  const motor = addPart(d, "tt-gear-motor", { x: 400, y: 0 });
  d = motor.design;
  d = addPart(d, "hc-sr04", { x: 400, y: 300 }).design;
  d = addWire(d, { part: uno.partId!, pin: "d4" }, { part: motor.partId!, pin: "m1" }).design;
  return { design: d, wireId: d.wires[0].id, motorId: motor.partId! };
}

function setup(design: Design = obstacleCar()) {
  const r = render(<App initial={design} store={okStore()} />);
  return r;
}

describe("bottom panel", () => {
  it("pin table lists the example car rows", () => {
    const car = obstacleCar();
    setup(car);
    const panel = screen.getByRole("tabpanel", { name: "Pin table" });
    const rows = within(panel).getAllByRole("row");
    expect(rows).toHaveLength(pinTable(car).length + 1); // + header
    const first = pinTable(car)[0];
    expect(within(panel).getAllByText(first.from)[0]).toBeInTheDocument();
    expect(within(panel).getByText(/Free pins/)).toBeInTheDocument();
    expect(within(panel).getByText(/Free pins/).closest("p")).toHaveTextContent(/Arduino Uno R3: .*D3, D2/);
  });

  it("an empty design says no wires yet", () => {
    setup(newDesign("Empty"));
    expect(screen.getByText("No wires yet.")).toBeInTheDocument();
  });

  it("clicking a pin table row selects that wire", async () => {
    const car = obstacleCar();
    setup(car);
    const panel = screen.getByRole("tabpanel", { name: "Pin table" });
    await userEvent.click(within(panel).getAllByRole("row")[1]);
    expect(screen.getByRole("heading", { level: 2, name: /wire/i })).toBeInTheDocument();
  });

  it("arrow keys move focus across the tabs and Enter selects", async () => {
    setup();
    const tab = screen.getByRole("tab", { name: "Pin table" });
    tab.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Parts list" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "Pin table" })).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("tab", { name: "Parts list" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel", { name: "Parts list" })).toBeInTheDocument();
  });

  it("separator resizes by keyboard and remembers", async () => {
    localStorage.removeItem("vizio-maker-v1:panel-height");
    setup();
    const sep = screen.getByRole("separator");
    const before = Number(sep.getAttribute("aria-valuenow"));
    sep.focus();
    await userEvent.keyboard("{ArrowUp}");
    expect(Number(sep.getAttribute("aria-valuenow"))).toBe(before + 24);
    expect(localStorage.getItem("vizio-maker-v1:panel-height")).toBe(String(before + 24));
    for (let i = 0; i < 100; i++) await userEvent.keyboard("{ArrowDown}");
    expect(Number(sep.getAttribute("aria-valuenow"))).toBe(120);
  });

  it("price edit updates total and undo restores", async () => {
    const car = obstacleCar();
    setup(car);
    await userEvent.click(screen.getByRole("tab", { name: "Parts list" }));
    const input = screen.getByRole("textbox", { name: "Unit price for Arduino Uno R3" });
    const total = () => screen.getByRole("row", { name: /^Total \(approx\.\)/ }).textContent!;
    const t0 = total();
    await userEvent.clear(input);
    await userEvent.type(input, "100");
    await userEvent.tab();
    expect(total()).not.toBe(t0);
    expect(screen.getByText("edited")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(total()).toBe(t0);
    expect(screen.queryByText("edited")).toBeNull();
  });

  it("reset restores the catalog price", async () => {
    setup();
    await userEvent.click(screen.getByRole("tab", { name: "Parts list" }));
    const input = screen.getByRole("textbox", { name: "Unit price for Arduino Uno R3" });
    const original = (input as HTMLInputElement).value;
    await userEvent.clear(input);
    await userEvent.type(input, "99{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Reset price for Arduino Uno R3" }));
    expect((screen.getByRole("textbox", { name: "Unit price for Arduino Uno R3" }) as HTMLInputElement).value).toBe(
      original,
    );
  });

  // A72: Reset doesn't let the field's blur commit the typed draft first.
  it("reset over a typed draft is one step back to the committed price", async () => {
    setup();
    await userEvent.click(screen.getByRole("tab", { name: "Parts list" }));
    const field = () => screen.getByRole("textbox", { name: "Unit price for Arduino Uno R3" }) as HTMLInputElement;
    const original = field().value;
    await userEvent.clear(field());
    await userEvent.type(field(), "99{Enter}");
    await userEvent.clear(field());
    await userEvent.type(field(), "50");
    await userEvent.click(screen.getByRole("button", { name: "Reset price for Arduino Uno R3" }));
    expect(field().value).toBe(original);
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(field().value).toBe("99.00");
  });

  // A73: the separator lets go of the pointer when the drag ends.
  it("separator releases the pointer on release", () => {
    setup();
    const sep = screen.getByRole("separator");
    const release = vi.fn();
    Object.assign(sep, { setPointerCapture: vi.fn(), releasePointerCapture: release, hasPointerCapture: () => true });
    fireEvent.pointerDown(sep, { pointerId: 7, clientY: 300 });
    fireEvent.pointerUp(sep, { pointerId: 7, clientY: 280 });
    expect(release).toHaveBeenCalledWith(7);
  });

  it("invalid price shows error and keeps value", async () => {
    setup();
    await userEvent.click(screen.getByRole("tab", { name: "Parts list" }));
    const input = screen.getByRole("textbox", { name: "Unit price for Arduino Uno R3" }) as HTMLInputElement;
    const original = input.value;
    await userEvent.clear(input);
    await userEvent.type(input, "abc{Enter}");
    expect(screen.getByText("Enter a price between $0 and $10,000.")).toBeInTheDocument();
    expect(input.value).toBe(original);
    expect(input).toHaveAttribute("aria-describedby");
    expect(money(0)).toBe("$0.00");
  });

  it("escape reverts a price draft", async () => {
    setup();
    await userEvent.click(screen.getByRole("tab", { name: "Parts list" }));
    const input = screen.getByRole("textbox", { name: "Unit price for Arduino Uno R3" }) as HTMLInputElement;
    const original = input.value;
    await userEvent.type(input, "7{Escape}");
    expect(input.value).toBe(original);
    expect(screen.queryByText("edited")).toBeNull();
  });
});

describe("power tab", () => {
  const withWidth = (w: number, run: () => void | Promise<void>) => async () => {
    const old = window.innerWidth;
    window.innerWidth = w;
    try {
      await run();
    } finally {
      window.innerWidth = old;
    }
  };

  it("the Power tab lists the supply and its loads", withWidth(800, async () => {
    setup();
    await userEvent.click(screen.getByRole("tab", { name: "Power" }));
    const panel = screen.getByRole("tabpanel", { name: "Power" });
    const pack = within(panel).getByRole("region", { name: /pack/i });
    expect(within(pack).getByText(/Left motor/)).toBeInTheDocument();
    expect(within(pack).getByText(/Right motor/)).toBeInTheDocument();
    expect(within(pack).getByText(/Runs about/)).toBeInTheDocument();
  }));

  it("arrow keys move across the tabs, Console and 3D last", withWidth(800, async () => {
    setup();
    screen.getByRole("tab", { name: "Pin table" }).focus();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Power" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "Pin table" })).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{Home}{End}");
    expect(screen.getByRole("tab", { name: "3D" })).toHaveFocus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(screen.getByRole("tab", { name: "Console" })).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Pin table" })).toHaveFocus();
    await userEvent.keyboard(" ");
    expect(screen.getByRole("tab", { name: "Pin table" })).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{ArrowLeft}{ArrowLeft}{Enter}");
    expect(screen.getByRole("tab", { name: "Console" })).toHaveAttribute("aria-selected", "true");
  }));

  it("the empty state", withWidth(800, async () => {
    setup(newDesign("Empty"));
    await userEvent.click(screen.getByRole("tab", { name: "Power" }));
    expect(screen.getByText("Add a battery or power supply to see the power budget.")).toBeInTheDocument();
  }));

  it("a shared link shows the Power view", withWidth(800, async () => {
    render(<BottomPanel design={obstacleCar()} selection={null} readOnly currency="usd" onCurrency={() => {}} onSelect={() => {}} onApply={() => {}} />);
    await userEvent.click(screen.getByRole("tab", { name: "Power" }));
    expect(screen.getByRole("region", { name: /pack/i })).toBeInTheDocument();
  }));

  it("wide screens use tabs too", withWidth(1280, async () => {
    setup();
    expect(screen.getAllByRole("tab")).toHaveLength(5);
    await userEvent.click(screen.getByRole("tab", { name: "Power" }));
    const panel = screen.getByRole("tabpanel", { name: "Power" });
    expect(within(panel).getByRole("region", { name: /pack/i })).toBeInTheDocument();
  }));

  const fake = (estimate: boolean, extra: Partial<import("../tables/powerBudget").SupplyBlock> = {}) => ({
    supplies: ["a"],
    title: "Test pack",
    canGiveMa: 1000,
    canGiveEstimate: true,
    loads: [{ part: "m", label: "Motor", typicalMa: 100, peakMa: 200, estimate }],
    typicalMa: 100,
    steadyMa: 100,
    peakMa: 200,
    overPeak: false,
    shared: false,
    loopNote: false,
    estimate: true,
    ...extra,
  });

  it("stars show on loads and the total, with hidden text and a footnote", () => {
    vi.mocked(powerBudget).mockReturnValueOnce([fake(true)]);
    render(<PowerBudget design={newDesign("x")} />);
    const block = screen.getByRole("region", { name: "Test pack" });
    const total = within(block).getByRole("row", { name: /Total/ });
    expect(total.textContent).toContain("*");
    expect(within(total).getAllByText("(estimate)")).toHaveLength(2);
    expect(within(total).getAllByText("(estimate)")[0]).toHaveClass("sr-only");
    expect(within(block).getByText("* estimate")).toBeInTheDocument();
    expect(within(block).getByText("Can give about 1,000 mA.")).toBeInTheDocument();
  });

  it("no footnote when no star is on screen", () => {
    vi.mocked(powerBudget).mockReturnValueOnce([fake(false)]);
    render(<PowerBudget design={newDesign("x")} />);
    expect(screen.queryByText("* estimate")).toBeNull();
    expect(screen.queryByText("(estimate)")).toBeNull();
  });

  it("a block whose typical draw is over what it gives says so", () => {
    vi.mocked(powerBudget).mockReturnValueOnce([fake(false, { typicalMa: 1500, steadyMa: 1500, peakMa: 2000, overPeak: true })]);
    render(<PowerBudget design={newDesign("x")} />);
    expect(screen.getByText("Even at typical draw this needs more than the supply gives.")).toBeInTheDocument();
  });

  it("each block is named by its heading", () => {
    vi.mocked(powerBudget).mockReturnValueOnce([fake(false)]);
    render(<PowerBudget design={newDesign("x")} />);
    const block = screen.getByRole("region", { name: "Test pack" });
    expect(block).toHaveAttribute("aria-labelledby");
    expect(block).not.toHaveAttribute("aria-label");
  });

  it("the budget is computed once per design", () => {
    const design = obstacleCar();
    vi.mocked(powerBudget).mockClear();
    const { rerender } = render(<PowerBudget design={design} />);
    rerender(<PowerBudget design={design} />);
    rerender(<PowerBudget design={design} />);
    expect(powerBudget).toHaveBeenCalledTimes(1);
  });
});

describe("warnings", () => {
  it("badge counts problems and todos separately", () => {
    const { design } = troubled();
    const w = runChecks(design);
    const problems = w.filter((x) => x.severity === "problem").length;
    const todos = w.filter((x) => x.severity === "todo").length;
    expect(problems).toBeGreaterThan(0);
    expect(todos).toBeGreaterThan(0);
    setup(design);
    const badge = screen.getByRole("button", { name: /problem/ });
    expect(badge).toHaveTextContent(`${problems} problem${problems === 1 ? "" : "s"}`);
    expect(badge).toHaveTextContent(`${todos} to finish`);
  });

  it("badge is calm when there is nothing", () => {
    let d = newDesign("Quiet");
    d = addPart(d, "arduino-uno-r3", { x: 0, y: 0 }).design;
    const w = runChecks(d);
    setup(w.length ? newDesign("Empty") : d);
    expect(screen.getByRole("button", { name: /No problems/ })).toBeInTheDocument();
  });

  it("clicking a warning highlights its wire and selects it", async () => {
    const { design, wireId } = troubled();
    const { container } = setup(design);
    const badge = screen.getByRole("button", { name: /problem/ });
    expect(badge).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(badge);
    expect(badge).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByText("These checks catch common mistakes. They don't guarantee a design is safe."),
    ).toBeInTheDocument();
    const list = screen.getByRole("region", { name: "Warnings" });
    const item = within(list).getAllByRole("button").find((b) => /Fix:/.test(b.textContent ?? ""))!;
    await userEvent.click(item);
    expect(container.querySelector(`[data-wire="${wireId}"]`)).toHaveAttribute("data-highlighted", "true");
    expect(screen.getByRole("heading", { level: 2, name: "Power wire" })).toBeInTheDocument();
    expect(badge).toHaveAttribute("aria-expanded", "true");
    // Closing clears the highlight.
    await userEvent.click(badge);
    expect(container.querySelector(`[data-wire="${wireId}"]`)).not.toHaveAttribute("data-highlighted");
  });

  // A74: a labelled section is a region already; no explicit role.
  it("the open list is a labelled region without a redundant role", async () => {
    setup(troubled().design);
    await userEvent.click(screen.getByRole("button", { name: /problem/ }));
    const list = screen.getByRole("region", { name: "Warnings" });
    expect(list.tagName).toBe("SECTION");
    expect(list).not.toHaveAttribute("role");
  });

  it("escape closes the list and returns focus to the badge", async () => {
    setup(troubled().design);
    const badge = screen.getByRole("button", { name: /problem/ });
    await userEvent.click(badge);
    const item = within(screen.getByRole("region", { name: "Warnings" })).getAllByRole("button")[0];
    item.focus();
    await userEvent.keyboard("{Escape}");
    expect(badge).toHaveAttribute("aria-expanded", "false");
    expect(badge).toHaveFocus();
    act(() => {});
    fireEvent.keyDown(document.body, { key: "Escape" });
  });
});

describe("warnings on cables", () => {
  beforeAll(installTestPorts);
  afterAll(removeTestPorts);

  it("the pin table names a cable in its Type column", () => {
    const board = addPart(newDesign("Ribbon"), "test-board", { x: 0, y: 0 });
    const cam = addPart(board.design, "test-camera", { x: 400, y: 0 });
    const d = addCable(cam.design, { part: cam.partId!, port: "cam" }, { part: board.partId!, port: "cam1" }).design;
    setup(d);
    const panel = screen.getByRole("tabpanel", { name: "Pin table" });
    const [, row] = within(panel).getAllByRole("row");
    expect(within(row).getAllByRole("cell").map((c) => c.textContent)).toEqual([
      "Test camera Camera ribbon",
      "Test board CAM 1",
      "Test csi-15 cable",
    ]);
  });

  it("a warning on a cable's net highlights the cable and selects it on click", async () => {
    // A 15-pin camera ribbon in a 22-pin socket: the plug doesn't fit.
    let d = newDesign("Ribbon");
    const board = addPart(d, "test-board", { x: 0, y: 0 });
    const cam = addPart(board.design, "test-camera", { x: 400, y: 0 });
    const c = addCable(cam.design, { part: board.partId!, port: "cam0" }, { part: cam.partId!, port: "cam" });
    d = c.design;
    const warning = runChecks(d).find((w) => w.wires[0] === c.cableId)!;
    expect(warning).toBeDefined();
    const { container } = setup(d);
    const cable = () => container.querySelector(`[data-cable="${c.cableId}"]`)!;
    expect(cable()).toHaveAttribute("data-warning", "true");
    expect(cable()).not.toHaveAttribute("data-highlighted");
    await userEvent.click(screen.getByRole("button", { name: /problem/ }));
    const list = screen.getByRole("region", { name: "Warnings" });
    await userEvent.click(within(list).getByText(warning.what).closest("button")!);
    expect(cable()).toHaveAttribute("data-highlighted", "true");
    expect(cable()).toHaveAttribute("data-selected", "true");
  });
});

describe("pin card serial", () => {
  const pin = (part: { pins: unknown }, label: string) =>
    resolvePins(part as PartDef, {}).find((p) => p.label === label)!;

  it("routable serial shows as any pin, fixed UART0 does not", () => {
    expect(describePin(pin(esp32DevkitC, "IO18"))).toContain("serial TX/RX (any pin)");
    expect(describePin(pin(esp32DevkitC, "IO35"))).toContain("serial RX (any pin)");
    const uart0 = describePin(resolvePins(esp32DevkitC, {}).find((p) => p.id === "gpio1")!);
    expect(uart0).toContain("serial TX");
    expect(uart0).not.toContain("any pin");
  });
});

describe("number setting label", () => {
  it("shows the unit once for a 2S LiPo's capacity", () => {
    const a = addPart(newDesign("Lipo"), "lipo-2s", { x: 0, y: 0 });
    render(
      <SelectionCard design={a.design} selection={{ kind: "part", id: a.partId! }} readOnly={false} onApply={vi.fn()} onSelect={vi.fn()} />,
    );
    expect(screen.getByRole("spinbutton", { name: "Capacity (mAh)" })).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("(mAh) (mAh)");
  });
});

describe("card for a broken cable", () => {
  beforeAll(installTestPorts);
  afterAll(removeTestPorts);
  it("says the other end is gone and deletes through the command", async () => {
    let d = newDesign("Broken");
    const a = addPart(d, "test-supply", { x: 0, y: 0 });
    const b = addPart(a.design, "test-load", { x: 400, y: 0 });
    d = { ...b.design, cables: [{ id: "c1", a: { part: a.partId!, port: "usb" }, b: { part: "gone", port: "usb" } }] };
    const onApply = vi.fn();
    const onSelect = vi.fn();
    render(
      <SelectionCard design={d} selection={{ kind: "cable", id: "c1" }} readOnly={false} onApply={onApply} onSelect={onSelect} />,
    );
    expect(screen.getByText("This cable's other end is gone.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(onApply.mock.calls[0][0].cables).toEqual([]);
  });
});

describe("parts list currency and buy links", () => {
  const cny = (n: number) => new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY", maximumFractionDigits: 0 }).format(n);
  const KEY = "vizio-maker-v1:currency";
  const open = async (design: Design = obstacleCar()) => {
    const r = setup(design);
    await userEvent.click(screen.getByRole("tab", { name: "Parts list" }));
    return r;
  };
  const withWidth = async (run: () => Promise<void>) => {
    const old = window.innerWidth;
    window.innerWidth = 800;
    try {
      await run();
    } finally {
      window.innerWidth = old;
      localStorage.removeItem(KEY);
      vi.restoreAllMocks();
    }
  };

  it("the switch changes every unit, line and total price", () =>
    withWidth(async () => {
      localStorage.removeItem(KEY);
      await open();
      const car = obstacleCar();
      const usd = partsList(car, "usd");
      const yuan = partsList(car, "cny");
      const panel = screen.getByRole("tabpanel", { name: "Parts list" });
      expect(within(panel).getByRole("button", { name: "USD" })).toHaveAttribute("aria-pressed", "true");
      expect(within(panel).getByText(money(usd.total))).toBeInTheDocument();
      await userEvent.click(within(panel).getByRole("button", { name: "¥ RMB" }));
      expect(within(panel).getByRole("button", { name: "¥ RMB" })).toHaveAttribute("aria-pressed", "true");
      const rows = within(panel).getAllByRole("row").slice(1, -1);
      expect(rows).toHaveLength(yuan.rows.length);
      yuan.rows.forEach((r, i) => {
        expect(rows[i]).toHaveTextContent(cny(r.line));
        const input = within(rows[i]).getByRole("textbox") as HTMLInputElement;
        expect(input.value).toBe(String(r.unit));
        expect(rows[i]).not.toHaveTextContent("$");
      });
      expect(within(panel).getByText(cny(yuan.total))).toBeInTheDocument();
      expect(localStorage.getItem(KEY)).toBe("cny");
    }));

  it("the choice survives a remount", () =>
    withWidth(async () => {
      localStorage.removeItem(KEY);
      const { unmount } = await open();
      await userEvent.click(screen.getByRole("button", { name: "¥ RMB" }));
      unmount();
      await open();
      expect(screen.getByRole("button", { name: "¥ RMB" })).toHaveAttribute("aria-pressed", "true");
    }));

  it("starts in RMB for a Chinese browser when nothing is stored", () =>
    withWidth(async () => {
      localStorage.removeItem(KEY);
      vi.spyOn(navigator, "language", "get").mockReturnValue("zh-CN");
      await open();
      expect(screen.getByRole("button", { name: "¥ RMB" })).toHaveAttribute("aria-pressed", "true");
    }));

  it("still switches when storage throws", () =>
    withWidth(async () => {
      vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
        throw new Error("blocked");
      });
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new Error("blocked");
      });
      await open();
      await userEvent.click(screen.getByRole("button", { name: "¥ RMB" }));
      expect(screen.getByRole("button", { name: "¥ RMB" })).toHaveAttribute("aria-pressed", "true");
      await userEvent.click(screen.getByRole("button", { name: "USD" }));
      expect(screen.getByRole("button", { name: "USD" })).toHaveAttribute("aria-pressed", "true");
    }));

  it("each paid part has a safe Buy link and a $0 cable has none", () =>
    withWidth(async () => {
      localStorage.removeItem(KEY);
      // The bundled 12 V supply is free in the catalog, so its row has no link.
      const design = addPart(obstacleCar(), "dc-power-supply-12v", { x: 0, y: 900 }).design;
      await open(design);
      const { rows } = partsList(design, "usd");
      const panel = screen.getByRole("tabpanel", { name: "Parts list" });
      const trs = within(panel).getAllByRole("row").slice(1, -1);
      let free = 0;
      rows.forEach((r, i) => {
        const links = within(trs[i]).queryAllByRole("link");
        if (!r.buy) {
          expect(links).toHaveLength(0);
          if (r.unit === 0) free++;
          return;
        }
        expect(links).toHaveLength(1);
        const a = links[0];
        expect(a).toHaveTextContent("Buy");
        expect(a).toHaveAttribute("href", r.buy.url);
        expect(a).toHaveAttribute("target", "_blank");
        expect(a).toHaveAttribute("rel", "noopener noreferrer");
        expect(a).toHaveAttribute("title", "JD may ask you to sign in first.");
        expect(a).toHaveAccessibleName(`Buy ${r.name} on ${r.buy.shop} (opens in a new tab)`);
      });
      expect(rows.some((r) => r.buy)).toBe(true);
      expect(free).toBeGreaterThan(0);
    }));

  it("stars the total when any price is an estimate, in ¥ only", () =>
    withWidth(async () => {
      localStorage.removeItem(KEY);
      render(
        <BottomPanel design={obstacleCar()} selection={null} readOnly currency="cny" onCurrency={() => {}} onSelect={() => {}} onApply={() => {}} />,
      );
      await userEvent.click(screen.getByRole("tab", { name: "Parts list" }));
      const panel = screen.getByRole("tabpanel", { name: "Parts list" });
      expect(partsList(obstacleCar(), "cny").estimate).toBe(true);
      expect(panel.querySelector("td.total")).toHaveTextContent(/\*/);
    }));

  it("typing a whole-yuan price stores a ¥ override and leaves USD prices alone", () =>
    withWidth(async () => {
      localStorage.removeItem(KEY);
      const car = obstacleCar();
      const onApply = vi.fn();
      render(<BottomPanel design={car} selection={null} readOnly={false} currency="cny" onCurrency={() => {}} onSelect={() => {}} onApply={onApply} />);
      await userEvent.click(screen.getByRole("tab", { name: "Parts list" }));
      const input = screen.getByRole("textbox", { name: "Unit price for Arduino Uno R3" });
      await userEvent.clear(input);
      await userEvent.type(input, "85");
      await userEvent.tab();
      expect(onApply).toHaveBeenCalledTimes(1);
      const next = onApply.mock.calls[0][0] as Design;
      expect(next.pricesCny?.["arduino-uno-r3"]).toBe(85);
      expect(next.prices).toEqual(car.prices);
    }));

  it("a fractional ¥ price shows the ¥ range error", () =>
    withWidth(async () => {
      localStorage.removeItem(KEY);
      const onApply = vi.fn();
      render(<BottomPanel design={obstacleCar()} selection={null} readOnly={false} currency="cny" onCurrency={() => {}} onSelect={() => {}} onApply={onApply} />);
      await userEvent.click(screen.getByRole("tab", { name: "Parts list" }));
      const input = screen.getByRole("textbox", { name: "Unit price for Arduino Uno R3" });
      await userEvent.clear(input);
      await userEvent.type(input, "85.5");
      await userEvent.tab();
      expect(screen.getByText("Enter a price between ¥0 and ¥100,000.")).toBeInTheDocument();
      expect(onApply).not.toHaveBeenCalled();
    }));

  it("a draft left in the field when clicking USD is committed as ¥", () =>
    withWidth(async () => {
      localStorage.setItem(KEY, "cny");
      const car = obstacleCar();
      const usdBefore = partsList(car, "usd").rows.find((r) => r.type === "arduino-uno-r3")!.unit;
      setup(car);
      await userEvent.click(screen.getByRole("tab", { name: "Parts list" }));
      const input = screen.getByRole("textbox", { name: "Unit price for Arduino Uno R3" });
      await userEvent.clear(input);
      await userEvent.type(input, "85");
      await userEvent.click(screen.getByRole("button", { name: "USD" }));
      expect((screen.getByRole("textbox", { name: "Unit price for Arduino Uno R3" }) as HTMLInputElement).value).toBe(usdBefore.toFixed(2));
      await userEvent.click(screen.getByRole("button", { name: "¥ RMB" }));
      expect((screen.getByRole("textbox", { name: "Unit price for Arduino Uno R3" }) as HTMLInputElement).value).toBe("85");
    }));

  it("stars a line total when its price is an estimate", () =>
    withWidth(async () => {
      localStorage.removeItem(KEY);
      render(
        <BottomPanel design={obstacleCar()} selection={null} readOnly currency="cny" onCurrency={() => {}} onSelect={() => {}} onApply={() => {}} />,
      );
      await userEvent.click(screen.getByRole("tab", { name: "Parts list" }));
      const panel = screen.getByRole("tabpanel", { name: "Parts list" });
      const { rows } = partsList(obstacleCar(), "cny");
      const trs = within(panel).getAllByRole("row").slice(1, -1);
      const i = rows.findIndex((r) => r.estimate && r.line > 0);
      expect(i).toBeGreaterThanOrEqual(0);
      const lineCell = trs[i].querySelectorAll("td")[2];
      expect(lineCell).toHaveTextContent(/\*/);
    }));

  it("a read-only panel shows the switch and links but no price inputs", () =>
    withWidth(async () => {
      localStorage.removeItem(KEY);
      render(
        <BottomPanel design={obstacleCar()} selection={null} readOnly currency="cny" onCurrency={() => {}} onSelect={() => {}} onApply={() => {}} />,
      );
      await userEvent.click(screen.getByRole("tab", { name: "Parts list" }));
      const panel = screen.getByRole("tabpanel", { name: "Parts list" });
      expect(within(panel).getByRole("group", { name: "Currency" })).toBeInTheDocument();
      expect(within(panel).queryAllByRole("textbox")).toHaveLength(0);
      expect(within(panel).getAllByRole("link", { name: /^Buy .* \(opens in a new tab\)$/ }).length).toBeGreaterThan(0);
    }));
});
