import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { newDesign } from "../design/schema";
import { obstacleCar } from "../examples/obstacleCar";
import { getPart } from "../parts/catalog";
import { defaultSettings, resolvePins } from "../parts/types";
import { encodeShare } from "../share/share";
import { listDesigns, loadDesign, saveDesign, setLastOpened } from "../storage/store";
import { TUTORIAL_KEY, readTutorial } from "../tutorial/memory";
import { UNSAVED_OPEN_MESSAGE } from "./useDesign";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

const noHash = { getHash: () => "", clearHash: vi.fn() };
const BOARD = getPart("arduino-uno-r3")!;
const SENSOR = getPart("hc-sr04")!;
const label = (def: typeof BOARD, id: string) => resolvePins(def, defaultSettings(def)).find((p) => p.id === id)!.label;
const pin = (def: typeof BOARD, id: string) =>
  screen.getAllByRole("button", { name: `${def.name}, pin ${label(def, id)}` })[0]!;

const card = () => screen.queryByRole("region", { name: "Tutorial" });
const click = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));

async function addPart(name: string) {
  await click("Parts");
  await userEvent.click(within(screen.getByRole("complementary", { name: "Parts library" })).getByRole("button", { name }));
}

async function wire(a: [typeof BOARD, string], b: [typeof BOARD, string]) {
  const user = userEvent.setup();
  act(() => pin(a[0], a[1]).focus());
  await user.keyboard("{Enter}");
  act(() => pin(b[0], b[1]).focus());
  await user.keyboard(" ");
}

/** Seeds a normal returning start: one stored design, which is the last opened. */
function seedDesign() {
  const car = obstacleCar();
  saveDesign(car);
  setLastOpened(car.id);
  return car;
}

async function startFromOffer() {
  await click("Start");
}

describe("tutorial offer", () => {
  it("offer on a normal start, not after No thanks", async () => {
    const { unmount } = render(<App {...noHash} />);
    expect(card()).toHaveTextContent("New to Vizio? Build your first wiring in about 2 minutes.");
    await click("No thanks");
    expect(card()).toBeNull();
    expect(readTutorial().answer).toBe("dismissed");
    unmount();
    render(<App {...noHash} />);
    expect(card()).toBeNull();
  });

  it("the close button counts as No thanks", async () => {
    render(<App {...noHash} />);
    await click("Close");
    expect(readTutorial().answer).toBe("dismissed");
    expect(card()).toBeNull();
  });

  it("Start answers the offer", async () => {
    const { unmount } = render(<App {...noHash} />);
    await startFromOffer();
    expect(card()).toHaveTextContent("Step 1 of 6");
    await click("Designs");
    await userEvent.click(within(screen.getByRole("dialog", { name: "Designs" })).getByRole("button", { name: "Open Obstacle-avoiding car" }));
    expect(card()).toBeNull();
    unmount();
    render(<App {...noHash} />);
    expect(card()).toBeNull();
  });

  it("no offer or card on a share link", async () => {
    const url = await encodeShare(obstacleCar(), "http://x/");
    const hash = url.slice(url.indexOf("#"));
    render(<App getHash={() => hash} clearHash={vi.fn()} />);
    await screen.findByRole("button", { name: "Make my own copy" });
    expect(card()).toBeNull();
  });

  it("a share link opened while the offer is up removes the offer", async () => {
    seedDesign();
    let hash = "";
    render(<App getHash={() => hash} clearHash={vi.fn()} setHash={vi.fn()} />);
    expect(card()).not.toBeNull();
    const url = await encodeShare(obstacleCar(), "http://x/");
    hash = url.slice(url.indexOf("#"));
    act(() => {
      window.dispatchEvent(new Event("hashchange"));
    });
    await screen.findByRole("button", { name: "Make my own copy" });
    expect(card()).toBeNull();
  });

  it("StrictMode boot offers once and writes nothing", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    render(
      <StrictMode>
        <App {...noHash} />
      </StrictMode>,
    );
    expect(screen.getAllByRole("region", { name: "Tutorial" })).toHaveLength(1);
    expect(setItem.mock.calls.filter(([k]) => k === TUTORIAL_KEY)).toHaveLength(0);
    expect(localStorage.getItem(TUTORIAL_KEY)).toBeNull();
  });

  it("survives storage that throws", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    render(<App {...noHash} store={{ listDesigns: () => [], loadDesign: () => null, lastOpenedId: () => null, setLastOpened: () => {}, saveDesign: () => ({ ok: false, message: "Couldn't save: storage is full." }) }} />);
    expect(card()).toHaveTextContent("New to Vizio?");
    await startFromOffer();
    expect(card()).toHaveTextContent("Couldn't save: storage is full.");
  });
});

describe("tutorial run", () => {
  it("Start makes My first robot and leaves the example untouched", async () => {
    const car = seedDesign();
    const before = loadDesign(car.id)!;
    render(<App {...noHash} />);
    await startFromOffer();
    expect(screen.getByLabelText("Design name")).toHaveValue("My first robot");
    expect(screen.queryAllByRole("button", { name: /select part/ })).toHaveLength(0);
    expect(card()).toHaveTextContent("Step 1 of 6");
    expect(card()).toHaveFocus();
    const after = loadDesign(car.id)!;
    expect(after.updatedAt).toBe(before.updatedAt);
    expect(after.wires).toEqual(before.wires);
    expect(listDesigns()).toHaveLength(2);
    expect(readTutorial().answer).toBe("started");
    expect(readTutorial().running).toBeTruthy();
  });

  async function walkToStep(n: 6) {
    await addPart(BOARD.name);
    expect(card()).toHaveTextContent("Step 2 of 6");
    await addPart(SENSOR.name);
    expect(card()).toHaveTextContent("Step 3 of 6");
    await wire([SENSOR, "vcc"], [BOARD, "5v"]);
    expect(card()).toHaveTextContent("Step 4 of 6");
    await wire([SENSOR, "trig"], [BOARD, "d9"]);
    await wire([SENSOR, "echo"], [BOARD, "d10"]);
    expect(card()).toHaveTextContent("Step 5 of 6");
    await wire([SENSOR, "gnd"], [BOARD, "gnd1"]);
    expect(card()).toHaveTextContent(`Step ${n} of 6`);
  }

  it("walks to done", async () => {
    seedDesign();
    render(<App {...noHash} />);
    await startFromOffer();
    await walkToStep(6);
    await click("Next");
    expect(card()).not.toHaveTextContent(/Step \d of 6/);
    await click("Finish");
    expect(card()).toBeNull();
    expect(readTutorial()).toEqual({ answer: "finished", done: ["first-wiring"] });
    expect(screen.getByRole("button", { name: "Tutorial" })).toHaveFocus();
  });

  it("Skip returns focus to the Tutorial button", async () => {
    seedDesign();
    render(<App {...noHash} />);
    await startFromOffer();
    await click("Skip tutorial");
    expect(card()).toBeNull();
    expect(screen.getByRole("button", { name: "Tutorial" })).toHaveFocus();
  });

  it("reload resumes", async () => {
    seedDesign();
    const { unmount } = render(<App {...noHash} />);
    await startFromOffer();
    await addPart(BOARD.name);
    await addPart(SENSOR.name);
    await wire([SENSOR, "vcc"], [BOARD, "5v"]);
    expect(card()).toHaveTextContent("Step 4 of 6");
    unmount();
    render(<App {...noHash} />);
    expect(card()).toHaveTextContent("Step 4 of 6");
    expect(card()).not.toHaveFocus();
    expect(screen.queryByText(/New to Vizio/)).toBeNull();
  });

  it("opening another design ends it quietly", async () => {
    seedDesign();
    render(<App {...noHash} />);
    await startFromOffer();
    const before = readTutorial();
    expect(before.running).toBeTruthy();
    await click("Designs");
    await userEvent.click(within(screen.getByRole("dialog", { name: "Designs" })).getByRole("button", { name: "Open Obstacle-avoiding car" }));
    expect(card()).toBeNull();
    expect(readTutorial()).toEqual({ answer: "started" });
  });

  it("share link mid-tutorial ends it", async () => {
    seedDesign();
    let hash = "";
    render(<App getHash={() => hash} clearHash={vi.fn()} setHash={vi.fn()} />);
    await startFromOffer();
    const url = await encodeShare(obstacleCar(), "http://x/");
    hash = url.slice(url.indexOf("#"));
    act(() => {
      window.dispatchEvent(new Event("hashchange"));
    });
    await screen.findByRole("button", { name: "Make my own copy" });
    expect(card()).toBeNull();
    // The card goes with the render; the record is cleared in an effect just after it.
    await waitFor(() => expect(readTutorial().running).toBeUndefined());
    expect(readTutorial().answer).toBe("started");
  });

  it("Help while running focuses the card, no second design", async () => {
    seedDesign();
    render(<App {...noHash} />);
    await startFromOffer();
    const n = listDesigns().length;
    act(() => screen.getByLabelText("Design name").focus());
    await click("Tutorial");
    await click("First wiring");
    expect(card()).toHaveFocus();
    expect(listDesigns()).toHaveLength(n);
  });

  it("Help restarts after Skip, with a new design", async () => {
    seedDesign();
    render(<App {...noHash} />);
    await startFromOffer();
    await click("Skip tutorial");
    expect(card()).toBeNull();
    expect(readTutorial()).toEqual({ answer: "dismissed" });
    await click("Tutorial");
    await click("First wiring");
    expect(card()).toHaveTextContent("Step 1 of 6");
    expect(screen.getByLabelText("Design name")).toHaveValue("My first robot 2");
  });

  it("refused Start keeps everything", async () => {
    const car = seedDesign();
    const saveDesignFn = vi.fn(() => ({ ok: false as const, message: "Storage is full." }));
    render(<App {...noHash} store={{ saveDesign: saveDesignFn }} />);
    await startFromOffer();
    expect(card()).toHaveTextContent("Storage is full.");
    expect(card()).toHaveTextContent("New to Vizio?");
    expect(screen.queryByRole("button", { name: "Open anyway" })).toBeNull();
    expect(screen.getByLabelText("Design name")).toHaveValue(car.name);
    expect(readTutorial()).toEqual({});
  });

  it("a refused open says why, with no Open anyway", async () => {
    // Edits in a design that can't be saved are refused.
    const mine = newDesign("Mine");
    saveDesign(mine);
    setLastOpened(mine.id);
    const real = Storage.prototype.setItem;
    render(<App {...noHash} />);
    await addPart(BOARD.name);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, k: string, v: string) {
      if (k.includes(mine.id)) throw new Error("full");
      return real.call(this, k, v);
    });
    await startFromOffer();
    await waitFor(() => expect(card()).toHaveTextContent(UNSAVED_OPEN_MESSAGE));
    expect(screen.getByLabelText("Design name")).toHaveValue("Mine");
    expect(screen.queryByRole("button", { name: "Open anyway" })).toBeNull();
  });

  it("Help is disabled on a read-only design, with the reason", async () => {
    const url = await encodeShare(obstacleCar(), "http://x/");
    const hash = url.slice(url.indexOf("#"));
    render(<App getHash={() => hash} clearHash={vi.fn()} />);
    await screen.findByRole("button", { name: "Make my own copy" });
    const help = screen.getByRole("button", { name: "Tutorial" });
    expect(help).toBeDisabled();
    expect(help).toHaveAttribute("title", expect.stringContaining("make your own copy"));
  });
});
