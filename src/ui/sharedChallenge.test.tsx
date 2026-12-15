// A teacher's own "Find the fault" challenge, as a link: offered only for a
// design with something wrong in it, opened as a fresh editable copy that
// hides its warnings, with its own hint ladder, kept by design id.

import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { challengeDef } from "../challenges/defs";
import { decodeChallenge, encodeChallenge } from "../challenges/link";
import { CHALLENGE_KEY, emptyChallenges, readChallenges, runOf, startSharedRun, writeChallenges, type SharedChallenge } from "../challenges/memory";
import { runChecks } from "../checks";
import { deletePart } from "../design/commands";
import type { Design } from "../design/types";
import { CHALLENGE_TEXT } from "../i18n/challenges";
import { CHALLENGE_LEAD } from "../i18n/challengesLead";
import { LangProvider } from "../i18n/LangProvider";
import { PART_TEXT_NAMES, strayEnglish } from "../i18n/testing";
import { encodeShare } from "../share/share";
import { listDesigns, saveDesign, setLastOpened } from "../storage/store";

beforeEach(() => localStorage.clear());

const noHash = { getHash: () => "", clearHash: vi.fn() };
const en = CHALLENGE_TEXT.en;
const badge = () => document.querySelector(".warn-badge");
const card = () => screen.queryByRole("region", { name: "Challenge" });
const BASE = "http://localhost/";
const faulty = () => challengeDef("bump-button").build("en");
const hashOf = (link: string) => link.slice(link.indexOf("#"));

async function linkFor(title = "Mend the bumper", hint?: string, d: Design = faulty()) {
  return hashOf(await encodeChallenge({ design: d, title, hint }, BASE));
}

/** The app opened on a teacher's link. */
async function openLink(hash: string, clearHash = vi.fn()) {
  render(<App getHash={() => hash} clearHash={clearHash} />);
  return { clearHash, card: await screen.findByRole("region", { name: "Challenge" }) };
}

describe("opening a challenge link", () => {
  it("opens a fresh editable copy that is a challenge, with the warnings hidden and the teacher's title", async () => {
    const d = faulty();
    const { clearHash, card: c } = await openLink(await linkFor("Mend the bumper", undefined, d));
    expect(within(c).getByRole("heading", { name: "Mend the bumper" })).toBeInTheDocument();
    expect(c).toHaveTextContent(en.card.shared);
    expect(badge()).toBeNull();
    expect(screen.getByText(CHALLENGE_LEAD.en.hiddenNote)).toBeInTheDocument();
    expect(document.querySelector('[data-warning="true"]')).toBeNull();
    expect(clearHash).toHaveBeenCalled();
    // A new design id, saved, editable (no read-only banner), and the run kept under it.
    const run = readChallenges().runs[0];
    expect(run.id).toBe("shared");
    expect(run.design).not.toBe(d.id);
    expect(listDesigns().some((s) => s.id === run.design)).toBe(true);
    expect(screen.queryByText(/read-only|view-only/i)).toBeNull();
    expect(run.shared?.types).toEqual(d.parts.map((p) => p.type));
  });

  it("each opening is its own copy", async () => {
    const hash = await linkFor();
    const a = await openLink(hash);
    const first = readChallenges().runs[0].design;
    a.card.remove();
    render(<App getHash={() => hash} clearHash={vi.fn()} />);
    await waitFor(() => expect(readChallenges().runs.length).toBe(2));
    expect(readChallenges().runs.map((r) => r.design)).toContain(first);
    expect(new Set(readChallenges().runs.map((r) => r.design)).size).toBe(2);
  });

  it("a bad link says so plainly and starts nothing", async () => {
    render(<App getHash={() => "#f=p.AAAA"} clearHash={vi.fn()} />);
    expect(await screen.findByText(/damaged/i)).toBeInTheDocument();
    expect(card()).toBeNull();
    expect(readChallenges().runs).toEqual([]);
  });

  it("an old #d= link opens read-only, as ever, and is no challenge", async () => {
    const link = await encodeShare(faulty(), BASE);
    render(<App getHash={() => hashOf(link)} clearHash={vi.fn()} />);
    await screen.findByText(/read-only|Read-only|shared/i);
    expect(card()).toBeNull();
    expect(badge()).not.toBeNull();
    expect(readChallenges().runs).toEqual([]);
  });

  it("says so, and starts nothing, when this browser will not keep a challenge", async () => {
    const hash = await linkFor();
    const real = Storage.prototype.setItem;
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, k: string, v: string) {
      if (k === CHALLENGE_KEY) throw new Error("full");
      return real.call(this, k, v);
    });
    try {
      render(<App getHash={() => hash} clearHash={vi.fn()} />);
      expect(await screen.findByText(CHALLENGE_LEAD.en.noStorage)).toBeInTheDocument();
      expect(card()).toBeNull();
    } finally {
      set.mockRestore();
    }
  });
});

describe("the hint ladder", () => {
  it("the author's hint, then the part, then the warning, which ends the hiding", async () => {
    const d = faulty();
    const { card: c } = await openLink(await linkFor("T", "Check the button's wiring", d));
    const designId = readChallenges().runs[0].design;
    expect(c).not.toHaveTextContent("Hint from its author");
    await userEvent.click(within(c).getByRole("button", { name: "Hint" }));
    expect(c).toHaveTextContent("Hint from its author: Check the button's wiring");
    expect(badge()).toBeNull();
    await userEvent.click(within(c).getByRole("button", { name: "Another hint" }));
    const w = runChecks(d)[0];
    const names = w.parts.map((id) => d.parts.find((p) => p.id === id)!.name);
    expect(c).toHaveTextContent(en.card.partsAre(names));
    expect(badge()).toBeNull();
    expect(runOf(readChallenges(), designId)?.hints).toBe(2);
    await userEvent.click(within(c).getByRole("button", { name: "Show the warning" }));
    expect(c).toHaveTextContent(w.what);
    expect(within(c).queryByRole("button", { name: /hint|Show the warning/i })).toBeNull();
    expect(badge()).not.toBeNull();
    expect(runOf(readChallenges(), designId)?.hints).toBe(3);
  });

  it("without a hint of its own, the first hint is the check's name", async () => {
    const { card: c } = await openLink(await linkFor("T"));
    await userEvent.click(within(c).getByRole("button", { name: "Hint" }));
    expect(c).toHaveTextContent(en.card.checkIs(en.checks["switch-same-side"]));
  });
});

/** A saved design that is a teacher's challenge, as the app resumes it. */
function resumeShared(design: Design, shared: SharedChallenge, hints = 0): Design {
  const d = { ...design, id: crypto.randomUUID() };
  saveDesign(d);
  setLastOpened(d.id);
  let m = startSharedRun(emptyChallenges(), d.id, shared);
  m = { ...m, runs: m.runs.map((r) => ({ ...r, hints: hints as 0 | 1 | 2 | 3 })) };
  writeChallenges(m);
  return d;
}

describe("solving and resuming", () => {
  const base = faulty();
  const shared = (over: Partial<SharedChallenge> = {}): SharedChallenge => ({ title: "Mend the bumper", types: base.parts.map((p) => p.type), ...over });

  it("resumes after a reload with its title and hints", async () => {
    resumeShared(base, shared({ hint: "Look at the button" }), 1);
    render(<App {...noHash} />);
    const c = await screen.findByRole("region", { name: "Challenge" });
    expect(c).toHaveTextContent("Mend the bumper");
    expect(c).toHaveTextContent("Hint from its author: Look at the button");
    expect(badge()).toBeNull();
  });

  it("says not yet while the fault is there", async () => {
    resumeShared(base, shared());
    render(<App {...noHash} />);
    const c = await screen.findByRole("region", { name: "Challenge" });
    await userEvent.click(within(c).getByRole("button", { name: "Check my wiring" }));
    expect(c).toHaveTextContent("Not fixed yet. Something is still wrong.");
  });

  it("is solved when the checks are quiet and every starting part is there: the hints used, no done mark", async () => {
    resumeShared(challengeDef("bump-button").fix(base), shared(), 2);
    render(<App {...noHash} />);
    const c = await screen.findByRole("region", { name: "Challenge" });
    await userEvent.click(within(c).getByRole("button", { name: "Check my wiring" }));
    expect(c).toHaveTextContent(en.card.solved);
    expect(c).toHaveTextContent("2 hints used.");
    expect(c).toHaveTextContent("Mend the bumper");
    expect(readChallenges()).toEqual({ runs: [], done: {} });
    expect(badge()).toHaveTextContent("No problems");
  });

  it("is not solved by deleting a part", async () => {
    const fixed = challengeDef("bump-button").fix(base);
    const button = fixed.parts.find((p) => p.type.includes("button"))!;
    resumeShared(deletePart(fixed, button.id), shared());
    render(<App {...noHash} />);
    const c = await screen.findByRole("region", { name: "Challenge" });
    await userEvent.click(within(c).getByRole("button", { name: "Check my wiring" }));
    expect(c).toHaveTextContent("A part the robot started with is gone");
  });

  it("stopping ends the run and keeps the design", async () => {
    const d = resumeShared(base, shared());
    render(<App {...noHash} />);
    const c = await screen.findByRole("region", { name: "Challenge" });
    await userEvent.click(within(c).getByRole("button", { name: "Stop the challenge" }));
    expect(card()).toBeNull();
    expect(readChallenges().runs).toEqual([]);
    expect(listDesigns().some((s) => s.id === d.id)).toBe(true);
    expect(badge()).not.toBeNull();
  });

  it("never runs in a shared, read-only design, whatever this device remembers", async () => {
    const d = faulty();
    writeChallenges(startSharedRun(emptyChallenges(), d.id, shared()));
    const link = await encodeShare(d, BASE);
    render(<App getHash={() => hashOf(link)} clearHash={vi.fn()} />);
    await screen.findByText(/read-only|Read-only|shared/i);
    expect(card()).toBeNull();
    expect(badge()).not.toBeNull();
  });
});

describe("offering it", () => {
  const exportItems = async () => {
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    return screen.getAllByRole("menuitem").map((x) => x.textContent);
  };
  const OFFER = CHALLENGE_LEAD.en.shareMenu;

  it("is offered for a design with a warning", async () => {
    const d = faulty();
    saveDesign(d);
    setLastOpened(d.id);
    render(<App {...noHash} />);
    await screen.findByRole("button", { name: "Export" });
    expect(await exportItems()).toContain(OFFER);
  });

  it("is not offered when nothing is wrong", async () => {
    const d = challengeDef("bump-button").fix(faulty());
    saveDesign(d);
    setLastOpened(d.id);
    render(<App {...noHash} />);
    await screen.findByRole("button", { name: "Export" });
    expect(await exportItems()).not.toContain(OFFER);
  });

  it("is not offered for a read-only design", async () => {
    const link = await encodeShare(faulty(), BASE);
    render(<App getHash={() => hashOf(link)} clearHash={vi.fn()} />);
    await screen.findByText(/read-only|Read-only|shared/i);
    expect(await exportItems()).not.toContain(OFFER);
  });

  it("is not offered while a challenge is running", async () => {
    await openLink(await linkFor());
    expect(await exportItems()).not.toContain(OFFER);
  });

  it("makes a link from a title and a hint, copies it, and says what it holds", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const d = faulty();
    saveDesign(d);
    setLastOpened(d.id);
    render(<App {...noHash} />);
    await screen.findByRole("button", { name: "Export" });
    await exportItems();
    await userEvent.click(screen.getByRole("menuitem", { name: OFFER }));
    const dlg = await screen.findByRole("dialog", { name: en.share.title });
    const title = within(dlg).getByLabelText(en.share.titleLabel);
    await waitFor(() => expect(title).toHaveValue(d.name));
    await userEvent.clear(title);
    // A title is required.
    expect(within(dlg).getByRole("button", { name: en.share.make })).toBeDisabled();
    await userEvent.type(title, "Fix my bumper");
    await userEvent.type(within(dlg).getByLabelText(en.share.hintLabel), "It is the button");
    expect(dlg).toHaveTextContent(en.share.holds);
    await userEvent.click(within(dlg).getByRole("button", { name: en.share.make }));
    expect(await within(dlg).findByText(en.share.copied)).toBeInTheDocument();
    const link = writeText.mock.calls[0][0] as string;
    expect(link).toContain("#f=");
    const back = await decodeChallenge(link.slice(link.indexOf("#f=") + 3));
    expect(back.title).toBe("Fix my bumper");
    expect(back.hint).toBe("It is the button");
    expect(back.design.parts).toHaveLength(d.parts.length);
  });

  it("shows the link to copy by hand when the browser will not copy it", async () => {
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    const d = faulty();
    saveDesign(d);
    setLastOpened(d.id);
    render(<App {...noHash} />);
    await screen.findByRole("button", { name: "Export" });
    await exportItems();
    await userEvent.click(screen.getByRole("menuitem", { name: OFFER }));
    const dlg = await screen.findByRole("dialog", { name: en.share.title });
    await userEvent.click(within(dlg).getByRole("button", { name: en.share.make }));
    const box = await within(dlg).findByLabelText(en.share.copyThis);
    expect((box as HTMLInputElement).value).toContain("#f=");
  });
});

describe("in Chinese", () => {
  it("the card and the dialog have no stray English", async () => {
    const zh = CHALLENGE_TEXT.zh;
    const d = faulty();
    const names = [...PART_TEXT_NAMES, ...d.parts.map((p) => p.name)];
    const hash = await linkFor("修好保险杠", "看看按钮", d);
    render(
      <LangProvider initial="zh">
        <App getHash={() => hash} clearHash={vi.fn()} />
      </LangProvider>,
    );
    const c = await screen.findByRole("region", { name: "挑战" });
    expect(c).toHaveTextContent("修好保险杠");
    expect(c).toHaveTextContent(zh.card.shared);
    await userEvent.click(within(c).getByRole("button", { name: zh.card.hintOne }));
    await userEvent.click(within(c).getByRole("button", { name: zh.card.hintMore }));
    expect(strayEnglish((c.textContent ?? "").replace("修好保险杠", ""), names)).toEqual([]);
    await act(async () => {});
  });

  it("the share dialog has no stray English", async () => {
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    const d = challengeDef("bump-button").build("zh");
    saveDesign(d);
    setLastOpened(d.id);
    render(
      <LangProvider initial="zh">
        <App {...noHash} />
      </LangProvider>,
    );
    await userEvent.click(await screen.findByRole("button", { name: "导出" }));
    await userEvent.click(screen.getByRole("menuitem", { name: CHALLENGE_LEAD.zh.shareMenu }));
    const dlg = await screen.findByRole("dialog", { name: CHALLENGE_TEXT.zh.share.title });
    expect(strayEnglish(dlg.textContent ?? "", [...PART_TEXT_NAMES])).toEqual([]);
  });
});
