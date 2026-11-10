import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { fitTo as realFitTo, panBy as realPanBy } from "./viewport";
import { getPart } from "../parts/catalog";
import { defaultSettings, resolvePins } from "../parts/types";

vi.mock("./viewport", async (orig) => {
  const m = await orig<typeof import("./viewport")>();
  return { ...m, fitTo: vi.fn(m.fitTo), panBy: vi.fn(m.panBy) };
});
const fitTo = vi.mocked(realFitTo);
const panBy = vi.mocked(realPanBy);

const noHash = { getHash: () => "", clearHash: vi.fn() };
const BOARD = getPart("arduino-uno-r3")!;
const SENSOR = getPart("hc-sr04")!;
const label = (def: typeof BOARD, id: string) =>
  resolvePins(def, defaultSettings(def)).find((p) => p.id === id)!.label;
const pin = (def: typeof BOARD, id: string) =>
  screen.getAllByRole("button", {
    name: `${def.name}, pin ${label(def, id)}`,
  })[0]!;
const card = () => screen.getByRole("region", { name: "Tutorial" });
const click = (name: string | RegExp) =>
  userEvent.click(screen.getByRole("button", { name }));
const setWidth = (w: number) => {
  Object.defineProperty(window, "innerWidth", {
    value: w,
    configurable: true,
    writable: true,
  });
  act(() => {
    window.dispatchEvent(new Event("resize"));
  });
};
const ring = () =>
  document.querySelector("[data-tour-ring]") as HTMLElement | null;

async function openParts() {
  await click("Parts");
}
async function addPart(name: string) {
  await openParts();
  await userEvent.click(
    within(
      screen.getByRole("complementary", { name: "Parts library" }),
    ).getByRole("button", { name }),
  );
}
async function wire(a: [typeof BOARD, string], b: [typeof BOARD, string]) {
  const user = userEvent.setup();
  act(() => pin(a[0], a[1]).focus());
  await user.keyboard("{Enter}");
  act(() => pin(b[0], b[1]).focus());
  await user.keyboard(" ");
}
async function startTutorial() {
  render(<App {...noHash} />);
  await click("Start");
}
async function toStep3() {
  await startTutorial();
  await addPart(BOARD.name);
  await addPart(SENSOR.name);
}
async function toStep6() {
  await toStep3();
  await wire([SENSOR, "vcc"], [BOARD, "5v"]);
  await wire([SENSOR, "trig"], [BOARD, "d9"]);
  await wire([SENSOR, "echo"], [BOARD, "d10"]);
  await wire([SENSOR, "gnd"], [BOARD, "gnd1"]);
}

const rect = (l: number, t: number, w: number, h: number) =>
  ({
    left: l,
    top: t,
    width: w,
    height: h,
    right: l + w,
    bottom: t + h,
    x: l,
    y: t,
    toJSON() {},
  }) as DOMRect;

const realWidth = window.innerWidth;
beforeEach(() => {
  localStorage.clear();
  setWidth(1280);
});
afterEach(() => {
  vi.restoreAllMocks();
  setWidth(realWidth);
});

describe("tutorial pointing", () => {
  it("rings the Parts button, then the tile once the drawer opens", async () => {
    await startTutorial();
    const parts = screen.getByRole("button", { name: "Parts" });
    expect(parts).toHaveAttribute("data-tour", "parts");
    vi.spyOn(parts, "getBoundingClientRect").mockReturnValue(
      rect(10, 10, 80, 30),
    );
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(ring()).toHaveStyle({ left: "10px", top: "10px" });
    await openParts();
    const tile = document.querySelector(
      `[data-part-type="${BOARD.id}"]`,
    ) as HTMLElement;
    expect(tile).toBeTruthy();
    vi.spyOn(tile, "getBoundingClientRect").mockReturnValue(
      rect(20, 200, 150, 60),
    );
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(ring()).toHaveStyle({ left: "20px", top: "200px" });
  });

  it("rings both pins at step 3 in the SVG", async () => {
    await toStep3();
    expect(card()).toHaveTextContent("Step 3 of 6");
    const rings = Array.from(document.querySelectorAll("svg [data-tour-pin]"));
    expect(rings).toHaveLength(2);
    const ids = rings
      .map((r) => r.getAttribute("data-tour-pin")!.split(":")[1])
      .sort();
    expect(ids).toEqual(["5v", "vcc"]);
    expect(rings[0]!.closest("[data-viewport]")).toBeTruthy();
  });

  it("rings the Pin table panel while its tab shows, the tab while another does", async () => {
    setWidth(1280);
    await toStep6();
    expect(card()).toHaveTextContent("Step 6 of 6");
    const section = document.querySelector(
      '[data-tour="pin-table"]',
    ) as HTMLElement;
    expect(section).toHaveAttribute("role", "tabpanel");
    vi.spyOn(section, "getBoundingClientRect").mockReturnValue(
      rect(300, 600, 200, 100),
    );
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(ring()).toHaveStyle({ left: "300px", top: "600px" });
    await userEvent.click(screen.getByRole("tab", { name: "Power" }));
    const tab = screen.getByRole("tab", { name: "Pin table" });
    expect(tab).toHaveAttribute("data-tour", "pin-table-tab");
    vi.spyOn(tab, "getBoundingClientRect").mockReturnValue(rect(5, 500, 90, 30));
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(ring()).toHaveStyle({ left: "5px", top: "500px" });
  });

  it("docks at 700 px", async () => {
    setWidth(700);
    await startTutorial();
    expect(card()).toHaveClass("is-docked");
    setWidth(1280);
    expect(card()).not.toHaveClass("is-docked");
  });

  it("announces each new step once", async () => {
    await startTutorial();
    const live = () =>
      card().querySelector("[data-tour-announce]") as HTMLElement;
    expect(live()).toHaveAttribute("aria-live", "polite");
    const first = card().querySelector(".tutorial-title")!.textContent;
    expect(live()).toHaveTextContent(first!);
    await addPart(BOARD.name);
    const second = card().querySelector(".tutorial-title")!.textContent;
    expect(second).not.toBe(first);
    expect(live()).toHaveTextContent(second!);
    expect(card().querySelectorAll("[data-tour-announce]")).toHaveLength(1);
    expect(live().textContent).toBe(second);
  });

  it("rings ignore pointer events", async () => {
    await toStep3();
    const pinRing = document.querySelector("[data-tour-pin]") as SVGElement;
    expect(pinRing.getAttribute("pointer-events")).toBe("none");
  });

  it("step 5: the card beside the warnings panel keeps off the GND pins", async () => {
    await toStep3();
    await wire([SENSOR, "vcc"], [BOARD, "5v"]);
    await wire([SENSOR, "trig"], [BOARD, "d9"]);
    await wire([SENSOR, "echo"], [BOARD, "d10"]);
    expect(card()).toHaveTextContent("Step 5 of 6");
    const warnings = document.querySelector('[data-tour="warnings"]') as HTMLElement;
    expect(warnings).toBeTruthy();
    vi.spyOn(warnings, "getBoundingClientRect").mockReturnValue(rect(100, 100, 50, 30));
    // Where the card would first go (right of the panel): put a GND pin there.
    for (const el of document.querySelectorAll('[data-pin$=":gnd"]'))
      vi.spyOn(el, "getBoundingClientRect").mockReturnValue(rect(170, 110, 10, 10));
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    const c = card();
    const left = parseFloat(c.style.left);
    const top = parseFloat(c.style.top);
    // Default card size in jsdom is 320x180; it must not cover (170..180, 110..120).
    const covers = left < 180 && 170 < left + 320 && top < 120 && 110 < top + 180;
    expect(covers).toBe(false);
  });

  it("the HTML ring ignores pointer events", async () => {
    await startTutorial();
    vi.spyOn(
      screen.getByRole("button", { name: "Parts" }),
      "getBoundingClientRect",
    ).mockReturnValue(rect(10, 10, 80, 30));
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(ring()!.style.pointerEvents).toBe("none");
  });

  it("Escape still cancels a pending wire while the card is open", async () => {
    await toStep3();
    const user = userEvent.setup();
    act(() => pin(SENSOR, "vcc").focus());
    await user.keyboard("{Enter}");
    expect(screen.getByText(/Choose the other/)).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByText(/Wire cancelled/)).toBeInTheDocument();
    expect(card()).toBeInTheDocument();
  });

  it("fit runs once when a target pin is off-screen", async () => {
    await startTutorial();
    await addPart(BOARD.name);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        if (this.matches("[data-pin]")) return rect(2000, 2000, 10, 10);
        if (this.matches("section.diagram")) return rect(0, 0, 800, 600);
        return rect(0, 0, 0, 0);
      },
    );
    const before = fitTo.mock.calls.length;
    await addPart(SENSOR.name); // step 3 starts: its pins are outside the diagram
    expect(card()).toHaveTextContent("Step 3 of 6");
    expect(fitTo.mock.calls.length - before).toBe(1);
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(fitTo.mock.calls.length - before).toBe(1);
  });

  it("pans a step's pins up from under the docked card", async () => {
    setWidth(700);
    await startTutorial();
    await addPart(BOARD.name);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        // The pins sit inside the diagram, but low: under the docked card.
        if (this.matches("[data-pin]")) return rect(300, 540, 10, 10);
        if (this.matches("section.diagram")) return rect(0, 0, 700, 600);
        if (this.matches(".tutorial-card")) return rect(0, 450, 700, 200);
        return rect(0, 0, 0, 0);
      },
    );
    const fits = fitTo.mock.calls.length;
    const pans = panBy.mock.calls.length;
    await addPart(SENSOR.name); // step 3 starts with its pins covered
    expect(card()).toHaveTextContent("Step 3 of 6");
    expect(fitTo.mock.calls.length - fits).toBe(0); // they're on screen: no fit
    const moved = panBy.mock.calls.slice(pans);
    expect(moved).toHaveLength(1);
    const [, dx, dy] = moved[0]!;
    expect(dx).toBe(0);
    // The pins' bottom (550) ends above the card's top (450).
    expect(550 + dy).toBeLessThanOrEqual(450);
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(panBy.mock.calls.length - pans).toBe(1); // once per step
  });

  it("leaves the view alone when the step's pins are clear of the docked card", async () => {
    setWidth(700);
    await startTutorial();
    await addPart(BOARD.name);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        if (this.matches("[data-pin]")) return rect(300, 200, 10, 10);
        if (this.matches("section.diagram")) return rect(0, 0, 700, 600);
        if (this.matches(".tutorial-card")) return rect(0, 450, 700, 200);
        return rect(0, 0, 0, 0);
      },
    );
    const pans = panBy.mock.calls.length;
    await addPart(SENSOR.name);
    expect(card()).toHaveTextContent("Step 3 of 6");
    expect(panBy.mock.calls.length - pans).toBe(0);
  });

  it("rings the tile when the Parts button is not displayed, and says so", async () => {
    await startTutorial();
    const parts = screen.getByRole("button", { name: "Parts" });
    parts.style.display = "none";
    const tile = document.querySelector(
      `[data-part-type="${BOARD.id}"]`,
    ) as HTMLElement;
    vi.spyOn(tile, "getBoundingClientRect").mockReturnValue(
      rect(20, 200, 150, 60),
    );
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(ring()).toHaveStyle({ left: "20px", top: "200px" });
    expect(card()).toHaveTextContent(
      `Add an ${BOARD.name} from the parts library.`,
    );
  });

  it("re-measures the tile ring after the drawer finishes sliding", async () => {
    setWidth(700);
    await startTutorial();
    const tile = document.querySelector(
      `[data-part-type="${BOARD.id}"]`,
    ) as HTMLElement;
    const at = vi
      .spyOn(tile, "getBoundingClientRect")
      .mockReturnValue(rect(-292, 200, 150, 60));
    await openParts();
    expect(ring()).toHaveStyle({ left: "-292px" });
    at.mockReturnValue(rect(8, 200, 150, 60));
    act(() => {
      fireEvent.transitionEnd(document.querySelector(".library")!);
    });
    expect(ring()).toHaveStyle({ left: "8px" });
  });

  it("re-measures after a timeout when no transition runs", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      setWidth(700);
      await startTutorial();
      const tile = document.querySelector(
        `[data-part-type="${BOARD.id}"]`,
      ) as HTMLElement;
      const at = vi
        .spyOn(tile, "getBoundingClientRect")
        .mockReturnValue(rect(-292, 200, 150, 60));
      await openParts();
      at.mockReturnValue(rect(8, 200, 150, 60));
      await act(async () => {
        vi.advanceTimersByTime(400);
      });
      expect(ring()).toHaveStyle({ left: "8px" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("the finish card has Finish and no Skip", async () => {
    await toStep6();
    await click("Next");
    expect(screen.getByRole("button", { name: "Finish" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Skip tutorial" })).toBeNull();
  });

  it("docked with the drawer open, the card sits right of the drawer, or behind it when too narrow", async () => {
    setWidth(700);
    await startTutorial();
    const drawer = () => document.querySelector(".library") as HTMLElement;
    const spy = vi
      .spyOn(drawer(), "getBoundingClientRect")
      .mockReturnValue(rect(0, 0, 300, 600));
    await openParts();
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(card()).toHaveClass("is-docked");
    expect(card().style.left).toBe("316px");
    expect(card()).not.toHaveClass("is-behind");
    spy.mockReturnValue(rect(0, 0, 500, 600));
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(card()).toHaveClass("is-behind");
    expect(card().style.left).toBe("");
  });
});
