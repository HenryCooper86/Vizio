import { act, createEvent, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { LEGACY_LINK_MESSAGE, encodeShare } from "../share/share";
import { listDesigns, loadDesign, lastOpenedId, saveDesign, setLastOpened, storeFor } from "../storage/store";
import { writeTutorial } from "../tutorial/memory";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { obstacleCar } from "../examples/obstacleCar";
import { DesignsDialog } from "./DesignsDialog";
import { CONFLICT_OPEN_MESSAGE, OPEN_ANYWAY, UNSAVED_OPEN_MESSAGE, type LoadResult } from "./useDesign";

beforeEach(() => localStorage.clear());

const noHash = { getHash: () => "", clearHash: vi.fn() };

/** The page goes to the background (mobile Safari may never send pagehide). */
function hidePage() {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
  try {
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
  } finally {
    delete (document as { visibilityState?: string }).visibilityState;
  }
}

async function sharedHash() {
  const d = obstacleCar();
  const url = await encodeShare(d, "http://x/");
  return { d, hash: url.slice(url.indexOf("#")) };
}

describe("startup", () => {
  it("first visit opens the example car", async () => {
    render(<App {...noHash} />);
    expect(screen.getByLabelText("Design name")).toHaveValue("Obstacle-avoiding car");
    expect(listDesigns()).toHaveLength(1);
    expect(lastOpenedId()).toBe(listDesigns()[0].id);
  });

  it("first visit under StrictMode saves exactly one design", () => {
    render(
      <StrictMode>
        <App {...noHash} />
      </StrictMode>,
    );
    expect(listDesigns()).toHaveLength(1);
    expect(lastOpenedId()).toBe(listDesigns()[0].id);
    expect(screen.getByLabelText("Design name")).toHaveValue("Obstacle-avoiding car");
  });

  it("reopens the last opened design", () => {
    const mine = newDesign("Mine");
    saveDesign(mine);
    setLastOpened(mine.id);
    render(<App {...noHash} />);
    expect(lastOpenedId()).toBe(mine.id);
    expect(screen.getByLabelText("Design name")).toHaveValue("Mine");
  });

  it("shared link opens read-only and editing controls are disabled", async () => {
    const { hash } = await sharedHash();
    render(<App getHash={() => hash} clearHash={vi.fn()} />);
    expect(await screen.findByText("You're viewing a shared design.")).toBeInTheDocument();
    expect(screen.getByLabelText("Design name")).toHaveAttribute("readonly");
    expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Make my own copy" })).toBeInTheDocument();
    expect(listDesigns()).toHaveLength(0);
    expect(lastOpenedId()).toBeNull();
  });

  it("a shared design never reaches the store: not by timers, pagehide, a hidden page or unmount", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { hash } = await sharedHash();
      const store = { saveDesign: vi.fn(() => ({ ok: true }) as const) };
      const { unmount } = render(<App getHash={() => hash} clearHash={vi.fn()} store={store} />);
      expect(await screen.findByText("You're viewing a shared design.")).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(10_000);
      });
      act(() => {
        window.dispatchEvent(new Event("pagehide"));
      });
      hidePage();
      unmount();
      act(() => {
        vi.advanceTimersByTime(10_000);
      });
      expect(store.saveDesign).not.toHaveBeenCalled();
      expect(listDesigns()).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  // The positive control for the test above: the same spy store, an editable
  // design and a real edit. The spy is called, so its silence above means something.
  it.each(["timers", "pagehide", "visibilitychange hidden", "unmount"] as const)("an editable design reaches the store by %s after an edit", (how) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const store = { saveDesign: vi.fn(() => ({ ok: true }) as const) };
      const { unmount } = render(<App initial={newDesign("Mine")} store={store} />);
      fireEvent.change(screen.getByLabelText("Design name"), { target: { value: "Edited" } });
      fireEvent.blur(screen.getByLabelText("Design name"));
      if (how === "timers") act(() => { vi.advanceTimersByTime(10_000); });
      if (how === "pagehide") act(() => { window.dispatchEvent(new Event("pagehide")); });
      if (how === "visibilitychange hidden") hidePage();
      if (how === "unmount") unmount();
      expect(store.saveDesign).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  // A76: until the link has decoded there's only a blank placeholder, so no
  // banner and no copy button to save it with.
  it("shows the shared banner only once the design has decoded", async () => {
    const { d, hash } = await sharedHash();
    render(<App getHash={() => hash} clearHash={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Make my own copy" })).toBeNull();
    expect(screen.getByLabelText("Design name")).toHaveAttribute("readonly");
    fireEvent.click(await screen.findByRole("button", { name: "Make my own copy" }));
    expect(listDesigns().map((x) => x.name)).toEqual([d.name]);
  });

  it("make my own copy saves a new design and the original id is untouched", async () => {
    const { d, hash } = await sharedHash();
    const clearHash = vi.fn();
    render(<App getHash={() => hash} clearHash={clearHash} />);
    await userEvent.click(await screen.findByRole("button", { name: "Make my own copy" }));
    expect(clearHash).toHaveBeenCalled();
    const saved = listDesigns();
    expect(saved).toHaveLength(1);
    expect(saved[0].id).not.toBe(d.id);
    expect(saved[0].name).toBe(d.name);
    expect(lastOpenedId()).toBe(saved[0].id);
    expect(loadDesign(d.id)).toBeNull();
    expect(screen.queryByText("You're viewing a shared design.")).toBeNull();
    expect(screen.getByLabelText("Design name")).not.toHaveAttribute("readonly");
  });

  it("legacy link shows the notice and opens normally", async () => {
    render(<App getHash={() => "#c=abc"} clearHash={vi.fn()} />);
    expect(screen.getByText(LEGACY_LINK_MESSAGE)).toBeInTheDocument();
    expect(screen.getByLabelText("Design name")).toHaveValue("Obstacle-avoiding car");
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText(LEGACY_LINK_MESSAGE)).toBeNull();
  });

  it("bad link shows the error", async () => {
    render(<App getHash={() => "#d=!!!"} clearHash={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/This link/);
    await waitFor(() => expect(screen.getByLabelText("Design name")).toHaveValue("Obstacle-avoiding car"));
    expect(screen.getByLabelText("Design name")).not.toHaveAttribute("readonly");
  });
});

describe("designs dialog", () => {
  it("delete asks for confirmation", async () => {
    const other = newDesign("Other");
    saveDesign(other);
    render(<App {...noHash} />);
    await userEvent.click(screen.getByRole("button", { name: "Designs" }));
    const dlg = screen.getByRole("dialog", { name: "Designs" });
    await userEvent.click(within(dlg).getByRole("button", { name: "Delete Other" }));
    expect(within(dlg).getByText(`Delete "Other"? This can't be undone.`)).toBeInTheDocument();
    expect(loadDesign(other.id)).not.toBeNull();
    await userEvent.click(within(dlg).getByRole("button", { name: "Delete" }));
    expect(loadDesign(other.id)).toBeNull();
  });

  it("new, open and rename", async () => {
    render(<App {...noHash} />);
    await userEvent.click(screen.getByRole("button", { name: "Designs" }));
    const dlg = screen.getByRole("dialog", { name: "Designs" });
    await userEvent.click(within(dlg).getByRole("button", { name: "New design" }));
    expect(screen.getByLabelText("Design name")).toHaveValue("Untitled robot");
    expect(listDesigns()).toHaveLength(2);
    await userEvent.click(screen.getByRole("button", { name: "Designs" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Open Obstacle-avoiding car" }));
    expect(screen.getByLabelText("Design name")).toHaveValue("Obstacle-avoiding car");
    await userEvent.click(screen.getByRole("button", { name: "Designs" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Rename Untitled robot" }));
    const field = screen.getByLabelText("New name");
    await userEvent.clear(field);
    await userEvent.type(field, "Bot{Enter}");
    expect(listDesigns().map((d) => d.name)).toContain("Bot");
  });

  it("Escape in the rename field cancels the rename and leaves the dialog open", async () => {
    render(<App {...noHash} />);
    await userEvent.click(screen.getByRole("button", { name: "Designs" }));
    const dlg = screen.getByRole("dialog", { name: "Designs" });
    await userEvent.click(within(dlg).getByRole("button", { name: "Rename Obstacle-avoiding car" }));
    const field = screen.getByLabelText("New name");
    await userEvent.clear(field);
    await userEvent.type(field, "Nope{Escape}");
    expect(screen.queryByLabelText("New name")).toBeNull();
    expect(screen.getByRole("dialog", { name: "Designs" })).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Designs" })).toHaveAttribute("open");
    // The Examples section names the car too: look in the maker's own list.
    expect(within(dlg.querySelector(".design-list")!).getByText("Obstacle-avoiding car")).toBeInTheDocument();
    expect(listDesigns().map((d) => d.name)).toEqual(["Obstacle-avoiding car"]);
  });

  // A79: Escape in the field is the field's; the dialog's own cancel doesn't run.
  it("Escape in the rename field stops the dialog's cancel", async () => {
    render(<App {...noHash} />);
    await userEvent.click(screen.getByRole("button", { name: "Designs" }));
    const dlg = screen.getByRole("dialog", { name: "Designs" });
    await userEvent.click(within(dlg).getByRole("button", { name: "Rename Obstacle-avoiding car" }));
    const field = screen.getByLabelText("New name");
    const e = createEvent.keyDown(field, { key: "Escape" });
    fireEvent(field, e);
    expect(e.defaultPrevented).toBe(true);
  });

  // A81: focus moves into the confirm, and back to the list after it.
  it("moves focus into the delete confirm and back to the list", async () => {
    const other = newDesign("Other");
    saveDesign(other);
    render(<App {...noHash} />);
    await userEvent.click(screen.getByRole("button", { name: "Designs" }));
    const dlg = screen.getByRole("dialog", { name: "Designs" });
    await userEvent.click(within(dlg).getByRole("button", { name: "Delete Other" }));
    const confirm = within(dlg).getByRole("group", { name: "Confirm delete" });
    expect(within(confirm).getByRole("button", { name: "Cancel" })).toHaveFocus();
    await userEvent.click(within(confirm).getByRole("button", { name: "Cancel" }));
    expect(within(dlg).getByRole("button", { name: "Delete Other" })).toHaveFocus();
    await userEvent.click(within(dlg).getByRole("button", { name: "Delete Other" }));
    await userEvent.click(within(dlg).getByRole("button", { name: "Delete" }));
    expect(loadDesign(other.id)).toBeNull();
    expect(within(dlg).getByRole("button", { name: "Open Obstacle-avoiding car" })).toHaveFocus();
  });

  it("deleting the open design closes the dialog and puts focus back on Designs", async () => {
    const other = newDesign("Other");
    saveDesign(other);
    render(<App {...noHash} />);
    await userEvent.click(screen.getByRole("button", { name: "Designs" }));
    const dlg = screen.getByRole("dialog", { name: "Designs" });
    await userEvent.click(within(dlg).getByRole("button", { name: "Delete Obstacle-avoiding car" }));
    await userEvent.click(within(dlg).getByRole("button", { name: "Delete" }));
    expect(screen.queryByRole("dialog", { name: "Designs" })).toBeNull();
    expect(screen.getByLabelText("Design name")).toHaveValue("Other");
    expect(screen.getByRole("button", { name: "Designs" })).toHaveFocus();
  });

  it("imports a JSON file and shows errors inline", async () => {
    render(<App {...noHash} />);
    await userEvent.click(screen.getByRole("button", { name: "Designs" }));
    const input = screen.getByLabelText("Import JSON") as HTMLInputElement;
    const bad = new File(["nope"], "x.json", { type: "application/json" });
    await act(async () => {
      fireEvent.change(input, { target: { files: [bad] } });
    });
    await waitFor(() => expect(within(screen.getByRole("dialog")).getByRole("alert")).toHaveTextContent(/isn't a Vizio design/));
    const good = new File([JSON.stringify(newDesign("Imported"))], "y.json");
    await act(async () => {
      fireEvent.change(input, { target: { files: [good] } });
    });
    await waitFor(() => expect(screen.getByLabelText("Design name")).toHaveValue("Imported"));
  });
});

describe("designs dialog closing (A80)", () => {
  // jsdom has no dialog methods; these behave like a browser's: close() fires "close".
  beforeEach(() => {
    Object.assign(HTMLDialogElement.prototype, {
      showModal(this: HTMLDialogElement) {
        this.setAttribute("open", "");
      },
      close(this: HTMLDialogElement) {
        if (!this.hasAttribute("open")) return;
        this.removeAttribute("open");
        this.dispatchEvent(new Event("close"));
      },
    });
  });
  afterEach(() => {
    delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).showModal;
    delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).close;
  });

  function Harness(p: { onClose(): void; onOpenDesign?(): LoadResult }) {
    const [open, setOpen] = useState(true);
    return (
      <DesignsDialog
        open={open}
        currentId="none"
        onOpenDesign={p.onOpenDesign ?? (() => ({ ok: true }))}
        onRenameCurrent={() => {}}
        onDeletedCurrent={() => {}}
        onNotice={() => {}}
        onClose={() => {
          p.onClose();
          setOpen(false);
        }}
      />
    );
  }

  it("New design shows the store's message and opens nothing when the save fails", async () => {
    const onOpenDesign = vi.fn((): LoadResult => ({ ok: true }));
    const store = {
      ...storeFor(),
      saveDesign: () => ({ ok: false as const, message: "This device is out of space." }),
    };
    render(
      <DesignsDialog
        store={store}
        open
        currentId="none"
        onOpenDesign={onOpenDesign}
        onRenameCurrent={() => {}}
        onDeletedCurrent={() => {}}
        onNotice={() => {}}
        onClose={() => {}}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "New design" }));
    expect(screen.getByRole("alert")).toHaveTextContent("This device is out of space.");
    expect(onOpenDesign).not.toHaveBeenCalled();
  });

  it("calls onClose once for the Close button", async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("calls onClose once for Escape (the dialog's cancel, then its close)", () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    const dlg = screen.getByRole("dialog", { name: "Designs" }) as HTMLDialogElement;
    const cancel = new Event("cancel", { cancelable: true });
    act(() => {
      dlg.dispatchEvent(cancel);
      if (!cancel.defaultPrevented) dlg.close();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("calls onClose once after opening a design", async () => {
    saveDesign(newDesign("Other"));
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    await userEvent.click(screen.getByRole("button", { name: "Open Other" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("share", () => {
  // A82: the polite region is there before its text, so the text is announced.
  it("announces Link copied in a region that was already mounted", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<App {...noHash} />);
    const region = document.querySelector("[data-notices]")!;
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveTextContent("");
    await userEvent.click(screen.getByRole("button", { name: "Share" }));
    expect(await screen.findByText("Link copied")).toBeInTheDocument();
    expect(document.querySelector("[data-notices]")).toBe(region);
    expect(region).toHaveTextContent("Link copied");
  });

  it("copies a link", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<App {...noHash} />);
    await userEvent.click(screen.getByRole("button", { name: "Share" }));
    expect(await screen.findByText("Link copied")).toBeInTheDocument();
    expect(writeText.mock.calls[0][0]).toContain("#d=");
  });

  it("falls back to a selectable field", async () => {
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    render(<App {...noHash} />);
    await userEvent.click(screen.getByRole("button", { name: "Share" }));
    const field = await screen.findByLabelText("Copy this link");
    expect(field).toHaveAttribute("readonly");
    expect((field as HTMLInputElement).value).toContain("#d=");
  });
});

describe("empty design", () => {
  it("shows the start panel", async () => {
    const d = newDesign("Empty");
    saveDesign(d);
    setLastOpened(d.id);
    writeTutorial({ answer: "dismissed" });
    render(<App {...noHash} />);
    expect(screen.getByRole("button", { name: "Pick a board" })).toBeInTheDocument();
  });
});

describe("deleting the open design", () => {
  afterEach(() => vi.useRealTimers());
  it("does not revive it from a pending save", () => {
    vi.useFakeTimers();
    const other = newDesign("Other");
    saveDesign(other);
    render(<App {...noHash} />);
    const openId = lastOpenedId()!;
    fireEvent.click(screen.getByRole("button", { name: "Designs" }));
    const dlg = screen.getByRole("dialog", { name: "Designs" });
    fireEvent.click(within(dlg).getByRole("button", { name: "Rename Obstacle-avoiding car" }));
    const field = screen.getByLabelText("New name");
    fireEvent.change(field, { target: { value: "Renamed" } });
    fireEvent.keyDown(field, { key: "Enter" });
    fireEvent.click(within(dlg).getByRole("button", { name: "Delete Renamed" }));
    fireEvent.click(within(dlg).getByRole("button", { name: "Delete" }));
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(loadDesign(openId)).toBeNull();
  });
});

describe("startup and other tabs (I7)", () => {
  it("first visit then an edit saves without a false conflict", async () => {
    render(<App {...noHash} />);
    const id = lastOpenedId()!;
    await new Promise((r) => setTimeout(r, 5));
    const input = screen.getByLabelText("Design name");
    fireEvent.change(input, { target: { value: "Edited" } });
    fireEvent.blur(input);
    await waitFor(() => expect(loadDesign(id)!.name).toBe("Edited"));
    expect(screen.getByRole("status")).toHaveTextContent("Saved on this device");
  });
});

describe("read-only status (I8)", () => {
  it("says the shared design isn't saved and disables adding parts", async () => {
    const { hash } = await sharedHash();
    render(<App getHash={() => hash} clearHash={vi.fn()} />);
    await screen.findByText("You're viewing a shared design.");
    const reason = "Not saved — make your own copy to keep it.";
    expect(screen.getByRole("status")).toHaveTextContent(reason);
    const library = screen.getByRole("complementary", { name: "Parts library" });
    const adds = within(library).getAllByRole("button").filter((b) => b.classList.contains("library-item"));
    expect(adds.length).toBeGreaterThan(0);
    for (const b of adds) {
      expect(b).toBeDisabled();
      expect(b).toHaveAttribute("title", reason);
    }
  });
});

describe("shared links in an open tab (I9)", () => {
  function mutableHash(start = "") {
    let hash = start;
    const clearHash = vi.fn(() => {
      hash = "";
    });
    return {
      props: { getHash: () => hash, clearHash },
      clearHash,
      go(next: string) {
        hash = next;
        act(() => {
          window.dispatchEvent(new HashChangeEvent("hashchange"));
        });
      },
    };
  }

  it("opens a shared link pasted into an open tab, saving the open design first", async () => {
    const h = mutableHash();
    render(<App {...h.props} />);
    const id = lastOpenedId()!;
    const input = screen.getByLabelText("Design name");
    fireEvent.change(input, { target: { value: "Mine, edited" } });
    fireEvent.blur(input);
    const { hash } = await sharedHash();
    h.go(hash);
    expect(loadDesign(id)!.name).toBe("Mine, edited");
    expect(await screen.findByText("You're viewing a shared design.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("Design name")).toHaveAttribute("readonly"));
    expect(screen.getByLabelText("Design name")).toHaveValue("Obstacle-avoiding car");
  });

  it("shows an error for a bad link and clears the hash", async () => {
    const h = mutableHash();
    render(<App {...h.props} />);
    h.go("#d=!!!");
    expect(await screen.findByRole("alert")).toHaveTextContent(/This link/);
    expect(h.clearHash).toHaveBeenCalled();
    expect(screen.getByLabelText("Design name")).not.toHaveAttribute("readonly");
  });

  it("shows the legacy notice for an old link", () => {
    const h = mutableHash();
    render(<App {...h.props} />);
    h.go("#c=abc");
    expect(screen.getByText(LEGACY_LINK_MESSAGE)).toBeInTheDocument();
  });

  it("clears the hash when leaving the shared view through Designs", async () => {
    const mine = newDesign("Mine");
    saveDesign(mine);
    const { hash } = await sharedHash();
    const h = mutableHash(hash);
    render(<App {...h.props} />);
    await screen.findByText("You're viewing a shared design.");
    await userEvent.click(screen.getByRole("button", { name: "Designs" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Open Mine" }));
    expect(h.clearHash).toHaveBeenCalled();
    expect(screen.queryByText("You're viewing a shared design.")).toBeNull();
  });

  it("clears the hash after a bad link at startup", async () => {
    const h = mutableHash("#d=!!!");
    render(<App {...h.props} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/This link/);
    expect(h.clearHash).toHaveBeenCalled();
  });
});

describe("opening another design while saving fails (A60)", () => {
  const failing = () => ({
    saveDesign: vi.fn(() => ({ ok: false, message: "Couldn't save on this device. Export a JSON backup to keep your work." }) as const),
  });
  const UNSAVED = UNSAVED_OPEN_MESSAGE;
  /** Saving fails for the open design only (its record is the one too big, say); others save. */
  const failingFor = (id: string) => ({
    saveDesign: vi.fn((d: Design) =>
      d.id === id ? ({ ok: false, message: "Couldn't save on this device." } as const) : saveDesign(d),
    ),
  });
  const names = () => listDesigns().map((x) => x.name).sort();

  it("keeps the refusal copy within 160 characters", () => {
    expect(UNSAVED_OPEN_MESSAGE.length).toBeLessThanOrEqual(160);
    expect(CONFLICT_OPEN_MESSAGE.length).toBeLessThanOrEqual(160);
  });

  it("Open anyway opens the other design and drops the edits", async () => {
    const mine = newDesign("Mine");
    const other = newDesign("Other");
    saveDesign(other);
    render(<App initial={mine} store={failingFor(mine.id)} {...noHash} />);
    editName("Mine, edited");
    await userEvent.click(screen.getByRole("button", { name: "Designs" }));
    const dlg = screen.getByRole("dialog", { name: "Designs" });
    await userEvent.click(within(dlg).getByRole("button", { name: "Open Other" }));
    expect(screen.getByLabelText("Design name")).toHaveValue("Mine, edited");
    await userEvent.click(within(dlg).getByRole("button", { name: OPEN_ANYWAY }));
    expect(screen.queryByRole("dialog", { name: "Designs" })).toBeNull();
    expect(screen.getByLabelText("Design name")).toHaveValue("Other");
    expect(screen.getByRole("status")).toHaveTextContent("Saved on this device");
    expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
  });

  // T8: a refused design deleted or renamed in the dialog has no stale
  // "Open anyway" left to bring back its old copy.
  it("deleting or renaming the refused design clears its Open anyway", async () => {
    const mine = newDesign("Mine");
    for (const action of ["delete", "rename"] as const) {
      localStorage.clear();
      const other = newDesign("Other");
      saveDesign(other);
      const r = render(<App initial={mine} store={failingFor(mine.id)} {...noHash} />);
      editName("Mine, edited");
      await userEvent.click(screen.getByRole("button", { name: "Designs" }));
      const dlg = screen.getByRole("dialog", { name: "Designs" });
      await userEvent.click(within(dlg).getByRole("button", { name: "Open Other" }));
      expect(within(dlg).getByRole("button", { name: OPEN_ANYWAY })).toBeInTheDocument();
      if (action === "delete") {
        await userEvent.click(within(dlg).getByRole("button", { name: "Delete Other" }));
        await userEvent.click(within(within(dlg).getByRole("group", { name: "Confirm delete" })).getByRole("button", { name: "Delete" }));
        expect(loadDesign(other.id)).toBeNull();
      } else {
        await userEvent.click(within(dlg).getByRole("button", { name: "Rename Other" }));
        const field = within(dlg).getByRole("textbox", { name: "New name" });
        await userEvent.clear(field);
        await userEvent.type(field, "Renamed{Enter}");
        expect(loadDesign(other.id)?.name).toBe("Renamed");
      }
      expect(within(dlg).queryByRole("button", { name: OPEN_ANYWAY }), action).toBeNull();
      r.unmount();
    }
  });

  it("a refused New design leaves the list unchanged", async () => {
    const mine = newDesign("Mine");
    saveDesign(mine);
    render(<App initial={mine} store={failingFor(mine.id)} {...noHash} />);
    editName("Mine, edited");
    const before = names();
    await userEvent.click(screen.getByRole("button", { name: "Designs" }));
    const dlg = screen.getByRole("dialog", { name: "Designs" });
    await userEvent.click(within(dlg).getByRole("button", { name: "New design" }));
    expect(within(dlg).getByRole("alert")).toHaveTextContent(UNSAVED);
    expect(names()).toEqual(before);
    expect(within(dlg).queryByText("Untitled robot")).toBeNull();
    // Choosing to drop the edits makes and opens it after all.
    await userEvent.click(within(dlg).getByRole("button", { name: OPEN_ANYWAY }));
    expect(screen.getByLabelText("Design name")).toHaveValue("Untitled robot");
    expect(names()).toEqual([...before, "Untitled robot"].sort());
  });

  it("a refused Import leaves the list unchanged", async () => {
    const mine = newDesign("Mine");
    saveDesign(mine);
    render(<App initial={mine} store={failingFor(mine.id)} {...noHash} />);
    editName("Mine, edited");
    const before = names();
    await userEvent.click(screen.getByRole("button", { name: "Designs" }));
    const dlg = screen.getByRole("dialog", { name: "Designs" });
    const file = new File([JSON.stringify(newDesign("Imported"))], "y.json");
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Import JSON"), { target: { files: [file] } });
    });
    await waitFor(() => expect(within(dlg).getByRole("alert")).toHaveTextContent(UNSAVED));
    expect(names()).toEqual(before);
    expect(screen.getByLabelText("Design name")).toHaveValue("Mine, edited");
    await userEvent.click(within(dlg).getByRole("button", { name: OPEN_ANYWAY }));
    expect(screen.getByLabelText("Design name")).toHaveValue("Imported");
    expect(names()).toEqual([...before, "Imported"].sort());
  });

  it("Open anyway on a refused shared link opens it, dropping the edits", async () => {
    const mine = newDesign("Mine");
    let hash = "";
    render(<App initial={mine} store={failingFor(mine.id)} getHash={() => hash} clearHash={() => (hash = "")} />);
    editName("Mine, edited");
    hash = (await sharedHash()).hash;
    act(() => {
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(UNSAVED);
    await userEvent.click(within(alert).getByRole("button", { name: OPEN_ANYWAY }));
    expect(await screen.findByText("You're viewing a shared design.")).toBeInTheDocument();
    expect(screen.getByLabelText("Design name")).toHaveValue("Obstacle-avoiding car");
    expect(screen.getByLabelText("Design name")).toHaveAttribute("readonly");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  // T8: the shared view opened by Open anyway keeps its link in the address,
  // so a reload opens it again, as for any other shared view.
  it("Open anyway on a refused pasted link puts the link back in the address", async () => {
    const mine = newDesign("Mine");
    let hash = "";
    const setHash = vi.fn((h: string) => (hash = h));
    render(
      <App initial={mine} store={failingFor(mine.id)} getHash={() => hash} clearHash={() => (hash = "")} setHash={setHash} />,
    );
    editName("Mine, edited");
    const link = (await sharedHash()).hash;
    hash = link;
    act(() => {
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    const alert = await screen.findByRole("alert");
    expect(hash).toBe("");
    await userEvent.click(within(alert).getByRole("button", { name: OPEN_ANYWAY }));
    expect(await screen.findByText("You're viewing a shared design.")).toBeInTheDocument();
    expect(setHash).toHaveBeenCalledWith(link);
    expect(hash).toBe(link);
  });

  it("a refused pasted link's Open anyway goes away when another design opens", async () => {
    const mine = newDesign("Mine");
    const other = newDesign("Other");
    saveDesign(other);
    let hash = "";
    render(<App initial={mine} store={failingFor(mine.id)} getHash={() => hash} clearHash={() => (hash = "")} />);
    editName("Mine, edited");
    hash = (await sharedHash()).hash;
    act(() => {
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await screen.findByRole("alert");
    await userEvent.click(screen.getByRole("button", { name: "Designs" }));
    const dlg = screen.getByRole("dialog", { name: "Designs" });
    await userEvent.click(within(dlg).getByRole("button", { name: "Open Other" }));
    await userEvent.click(within(dlg).getByRole("button", { name: OPEN_ANYWAY }));
    expect(screen.getByLabelText("Design name")).toHaveValue("Other");
    expect(screen.queryByRole("button", { name: OPEN_ANYWAY })).toBeNull();
    expect(screen.queryByText("You're viewing a shared design.")).toBeNull();
  });

  function editName(to: string) {
    const input = screen.getByLabelText("Design name");
    fireEvent.change(input, { target: { value: to } });
    fireEvent.blur(input);
  }

  it("the designs dialog stays open, says why, and the edits stay", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const other = newDesign("Other");
      saveDesign(other);
      render(<App initial={newDesign("Mine")} store={failing()} {...noHash} />);
      editName("Mine, edited");
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(screen.getByRole("status")).toHaveTextContent("Couldn't save");
      fireEvent.click(screen.getByRole("button", { name: "Designs" }));
      const dlg = screen.getByRole("dialog", { name: "Designs" });
      fireEvent.click(within(dlg).getByRole("button", { name: "Open Other" }));
      expect(screen.getByRole("dialog", { name: "Designs" })).toHaveAttribute("open");
      expect(within(dlg).getByRole("alert")).toHaveTextContent(UNSAVED);
      expect(screen.getByLabelText("Design name")).toHaveValue("Mine, edited");
      expect(screen.getByRole("status")).toHaveTextContent("Couldn't save");
    } finally {
      vi.useRealTimers();
    }
  });

  it("a shared link pasted into the tab isn't opened over the edits, and says why", async () => {
    let hash = "";
    const clearHash = vi.fn(() => {
      hash = "";
    });
    render(<App initial={newDesign("Mine")} store={failing()} getHash={() => hash} clearHash={clearHash} />);
    editName("Mine, edited");
    hash = (await sharedHash()).hash;
    act(() => {
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(UNSAVED);
    expect(screen.getByLabelText("Design name")).toHaveValue("Mine, edited");
    expect(screen.getByLabelText("Design name")).not.toHaveAttribute("readonly");
    expect(screen.queryByText("You're viewing a shared design.")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Couldn't save");
    expect(clearHash).toHaveBeenCalled();
  });
});

describe("an injected store (A84)", () => {
  function memoryStore() {
    const data = new Map<string, string>();
    const mem: Storage = {
      get length() {
        return data.size;
      },
      key: (i) => [...data.keys()][i] ?? null,
      getItem: (k) => (data.has(k) ? data.get(k)! : null),
      setItem: (k, v) => void data.set(k, String(v)),
      removeItem: (k) => void data.delete(k),
      clear: () => data.clear(),
    };
    return { mem, store: storeFor(mem) };
  }

  it("is the only storage the app reads and writes", async () => {
    const { mem, store } = memoryStore();
    const mine = newDesign("Mine");
    const other = newDesign("Other");
    store.saveDesign(mine);
    store.saveDesign(other);
    store.setLastOpened(mine.id);
    render(<App store={store} {...noHash} />);
    expect(screen.getByLabelText("Design name")).toHaveValue("Mine");
    await userEvent.click(screen.getByRole("button", { name: "Designs" }));
    const dlg = screen.getByRole("dialog", { name: "Designs" });
    expect(within(dlg).getByRole("button", { name: "Open Other" })).toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole("button", { name: "Open Other" }));
    expect(screen.getByLabelText("Design name")).toHaveValue("Other");
    expect(store.lastOpenedId()).toBe(other.id);
    await userEvent.click(screen.getByRole("button", { name: "Designs" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "New design" }));
    expect(store.listDesigns()).toHaveLength(3);
    await userEvent.click(screen.getByRole("button", { name: "Designs" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete Mine" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
    expect(store.loadDesign(mine.id)).toBeNull();
    expect(mem.length).toBeGreaterThan(0);
    expect(localStorage.length).toBe(0);
  });

  it("starts a first visit in the injected store", () => {
    const { store } = memoryStore();
    render(<App store={store} {...noHash} />);
    expect(store.listDesigns().map((d) => d.name)).toEqual(["Obstacle-avoiding car"]);
    expect(store.lastOpenedId()).toBe(store.listDesigns()[0].id);
    expect(localStorage.length).toBe(0);
  });
});
