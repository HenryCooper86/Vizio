// After a two-tab conflict the tab keeps its edits and offers two ways out:
// load the other tab's version (after a confirmation), or keep this tab's
// version as a copy. A design deleted in another tab is never brought back.
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { renameDesign } from "../design/commands";
import { newDesign } from "../design/schema";
import { obstacleCar } from "../examples/obstacleCar";
import { encodeShare } from "../share/share";
import { deleteDesign, designStorageKey, listDesigns, loadDesign, saveDesign } from "../storage/store";
import { SAVE_DEBOUNCE_MS } from "./useDesign";

const CONFLICT = "This design was changed in another tab. Your edits here are kept until you close this tab.";
const DELETED = "This design was deleted in another tab.";

const later = () => act(() => vi.advanceTimersByTime(SAVE_DEBOUNCE_MS * 3));
const status = () => document.querySelector(".save-state")?.textContent ?? "";
const nameInput = () => screen.getByRole("textbox", { name: "Design name" }) as HTMLInputElement;

function rename(to: string) {
  fireEvent.change(nameInput(), { target: { value: to } });
  fireEvent.blur(nameInput());
}

/** Another tab saves the design under a new name; the browser tells this tab. */
function otherTabSaves(id: string, name: string) {
  act(() => vi.advanceTimersByTime(10));
  saveDesign(renameDesign(loadDesign(id)!, name));
  act(() => {
    window.dispatchEvent(
      new StorageEvent("storage", { key: designStorageKey(id), newValue: localStorage.getItem(designStorageKey(id)) }),
    );
  });
}

function otherTabDeletes(id: string) {
  deleteDesign(id);
  act(() => {
    window.dispatchEvent(new StorageEvent("storage", { key: designStorageKey(id), newValue: null }));
  });
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

function openStored() {
  const car = obstacleCar();
  saveDesign(car);
  render(<App initial={loadDesign(car.id)!} />);
  return car.id;
}

function conflicted() {
  const id = openStored();
  rename("From A");
  otherTabSaves(id, "From B");
  later();
  return id;
}

describe("after a conflict with another tab", () => {
  it("keeps this tab's edits and shows the conflict and both choices", () => {
    const id = conflicted();
    otherTabSaves(id, "From B2");
    later();
    expect(nameInput().value).toBe("From A");
    expect(status()).toContain(CONFLICT);
    expect(screen.getByRole("button", { name: "Undo" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Load the other tab's version" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Keep mine as a copy" })).toBeInTheDocument();
    expect(loadDesign(id)!.name).toBe("From B2");
  });

  it("Load the other tab's version asks first, then loads it", () => {
    const id = conflicted();
    fireEvent.click(screen.getByRole("button", { name: "Load the other tab's version" }));
    // Nothing is discarded until the maker confirms.
    expect(nameInput().value).toBe("From A");
    expect(screen.getByText("Discard your edits here and load the other tab's version?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(nameInput().value).toBe("From A");
    expect(status()).toContain(CONFLICT);

    fireEvent.click(screen.getByRole("button", { name: "Load the other tab's version" }));
    fireEvent.click(screen.getByRole("button", { name: "Discard and load" }));
    expect(nameInput().value).toBe("From B");
    expect(status()).toBe("Saved on this device");
    expect(screen.queryByRole("button", { name: "Keep mine as a copy" })).not.toBeInTheDocument();
    // And this tab saves normally again.
    rename("Then A");
    later();
    expect(loadDesign(id)!.name).toBe("Then A");
    expect(status()).toBe("Saved on this device");
  });

  it("Keep mine as a copy saves this tab's version as a new design and opens it", () => {
    const id = conflicted();
    fireEvent.click(screen.getByRole("button", { name: "Keep mine as a copy" }));
    expect(nameInput().value).toBe("From A (copy)");
    expect(status()).toBe("Saved on this device");
    expect(screen.queryByRole("button", { name: "Keep mine as a copy" })).not.toBeInTheDocument();
    const names = listDesigns().map((x) => x.name).sort();
    expect(names).toEqual(["From A (copy)", "From B"]);
    expect(loadDesign(id)!.name).toBe("From B");
    // The copy is editable and saves under its own id.
    rename("Mine");
    later();
    expect(listDesigns().map((x) => x.name).sort()).toEqual(["From B", "Mine"]);
  });
});

describe("opening something else while conflicted", () => {
  it("keeps the edits as a copy and says so (Designs → New design)", () => {
    const id = conflicted();
    fireEvent.click(screen.getByRole("button", { name: "Designs" }));
    fireEvent.click(screen.getByRole("button", { name: "New design" }));
    expect(nameInput().value).toBe("Untitled robot");
    expect(screen.getByText('Your edits to "From A" were kept as "From A (copy)".')).toBeInTheDocument();
    const names = listDesigns().map((x) => x.name).sort();
    expect(names).toEqual(["From A (copy)", "From B", "Untitled robot"]);
    expect(loadDesign(id)!.name).toBe("From B");
  });

  it("keeps nothing when the conflicted tab had no edits of its own", () => {
    const id = openStored();
    otherTabDeletes(id);
    expect(status()).toContain(DELETED);
    fireEvent.click(screen.getByRole("button", { name: "Designs" }));
    fireEvent.click(screen.getByRole("button", { name: "New design" }));
    expect(listDesigns().map((x) => x.name)).toEqual(["Untitled robot"]);
    expect(screen.queryByText(/were kept as/)).not.toBeInTheDocument();
  });

  it("keeps the edits as a copy when a shared link is pasted into the tab", async () => {
    const id = conflicted();
    vi.useRealTimers(); // decoding the link is async
    const link = await encodeShare(renameDesign(obstacleCar(), "Shared"), "http://x/");
    act(() => {
      window.location.hash = link.slice(link.indexOf("#"));
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await screen.findByText("You're viewing a shared design.");
    expect(nameInput().value).toBe("Shared");
    expect(screen.getByText('Your edits to "From A" were kept as "From A (copy)".')).toBeInTheDocument();
    expect(listDesigns().map((x) => x.name).sort()).toEqual(["From A (copy)", "From B"]);
    expect(loadDesign(id)!.name).toBe("From B");
    window.location.hash = "";
  });
});

describe("a design deleted in another tab", () => {
  it("isn't brought back, and can be kept as a copy", () => {
    const id = openStored();
    rename("Mine");
    otherTabDeletes(id);
    later();
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(loadDesign(id)).toBeNull();
    expect(listDesigns()).toHaveLength(0);
    expect(status()).toContain(DELETED);
    expect(nameInput().value).toBe("Mine");
    expect(screen.queryByRole("button", { name: "Load the other tab's version" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Keep mine as a copy" }));
    expect(nameInput().value).toBe("Mine (copy)");
    expect(status()).toBe("Saved on this device");
    const list = listDesigns();
    expect(list.map((x) => x.name)).toEqual(["Mine (copy)"]);
    expect(list[0].id).not.toBe(id);
  });

  it("is marked deleted even with nothing pending", () => {
    const id = openStored();
    otherTabDeletes(id);
    expect(status()).toContain(DELETED);
    rename("Edited after");
    later();
    expect(loadDesign(id)).toBeNull();
  });
});

describe("opening another design never drops edits that exist nowhere else (fix round 1)", () => {
  const UNSAVED =
    "Your edits here couldn't be saved. Export a JSON backup to keep them, or delete designs you don't need to make room, then try again.";
  const CHANGED_ON_OPEN = "This design was changed in another tab, so it stays open. Try again to keep your edits here as a copy.";

  function openOther() {
    fireEvent.click(screen.getByRole("button", { name: "Designs" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Designs" })).getByRole("button", { name: "Open Other" }));
  }

  // (a) In a conflict the edits are kept as a copy before an open; when that
  // copy can't be saved, the open is refused instead of dropping them.
  it("refuses when the conflict's rescue copy can't be saved", () => {
    saveDesign(newDesign("Other"));
    const id = conflicted();
    expect(status()).toContain(CONFLICT);
    const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    try {
      openOther();
      const dlg = screen.getByRole("dialog", { name: "Designs" });
      expect(within(dlg).getByRole("alert")).toHaveTextContent(UNSAVED);
      expect(nameInput().value).toBe("From A");
      expect(loadDesign(id)!.name).toBe("From B");
    } finally {
      full.mockRestore();
    }
    expect(listDesigns().map((d) => d.name)).not.toContain("From A (copy)");
  });

  // (b) The open's own save finds another tab's newer version (its storage
  // event hasn't arrived): refuse, and show the conflict and its choices.
  it("refuses when the open's own save finds another tab's version, then keeps a copy on the next try", () => {
    saveDesign(newDesign("Other"));
    const id = openStored();
    rename("From A");
    act(() => vi.advanceTimersByTime(10));
    saveDesign(renameDesign(loadDesign(id)!, "From B")); // no storage event yet
    openOther();
    const dlg = screen.getByRole("dialog", { name: "Designs" });
    expect(within(dlg).getByRole("alert")).toHaveTextContent(CHANGED_ON_OPEN);
    expect(nameInput().value).toBe("From A");
    expect(status()).toContain(CONFLICT);
    expect(screen.getByRole("button", { name: "Keep mine as a copy" })).toBeInTheDocument();
    expect(loadDesign(id)!.name).toBe("From B");
    // Trying again keeps the edits as a copy, then opens.
    fireEvent.click(within(dlg).getByRole("button", { name: "Open Other" }));
    expect(nameInput().value).toBe("Other");
    expect(listDesigns().map((d) => d.name)).toContain("From A (copy)");
  });
});

// A84: the app hands useDesign its merged store, so a store that stands in
// only for saving still checks this device's copy before a save.
describe("a store that stands in only for saving", () => {
  it("still finds another tab's newer version before saving over it", () => {
    const car = obstacleCar();
    saveDesign(car);
    const save = vi.fn((d: Parameters<typeof saveDesign>[0]) => saveDesign(d));
    render(<App initial={loadDesign(car.id)!} store={{ saveDesign: save }} />);
    // Another tab's save, with no storage event yet.
    act(() => vi.advanceTimersByTime(10));
    saveDesign(renameDesign(loadDesign(car.id)!, "From B"));
    rename("From A");
    later();
    expect(save).not.toHaveBeenCalledWith(expect.objectContaining({ name: "From A" }));
    expect(loadDesign(car.id)!.name).toBe("From B");
    expect(status()).toContain(CONFLICT);
  });
});
