// Choosing another tutorial while one runs. Only the first tutorial has a
// definition yet, so this file lends the list a second one: a copy of the first
// under another id, with the first's card text.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../tutorial/defs", async (orig) => {
  const m = await orig<typeof import("../tutorial/defs")>();
  return { ...m, TUTORIALS: [m.FIRST_WIRING, { ...m.FIRST_WIRING, id: "drive-motor" as const }] };
});
vi.mock("../tutorial/steps", async (orig) => {
  const m = await orig<typeof import("../tutorial/steps")>();
  const first = (await import("../tutorial/defs")).FIRST_WIRING;
  return { ...m, stepCopy: ((def, ...rest) => m.stepCopy(def.id === "drive-motor" ? first : def, ...rest)) as typeof m.stepCopy };
});

import App from "../App";
import { obstacleCar } from "../examples/obstacleCar";
import { tutorialListText } from "../i18n/tutorial";
import { listDesigns, saveDesign, setLastOpened } from "../storage/store";
import { readTutorial, writeTutorial } from "../tutorial/memory";

beforeEach(() => localStorage.clear());

const noHash = { getHash: () => "", clearHash: vi.fn() };
const card = () => screen.queryByRole("region", { name: "Tutorial" });
const pick = async (title: string) => {
  await userEvent.click(screen.getByRole("button", { name: "Tutorial" }));
  await userEvent.click(within(screen.getByRole("dialog", { name: "Tutorials" })).getByRole("button", { name: title }));
};

describe("choosing another tutorial while one runs", () => {
  it("starts the new one in its own design, ends the old one quietly, and keeps done marks", async () => {
    const car = obstacleCar();
    saveDesign(car);
    setLastOpened(car.id);
    writeTutorial({ answer: "finished", done: ["servo"] });
    render(<App {...noHash} />);
    await pick(tutorialListText("en", "first-wiring").title);
    expect(screen.getByLabelText("Design name")).toHaveValue("My first robot");
    const firstDesign = readTutorial().running;
    await pick(tutorialListText("en", "drive-motor").title);
    expect(screen.getByLabelText("Design name")).toHaveValue("Motor practice");
    expect(card()).toHaveTextContent("Step 1 of 6");
    expect(card()).toHaveFocus();
    const m = readTutorial();
    expect(m.tutorial).toBe("drive-motor");
    expect(m.running).not.toBe(firstDesign);
    expect(m.done).toEqual(["servo"]);
    expect(listDesigns().map((d) => d.name)).toEqual(expect.arrayContaining(["My first robot", "Motor practice"]));
    // The list marks only the new one as running.
    await userEvent.click(screen.getByRole("button", { name: "Tutorial" }));
    const items = within(screen.getByRole("dialog", { name: "Tutorials" })).getAllByRole("listitem");
    expect(items[0]).not.toHaveTextContent("In progress");
    expect(items[1]).toHaveTextContent("In progress");
  });
});
