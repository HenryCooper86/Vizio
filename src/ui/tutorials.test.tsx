import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { LangProvider } from "../i18n/LangProvider";
import { FEEDBACK_HREF } from "../feedback/links";
import { strayEnglish } from "../i18n/testing";
import { tutorialListText } from "../i18n/tutorial";
import { TUTORIAL_NAMES } from "../i18n/names";
import { newDesign } from "../design/schema";
import { obstacleCar } from "../examples/obstacleCar";
import { getPart } from "../parts/catalog";
import { defaultSettings, resolvePins } from "../parts/types";
import { encodeShare } from "../share/share";
import { listDesigns, saveDesign, setLastOpened } from "../storage/store";
import type { Design } from "../design/types";
import { NARROW } from "./useMedia";
import { TUTORIALS } from "../tutorial/defs";
import { TUTORIAL_KEY, readTutorial, runningTutorial, tutorialDesignName, writeTutorial } from "../tutorial/memory";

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
const list = () => screen.getByRole("dialog", { name: "Tutorials" });
const FIRST = tutorialListText("en", "first-wiring").title;

function seed() {
  const car = obstacleCar();
  saveDesign(car);
  setLastOpened(car.id);
  writeTutorial({ answer: "dismissed" });
}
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
async function pickFirst() {
  await click("Tutorial");
  await userEvent.click(within(list()).getByRole("button", { name: FIRST }));
}
async function walk() {
  await addPart(BOARD.name);
  await addPart(SENSOR.name);
  await wire([SENSOR, "vcc"], [BOARD, "5v"]);
  await wire([SENSOR, "trig"], [BOARD, "d9"]);
  await wire([SENSOR, "echo"], [BOARD, "d10"]);
  await wire([SENSOR, "gnd"], [BOARD, "gnd1"]);
  await click("Next");
  await click("Finish");
}

describe("tutorial memory: list fields", () => {
  it("an old record with a running design reads as the first tutorial", () => {
    writeTutorial({ answer: "started", running: "x" });
    expect(runningTutorial(readTutorial())).toBe("first-wiring");
    expect(runningTutorial({ answer: "started" })).toBeUndefined();
    expect(runningTutorial({ running: "x", tutorial: "servo" })).toBe("servo");
  });
  it("drops unknown done ids, and keeps the known ones in order without repeats", () => {
    localStorage.setItem(TUTORIAL_KEY, JSON.stringify({ answer: "finished", done: ["servo", "nope", 3, "servo", "first-wiring"], tutorial: "zzz" }));
    expect(readTutorial()).toEqual({ answer: "finished", done: ["servo", "first-wiring"] });
  });
  it("round-trips tutorial and done", () => {
    writeTutorial({ answer: "started", running: "x", tutorial: "drive-motor", done: ["first-wiring"] });
    expect(readTutorial()).toEqual({ answer: "started", running: "x", tutorial: "drive-motor", done: ["first-wiring"] });
  });
  it("blocked storage doesn't throw", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readTutorial()).toEqual({});
    expect(() => writeTutorial({ done: ["servo"] })).not.toThrow();
  });
  it("names: one per tutorial, numbered when taken", () => {
    expect(TUTORIAL_NAMES.en).toEqual({
      "first-wiring": "My first robot",
      "drive-motor": "Motor practice",
      "battery-board": "Battery practice",
      servo: "Servo practice",
      "i2c-sensor": "I²C practice",
    });
    expect(tutorialDesignName(["Motor practice"], "en", "drive-motor")).toBe("Motor practice 2");
    expect(tutorialDesignName([], "zh", "servo")).toBe("舵机练习");
    expect(tutorialDesignName(["My first robot"])).toBe("My first robot 2");
  });
});

describe("the Tutorials list", () => {
  it("Help opens a dialog listing the tutorials in order, with a one-liner each", async () => {
    seed();
    render(<App {...noHash} />);
    await click("Tutorial");
    // The tutorials are the entries with an id; under them are the links to read (guide, parts reference, wiring guides) and the feedback form.
    const items = within(list()).getAllByRole("listitem").filter((li) => li.hasAttribute("data-id"));
    expect(items).toHaveLength(5);
    const links = within(list()).getAllByRole("link");
    expect(links.map((a) => [a.textContent?.includes("User guide") || a.textContent?.includes("Parts reference") || a.textContent?.includes("Wiring guides") || a.textContent?.includes("Send feedback"), a.getAttribute("href")])).toEqual([
      [true, "guide.html"],
      [true, "parts.html"],
      [true, "wiring/"],
      [true, FEEDBACK_HREF],
    ]);
    expect(TUTORIALS.map((d) => d.id)).toEqual(["first-wiring", "drive-motor", "battery-board", "servo", "i2c-sensor"]);
    TUTORIALS.forEach((def, i) => {
      const t = tutorialListText("en", def.id);
      expect(within(items[i]!).getByRole("button", { name: t.title })).toBeInTheDocument();
      expect(items[i]).toHaveTextContent(t.oneLine);
    });
    expect(tutorialListText("en", "first-wiring").title).toBe("First wiring");
    expect(tutorialListText("en", "i2c-sensor").title).toBe("Read an I²C sensor");
  });

  it("Escape closes it", async () => {
    seed();
    render(<App {...noHash} />);
    await click("Tutorial");
    fireEvent(list(), new Event("close"));
    expect(screen.queryByRole("dialog", { name: "Tutorials" })).toBeNull();
    await click("Tutorial");
    expect(list()).toBeInTheDocument();
  });

  it("Close and Escape hand focus back to Help; choosing an entry does not", async () => {
    seed();
    render(<App {...noHash} />);
    await click("Tutorial");
    await userEvent.click(within(list()).getByRole("button", { name: "Close" }));
    expect(screen.getByRole("button", { name: "Tutorial" })).toHaveFocus();
    await click("Tutorial");
    act(() => (document.activeElement as HTMLElement | null)?.blur());
    fireEvent(list(), new Event("close"));
    expect(screen.getByRole("button", { name: "Tutorial" })).toHaveFocus();
  });

  it("the Help tooltip says to choose a tutorial", () => {
    seed();
    render(<App {...noHash} />);
    expect(screen.getByRole("button", { name: "Tutorial" })).toHaveAttribute("title", "Choose a tutorial");
  });

  it("a record naming a tutorial resumes that tutorial, and keeps done", () => {
    const mine = newDesign("Mine");
    saveDesign(mine);
    setLastOpened(mine.id);
    writeTutorial({ answer: "started", running: mine.id, tutorial: "servo", done: ["first-wiring"] });
    render(<App {...noHash} />);
    expect(card()).toHaveTextContent("Step 1 of 6");
    expect(card()).toHaveTextContent("Add the board");
    expect(readTutorial()).toEqual({ answer: "started", running: mine.id, tutorial: "servo", done: ["first-wiring"] });
  });

  it("a record naming an unknown tutorial doesn't resume: no card, no offer, and its done marks still show", async () => {
    const mine = newDesign("Mine");
    saveDesign(mine);
    setLastOpened(mine.id);
    localStorage.setItem(TUTORIAL_KEY, JSON.stringify({ answer: "started", running: mine.id, tutorial: "zzz", done: ["first-wiring"] }));
    // Reading drops the unknown run but keeps the rest.
    expect(readTutorial()).toEqual({ answer: "started", done: ["first-wiring"] });
    render(<App {...noHash} />);
    expect(card()).toBeNull();
    await click("Tutorial");
    expect(within(list()).getAllByRole("listitem")[0]).toHaveTextContent("Done");
    expect(list()).not.toHaveTextContent("In progress");
  });

  it("choosing an entry starts it in a new design and closes the list", async () => {
    seed();
    render(<App {...noHash} />);
    await pickFirst();
    expect(screen.queryByRole("dialog", { name: "Tutorials" })).toBeNull();
    expect(card()).toHaveTextContent("Step 1 of 6");
    expect(card()).toHaveFocus();
    expect(screen.getByLabelText("Design name")).toHaveValue("My first robot");
    expect(readTutorial().tutorial).toBe("first-wiring");
  });

  it("shows In progress for the running one; choosing it focuses the card with no new design", async () => {
    seed();
    render(<App {...noHash} />);
    await pickFirst();
    const n = listDesigns().length;
    act(() => screen.getByLabelText("Design name").focus());
    await click("Tutorial");
    expect(list()).toHaveTextContent("In progress");
    await userEvent.click(within(list()).getByRole("button", { name: FIRST }));
    expect(screen.queryByRole("dialog", { name: "Tutorials" })).toBeNull();
    expect(card()).toHaveFocus();
    expect(listDesigns()).toHaveLength(n);
  });

  it("shows a done mark after finishing, and it survives restarting and skipping", async () => {
    seed();
    render(<App {...noHash} />);
    await pickFirst();
    await walk();
    expect(readTutorial()).toEqual({ answer: "finished", done: ["first-wiring"] });
    await click("Tutorial");
    expect(within(list()).getByText("Done")).toBeInTheDocument();
    expect(list()).not.toHaveTextContent("In progress");
    // Run it again: finish adds the id once.
    await userEvent.click(within(list()).getByRole("button", { name: FIRST }));
    expect(screen.getByLabelText("Design name")).toHaveValue("My first robot 2");
    expect(readTutorial().done).toEqual(["first-wiring"]);
    await click("Skip tutorial");
    expect(readTutorial()).toEqual({ answer: "dismissed", done: ["first-wiring"] });
    await pickFirst();
    await walk();
    expect(readTutorial().done).toEqual(["first-wiring"]);
  });

  it("a quiet end keeps done", async () => {
    seed();
    writeTutorial({ answer: "finished", done: ["first-wiring"] });
    render(<App {...noHash} />);
    await pickFirst();
    await click("Designs");
    await userEvent.click(within(screen.getByRole("dialog", { name: "Designs" })).getByRole("button", { name: "Open Obstacle-avoiding car" }));
    expect(card()).toBeNull();
    expect(readTutorial()).toEqual({ answer: "finished", done: ["first-wiring"] });
  });

  it("an old record resumes the first tutorial on boot", () => {
    const mine = newDesign("My first robot");
    saveDesign(mine);
    setLastOpened(mine.id);
    writeTutorial({ answer: "started", running: mine.id });
    render(<App {...noHash} />);
    expect(card()).toHaveTextContent("Step 1 of 6");
  });

  it("Help is disabled on a read-only design", async () => {
    const url = await encodeShare(obstacleCar(), "http://x/");
    const hash = url.slice(url.indexOf("#"));
    render(<App getHash={() => hash} clearHash={vi.fn()} />);
    await screen.findByRole("button", { name: "Make my own copy" });
    expect(screen.getByRole("button", { name: "Tutorial" })).toBeDisabled();
    expect(screen.queryByRole("dialog", { name: "Tutorials" })).toBeNull();
  });
});

describe("Drive a motor in the app", () => {
  const BATTERY = getPart("aa-pack-6")!;
  const DRIVER = getPart("l298n")!;
  const MOTOR = getPart("tt-gear-motor")!;
  it("walks Step 1 to the done card by keyboard", async () => {
    seed();
    render(<App {...noHash} />);
    await click("Tutorial");
    await userEvent.click(within(list()).getByRole("button", { name: tutorialListText("en", "drive-motor").title }));
    expect(screen.getByLabelText("Design name")).toHaveValue("Motor practice");
    expect(card()).toHaveTextContent("Step 1 of 7");
    await addPart(BOARD.name);
    await addPart(BATTERY.name);
    expect(card()).toHaveTextContent("Step 2 of 7");
    await addPart(DRIVER.name);
    await addPart(MOTOR.name);
    expect(card()).toHaveTextContent("Step 3 of 7");
    expect(card()).toHaveTextContent("not the board");
    await wire([BATTERY, "plus"], [DRIVER, "vs"]);
    await wire([BATTERY, "minus"], [DRIVER, "gnd"]);
    expect(card()).toHaveTextContent("Step 4 of 7");
    await wire([MOTOR, "m1"], [DRIVER, "out1"]);
    await wire([MOTOR, "m2"], [DRIVER, "out2"]);
    expect(card()).toHaveTextContent("Step 5 of 7");
    await wire([DRIVER, "in1"], [BOARD, "d7"]);
    await wire([DRIVER, "in2"], [BOARD, "d8"]);
    await wire([DRIVER, "in3"], [BOARD, "d4"]);
    await wire([DRIVER, "in4"], [BOARD, "d5"]);
    expect(card()).toHaveTextContent("Step 6 of 7");
    expect(card()).toHaveTextContent("Vizio noticed something");
    await wire([DRIVER, "gnd"], [BOARD, "gnd1"]);
    expect(card()).toHaveTextContent("Step 7 of 7");
    await click("Next");
    expect(card()).toHaveTextContent("That's it");
    await click("Finish");
    expect(readTutorial().done).toEqual(["drive-motor"]);
  });
});

describe("the other tutorials in the app", () => {
  const UNO = getPart("arduino-uno-r3")!;
  const start = async (id: Parameters<typeof tutorialListText>[1]) => {
    seed();
    render(<App {...noHash} />);
    await click("Tutorial");
    await userEvent.click(within(list()).getByRole("button", { name: tutorialListText("en", id).title }));
  };

  it("Power a board from a battery: wires, Powered by USB off in the settings, then the Power tab", async () => {
    const PACK = getPart("aa-pack-6")!;
    await start("battery-board");
    expect(screen.getByLabelText("Design name")).toHaveValue("Battery practice");
    expect(card()).toHaveTextContent("Step 1 of 4");
    await addPart(UNO.name);
    await addPart(PACK.name);
    expect(card()).toHaveTextContent("Step 2 of 4");
    expect(card()).toHaveTextContent("regulator");
    await wire([PACK, "plus"], [UNO, "vin"]);
    await wire([PACK, "minus"], [UNO, "gnd1"]);
    expect(card()).toHaveTextContent("Step 3 of 4");
    await userEvent.click(screen.getAllByRole("button", { name: `${UNO.name}, select part` })[0]!);
    await userEvent.click(screen.getByRole("checkbox", { name: "Powered by USB" }));
    expect(card()).toHaveTextContent("Step 4 of 4");
    expect(document.querySelector('[data-tour="power-tab"]')).not.toBeNull();
    await click("Next");
    expect(card()).toHaveTextContent("That's it");
    await click("Finish");
    expect(readTutorial().done).toEqual(["battery-board"]);
  });

  it("Move a servo: a wrong signal pin holds the step until Undo", async () => {
    const SERVO = getPart("sg90")!;
    const PACK = getPart("aa-pack-4")!;
    await start("servo");
    expect(screen.getByLabelText("Design name")).toHaveValue("Servo practice");
    expect(card()).toHaveTextContent("Step 1 of 6");
    await addPart(UNO.name);
    expect(card()).toHaveTextContent("Step 2 of 6");
    await addPart(SERVO.name);
    await addPart(PACK.name);
    expect(card()).toHaveTextContent("Step 3 of 6");
    await wire([SERVO, "signal"], [UNO, "d8"]);
    expect(card()).toHaveTextContent("Step 3 of 6");
    expect(card()).toHaveTextContent("Signal");
    expect(card()).toHaveTextContent("D8");
    await click("Undo");
    expect(card()).not.toHaveTextContent("D8");
    await wire([SERVO, "signal"], [UNO, "d9"]);
    expect(card()).toHaveTextContent("Step 4 of 6");
    await wire([SERVO, "vplus"], [PACK, "plus"]);
    await wire([PACK, "minus"], [SERVO, "gnd"]);
    expect(card()).toHaveTextContent("Step 5 of 6");
    await wire([SERVO, "gnd"], [UNO, "gnd1"]);
    expect(card()).toHaveTextContent("Step 6 of 6");
    await click("Next");
    expect(card()).toHaveTextContent("That's it");
    await click("Finish");
    expect(readTutorial().done).toEqual(["servo"]);
  });

  it("Read an I²C sensor: to the done card", async () => {
    const IMU = getPart("mpu6050-gy521")!;
    await start("i2c-sensor");
    expect(screen.getByLabelText("Design name")).toHaveValue("I²C practice");
    expect(card()).toHaveTextContent("Step 1 of 6");
    await addPart(UNO.name);
    await addPart(IMU.name);
    expect(card()).toHaveTextContent("Step 3 of 6");
    await wire([IMU, "vcc"], [UNO, "5v"]);
    expect(card()).toHaveTextContent("Step 4 of 6");
    await wire([IMU, "sda"], [UNO, "a4"]);
    await wire([IMU, "scl"], [UNO, "a5"]);
    expect(card()).toHaveTextContent("Step 5 of 6");
    expect(card()).toHaveTextContent("Vizio noticed something");
    await wire([IMU, "gnd"], [UNO, "gnd1"]);
    expect(card()).toHaveTextContent("Step 6 of 6");
    await click("Next");
    expect(card()).toHaveTextContent("That's it");
    await click("Finish");
    expect(readTutorial().done).toEqual(["i2c-sensor"]);
  });
});

describe("the Tutorials list in Chinese", () => {
  it("dialog title, marks and every title, with no stray English", async () => {
    seed();
    writeTutorial({ answer: "finished", done: ["first-wiring"] });
    render(
      <LangProvider initial="zh">
        <App {...noHash} />
      </LangProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "教程" }));
    const dlg = screen.getByRole("dialog", { name: "教程" });
    expect(dlg).toHaveTextContent("已完成");
    for (const def of TUTORIALS) {
      const t = tutorialListText("zh", def.id);
      expect(within(dlg).getByRole("button", { name: t.title })).toBeInTheDocument();
      expect(strayEnglish(`${t.title} ${t.oneLine}`)).toEqual([]);
    }
    await userEvent.click(within(dlg).getByRole("button", { name: tutorialListText("zh", "first-wiring").title }));
    await userEvent.click(screen.getByRole("button", { name: "教程" }));
    expect(screen.getByRole("dialog", { name: "教程" })).toHaveTextContent("进行中");
    expect(strayEnglish(screen.getByRole("dialog", { name: "教程" }).textContent!, ["GitHub"])).toEqual([]);
  });

  it("all five ids have Chinese and English list text", () => {
    for (const id of ["first-wiring", "drive-motor", "battery-board", "servo", "i2c-sensor"] as const) {
      for (const lang of ["en", "zh"] as const) {
        const t = tutorialListText(lang, id);
        expect(t.title.length).toBeGreaterThan(0);
        expect(t.oneLine.length).toBeGreaterThan(0);
      }
      expect(strayEnglish(tutorialListText("zh", id).title + tutorialListText("zh", id).oneLine)).toEqual([]);
    }
    expect(tutorialListText("zh", "battery-board").title).toBe("用电池给主板供电");
  });
});

describe("phone More menu", () => {
  it("More → Tutorial opens the list", () => {
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: q === NARROW,
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    seed();
    render(<App {...noHash} />);
    fireEvent.click(within(screen.getByRole("banner")).getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Tutorial" }));
    expect(list()).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});

describe("the docked card and a setting step", () => {
  const UNO = getPart("arduino-uno-r3")!;
  const PACK = getPart("aa-pack-6")!;
  const setWidth = (w: number) => {
    Object.defineProperty(window, "innerWidth", { value: w, configurable: true, writable: true });
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
  };
  afterEach(() => setWidth(1024));

  it("docked, the card moves to the screen's bottom while the selection sheet is open, so the setting is clear", async () => {
    setWidth(700);
    seed();
    render(<App {...noHash} />);
    await click("Tutorial");
    await userEvent.click(within(list()).getByRole("button", { name: tutorialListText("en", "battery-board").title }));
    await addPart(UNO.name);
    await addPart(PACK.name);
    await wire([PACK, "plus"], [UNO, "vin"]);
    await wire([PACK, "minus"], [UNO, "gnd1"]);
    expect(card()).toHaveTextContent("Step 3 of 4");
    const panel = document.querySelector(".bottom-panel") as HTMLElement;
    vi.spyOn(panel, "getBoundingClientRect").mockReturnValue({ left: 0, top: 500, width: 700, height: 268, right: 700, bottom: 768, x: 0, y: 500, toJSON: () => ({}) });
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(card()).toHaveClass("is-docked");
    // The last wire made is selected, so its sheet is open: the card is at the screen's bottom.
    expect(document.querySelector(".selection-card")).not.toBeNull();
    expect(card()!.style.bottom).toBe("");
    // With no sheet open it docks above the bottom panel, as on every step.
    await userEvent.click(document.querySelector(".selection-card .card-close") as HTMLElement);
    expect(document.querySelector(".selection-card")).toBeNull();
    expect(card()!.style.bottom).toBe(`${window.innerHeight - 500}px`);
    await userEvent.click(screen.getAllByRole("button", { name: `${UNO.name}, select part` })[0]!);
    expect(document.querySelector(".selection-card")).not.toBeNull();
    // The sheet is at the diagram's bottom, right where the card was: the card goes to the screen's bottom.
    expect(card()!.style.bottom).toBe("");
    await userEvent.click(screen.getByRole("checkbox", { name: "Powered by USB" }));
    expect(card()).toHaveTextContent("Step 4 of 4");
    // Other steps keep the card above the bottom panel.
    expect(card()!.style.bottom).toBe(`${window.innerHeight - 500}px`);
  });

  it("docked with the sheet open, the card is capped to the room below the sheet and scrolls", async () => {
    setWidth(700);
    seed();
    render(<App {...noHash} />);
    await click("Tutorial");
    await userEvent.click(within(list()).getByRole("button", { name: tutorialListText("en", "battery-board").title }));
    await addPart(UNO.name);
    await addPart(PACK.name);
    await wire([PACK, "plus"], [UNO, "vin"]);
    await wire([PACK, "minus"], [UNO, "gnd1"]);
    expect(card()).toHaveTextContent("Step 3 of 4");
    const sheet = document.querySelector(".selection-card") as HTMLElement;
    expect(sheet).not.toBeNull();
    const innerHeight = window.innerHeight;
    try {
      Object.defineProperty(window, "innerHeight", { value: 700, configurable: true, writable: true });
      vi.spyOn(sheet, "getBoundingClientRect").mockReturnValue({ left: 0, top: 300, width: 700, height: 200, right: 700, bottom: 500, x: 0, y: 300, toJSON: () => ({}) });
      act(() => {
        window.dispatchEvent(new Event("resize"));
      });
      const max = parseFloat(card()!.style.maxHeight);
      expect(max).toBeGreaterThanOrEqual(120);
      expect(max).toBeLessThanOrEqual(700 - 500);
      expect(card()!.style.overflowY).toBe("auto");
    } finally {
      Object.defineProperty(window, "innerHeight", { value: innerHeight, configurable: true, writable: true });
      vi.restoreAllMocks();
    }
  });
});

describe("list and focus details", () => {
  it("a tutorial finished in another tab shows its done mark when the list opens", async () => {
    seed();
    render(<App {...noHash} />);
    await click("Tutorial");
    const servo = () => within(list()).getAllByRole("listitem")[3]!;
    expect(servo()).not.toHaveTextContent("Done");
    await userEvent.click(within(list()).getByRole("button", { name: "Close" }));
    // Another tab finishes Move a servo.
    writeTutorial({ ...readTutorial(), done: ["servo"] });
    await click("Tutorial");
    expect(servo()).toHaveTextContent("Done");
  });

  it("a picked tutorial that couldn't start is the one Start retries", async () => {
    seed();
    let fail = true;
    const save = (d: Design) => (fail ? { ok: false as const, message: "Storage is full." } : saveDesign(d));
    render(<App {...noHash} store={{ saveDesign: save }} />);
    await click("Tutorial");
    await userEvent.click(within(list()).getByRole("button", { name: tutorialListText("en", "servo").title }));
    expect(card()).toHaveTextContent("Storage is full.");
    fail = false;
    await click("Start");
    expect(screen.getByLabelText("Design name")).toHaveValue("Servo practice");
    expect(card()).toHaveTextContent("Step 1 of 6");
    expect(readTutorial().tutorial).toBe("servo");
  });

  it("the offer's own Start still starts the first tutorial", async () => {
    saveDesign(obstacleCar());
    render(<App {...noHash} />);
    await click("Start");
    expect(screen.getByLabelText("Design name")).toHaveValue("My first robot");
    expect(readTutorial().tutorial).toBe("first-wiring");
  });

  it("the second part of a two-part add step is scrolled into view in the library", async () => {
    const scrolled: Element[] = [];
    const had = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this);
    };
    try {
      seed();
      render(<App {...noHash} />);
      await click("Tutorial");
      await userEvent.click(within(list()).getByRole("button", { name: tutorialListText("en", "drive-motor").title }));
      await addPart(BOARD.name);
      await addPart(getPart("aa-pack-6")!.name);
      await addPart(getPart("l298n")!.name);
      expect(card()).toHaveTextContent("Step 2 of 7");
      scrolled.length = 0;
      await click("Parts");
      expect(scrolled.some((el) => el.getAttribute("data-part-type") === "tt-gear-motor")).toBe(true);
    } finally {
      Element.prototype.scrollIntoView = had;
    }
  });

  describe("at phone width, focus goes back to More (there is no Tutorial button)", () => {
    beforeEach(() => {
      vi.stubGlobal("matchMedia", (q: string) => ({
        matches: q === NARROW,
        media: q,
        addEventListener: () => {},
        removeEventListener: () => {},
      }));
    });
    afterEach(() => vi.unstubAllGlobals());
    const more = () => within(screen.getByRole("banner")).getByRole("button", { name: "More" });
    const openList = () => {
      fireEvent.click(more());
      fireEvent.click(screen.getByRole("menuitem", { name: "Tutorial" }));
    };

    it("closing the list", async () => {
      seed();
      render(<App {...noHash} />);
      expect(document.querySelector("button[data-help-btn]")).toBeNull();
      openList();
      act(() => (document.activeElement as HTMLElement | null)?.blur());
      await userEvent.click(within(list()).getByRole("button", { name: "Close" }));
      expect(more()).toHaveFocus();
    });

    it("skipping and finishing", async () => {
      seed();
      render(<App {...noHash} />);
      openList();
      await userEvent.click(within(list()).getByRole("button", { name: FIRST }));
      await click("Skip tutorial");
      expect(more()).toHaveFocus();
      openList();
      await userEvent.click(within(list()).getByRole("button", { name: FIRST }));
      await walk();
      expect(card()).toBeNull();
      expect(more()).toHaveFocus();
    });
  });
});
