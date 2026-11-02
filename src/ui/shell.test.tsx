import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { newDesign } from "../design/schema";
import type { SaveResult } from "../storage/store";

const okStore = () => ({ saveDesign: vi.fn((): SaveResult => ({ ok: true })) });

describe("library", () => {
  it("groups by category in order Boards, Motors, Drivers, Sensors, Power, Helpers", () => {
    render(<App initial={newDesign("T")} store={okStore()} />);
    const lib = screen.getByRole("complementary", { name: "Parts library" });
    const headings = within(lib).getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(["Boards", "Motors", "Drivers", "Sensors", "Power", "Helpers"]);
  });

  it('search filters ("servo" shows SG90 and MG996R only)', async () => {
    render(<App initial={newDesign("T")} store={okStore()} />);
    const lib = screen.getByRole("complementary", { name: "Parts library" });
    await userEvent.type(within(lib).getByRole("searchbox", { name: "Search parts" }), "servo");
    const names = within(lib).getAllByRole("button", { name: /^(?!Close parts)/ }).map((b) => b.textContent ?? "");
    expect(names).toHaveLength(2);
    expect(names.some((n) => n.includes("SG90"))).toBe(true);
    expect(names.some((n) => n.includes("MG996R"))).toBe(true);
  });

  it("clicking a part adds it, and Undo removes it", async () => {
    render(<App initial={newDesign("T")} store={okStore()} />);
    expect(screen.getByText("0 parts placed")).toBeInTheDocument();
    const lib = screen.getByRole("complementary", { name: "Parts library" });
    await userEvent.click(within(lib).getByRole("button", { name: /Arduino Uno R3/ }));
    expect(screen.getByText("1 part placed")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByText("0 parts placed")).toBeInTheDocument();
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
    expect(screen.getByText("0 parts placed")).toBeInTheDocument();
    await userEvent.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
    expect(screen.getByText("1 part placed")).toBeInTheDocument();
  });

  it("Cmd+Z undoes and Ctrl+Y redoes", async () => {
    render(<App initial={newDesign("T")} store={okStore()} />);
    await addOne();
    await userEvent.keyboard("{Meta>}z{/Meta}");
    expect(screen.getByText("0 parts placed")).toBeInTheDocument();
    await userEvent.keyboard("{Control>}y{/Control}");
    expect(screen.getByText("1 part placed")).toBeInTheDocument();
  });

  it("does not undo while typing in an input", async () => {
    render(<App initial={newDesign("T")} store={okStore()} />);
    await addOne();
    await userEvent.click(screen.getByRole("searchbox", { name: "Search parts" }));
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(screen.getByText("1 part placed")).toBeInTheDocument();
  });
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
  it("has a Vizio heading and honest disabled buttons", () => {
    render(<App initial={newDesign("T")} store={okStore()} />);
    expect(screen.getByRole("heading", { name: "Vizio" })).toBeInTheDocument();
    for (const name of ["Designs", "Share", "Export"]) {
      const b = screen.getByRole("button", { name });
      expect(b).toHaveAttribute("aria-disabled", "true");
      expect(b).toHaveAttribute("title", "Coming soon");
    }
    expect(screen.getByRole("region", { name: "Wiring diagram" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Pin table and parts list" })).toBeInTheDocument();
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
