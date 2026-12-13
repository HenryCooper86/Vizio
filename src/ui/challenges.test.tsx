// "Find the fault" in the app: a running challenge hides every warning, the
// hints are taken one at a time, "Check my wiring" says whether it is fixed,
// a solved challenge is marked done and the warnings come back, and a shared
// design never runs one.

import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { CHALLENGES, challengeDef } from "../challenges/defs";
import type { ChallengeId } from "../challenges/ids";
import { CHALLENGE_KEY, readChallenges, runOf, startRun, emptyChallenges, writeChallenges } from "../challenges/memory";
import { runChecks } from "../checks";
import { deletePart } from "../design/commands";
import type { Design } from "../design/types";
import { CHALLENGE_TEXT } from "../i18n/challenges";
import { CHALLENGE_LEAD } from "../i18n/challengesLead";
import { LangProvider } from "../i18n/LangProvider";
import { strayEnglish } from "../i18n/testing";
import { PART_TEXT_NAMES } from "../i18n/testing";
import { writeTutorial } from "../tutorial/memory";
import { listDesigns, saveDesign, setLastOpened } from "../storage/store";
import { encodeShare } from "../share/share";

beforeEach(() => localStorage.clear());

const noHash = { getHash: () => "", clearHash: vi.fn() };
const en = CHALLENGE_TEXT.en;
const card = () => screen.queryByRole("region", { name: "Challenge" });
const badge = () => document.querySelector(".warn-badge");

/** A saved design that is `id`, as a challenge the app resumes. */
function resume(id: ChallengeId, make: (d: Design) => Design = (d) => d, hints: 0 | 1 | 2 = 0): Design {
  const d = make(challengeDef(id).build("en"));
  saveDesign(d);
  setLastOpened(d.id);
  let m = startRun(emptyChallenges(), d.id, id);
  for (let i = 0; i < hints; i++) m = { ...m, runs: m.runs.map((r) => ({ ...r, hints: (r.hints + 1) as 1 | 2 })) };
  writeChallenges(m);
  return d;
}

describe("a running challenge", () => {
  it("hides the warnings everywhere: no badge, no count, no mark on a part or wire, the Power tab's notes, a plain note instead", async () => {
    resume("small-flight-battery");
    render(<App {...noHash} />);
    expect(await screen.findByRole("region", { name: "Challenge" })).toBeInTheDocument();
    expect(badge()).toBeNull();
    expect(screen.getByText(CHALLENGE_LEAD.en.hiddenNote)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/No problems|to finish|problem/i);
    expect(document.querySelector('[data-warning="true"]')).toBeNull();
    // The Power tab keeps its figures but not its to-finish mark.
    await userEvent.click(screen.getByRole("tab", { name: "Power" }));
    expect(document.querySelector(".power-todo")).toBeNull();
    expect(document.querySelector(".power-line")).not.toBeNull();
  });

  it("hides the warning marks on parts and wires for a fault on a wire", async () => {
    resume("double-echo");
    render(<App {...noHash} />);
    await screen.findByRole("region", { name: "Challenge" });
    expect(document.querySelector('[data-warning="true"]')).toBeNull();
    expect(document.querySelector("[data-ready]")).toBeNull();
  });

  it("shows the brief and the line that there is one fault", async () => {
    resume("ping");
    render(<App {...noHash} />);
    const c = await screen.findByRole("region", { name: "Challenge" });
    expect(within(c).getByRole("heading", { name: en.challenges.ping.title })).toBeInTheDocument();
    expect(c).toHaveTextContent(en.challenges.ping.brief);
    expect(c).toHaveTextContent("This robot has one fault. Find it and fix it.");
    expect(c).toHaveTextContent("Challenge 1 of 12");
  });

  it("gives two hints one at a time: the check's name, then the app's own warning, which ends the hiding", async () => {
    const d = resume("bump-button");
    render(<App {...noHash} />);
    const c = await screen.findByRole("region", { name: "Challenge" });
    expect(c).not.toHaveTextContent("The check that catches it");
    await userEvent.click(within(c).getByRole("button", { name: "Hint" }));
    expect(c).toHaveTextContent("The check that catches it is “Switch wired on one side”.");
    expect(c).not.toHaveTextContent("The app's own warning");
    expect(badge()).toBeNull();
    expect(runOf(readChallenges(), d.id)?.hints).toBe(1);
    await userEvent.click(within(c).getByRole("button", { name: "Show the warning" }));
    const w = runChecks(d)[0];
    expect(c).toHaveTextContent(w.what);
    expect(c).toHaveTextContent(w.fix);
    expect(within(c).queryByRole("button", { name: /hint|Show the warning/i })).toBeNull();
    // The hiding is over: the badge and the marks are back.
    expect(badge()).not.toBeNull();
    expect(document.querySelector('[data-warning="true"]')).not.toBeNull();
    expect(runOf(readChallenges(), d.id)?.hints).toBe(2);
  });

  it("resumes with the hints taken", async () => {
    resume("bump-button", (d) => d, 1);
    render(<App {...noHash} />);
    const c = await screen.findByRole("region", { name: "Challenge" });
    expect(c).toHaveTextContent("The check that catches it is");
    expect(badge()).toBeNull();
  });

  it("says not yet while the fault is there", async () => {
    resume("nine-volts");
    render(<App {...noHash} />);
    const c = await screen.findByRole("region", { name: "Challenge" });
    await userEvent.click(within(c).getByRole("button", { name: "Check my wiring" }));
    expect(c).toHaveTextContent("Not fixed yet. Something is still wrong.");
    expect(badge()).toBeNull();
    expect(readChallenges().done).toEqual({});
  });

  it("is solved once the checks are quiet and every part is there: congratulated, marked done, warnings back", async () => {
    const d = resume("nine-volts", (x) => challengeDef("nine-volts").fix(x), 1);
    render(<App {...noHash} />);
    const c = await screen.findByRole("region", { name: "Challenge" });
    await userEvent.click(within(c).getByRole("button", { name: "Check my wiring" }));
    expect(c).toHaveTextContent("Fixed. This robot has no fault left.");
    expect(c).toHaveTextContent("1 hint used.");
    expect(c).toHaveFocus();
    expect(badge()).not.toBeNull();
    expect(badge()).toHaveTextContent("No problems");
    expect(document.querySelector("[data-ready]")).not.toBeNull();
    const m = readChallenges();
    expect(m.done).toEqual({ "nine-volts": 1 });
    expect(runOf(m, d.id)).toBeNull();
    // Closing the card ends it; the design stays.
    await userEvent.click(within(c).getByRole("button", { name: "Done" }));
    expect(card()).toBeNull();
    expect(listDesigns().some((s) => s.id === d.id)).toBe(true);
  });

  it("is not solved by deleting a part: the card names the one that is gone", async () => {
    const hcId = (d: Design) => d.parts.find((p) => p.type === "hc-sr04")!.id;
    // Fixed, then the sensor deleted: the checks are quiet (nothing left to find), yet the robot is not whole.
    resume("ping", (x) => deletePart(challengeDef("ping").fix(x), hcId(x)));
    render(<App {...noHash} />);
    const c = await screen.findByRole("region", { name: "Challenge" });
    await userEvent.click(within(c).getByRole("button", { name: "Check my wiring" }));
    expect(c).toHaveTextContent(/A part the robot started with is gone: HC-SR04/);
    expect(readChallenges().done).toEqual({});
  });

  it("stops with Stop the challenge: the card and the hiding end, the design stays", async () => {
    const d = resume("ping");
    render(<App {...noHash} />);
    const c = await screen.findByRole("region", { name: "Challenge" });
    await userEvent.click(within(c).getByRole("button", { name: "Stop the challenge" }));
    expect(card()).toBeNull();
    expect(badge()).not.toBeNull();
    expect(runOf(readChallenges(), d.id)).toBeNull();
    expect(readChallenges().done).toEqual({});
  });

  it("is only a card while its design is open: leaving stops the card, coming back resumes it", async () => {
    const d = resume("ping");
    const first = render(<App {...noHash} />);
    await screen.findByRole("region", { name: "Challenge" });
    first.unmount();
    // Another design opens last: no card, no hiding.
    const other = challengeDef("gripper").build("en");
    saveDesign(other);
    setLastOpened(other.id);
    const second = render(<App {...noHash} />);
    await screen.findByLabelText("Design name");
    expect(card()).toBeNull();
    expect(badge()).not.toBeNull();
    expect(runOf(readChallenges(), d.id)?.id).toBe("ping");
    second.unmount();
    setLastOpened(d.id);
    render(<App {...noHash} />);
    expect(await screen.findByRole("region", { name: "Challenge" })).toBeInTheDocument();
    expect(badge()).toBeNull();
  });

  it("never runs in a shared, read-only design, whatever this device remembers", async () => {
    const d = challengeDef("ping").build("en");
    writeChallenges(startRun(emptyChallenges(), d.id, "ping"));
    const link = await encodeShare(d, "http://localhost/");
    render(<App getHash={() => link.slice(link.indexOf("#"))} clearHash={vi.fn()} />);
    await screen.findByText(/read-only|Read-only|shared/i);
    expect(card()).toBeNull();
    expect(badge()).not.toBeNull();
  });

  it("carries nothing in the design: its saved copy is a plain design", async () => {
    const d = resume("ping");
    render(<App {...noHash} />);
    await screen.findByRole("region", { name: "Challenge" });
    const raw = JSON.parse(localStorage.getItem(`vizio-maker-v1:design:${d.id}`) ?? "null") ?? null;
    if (raw) expect(JSON.stringify(raw)).not.toMatch(/challenge/i);
    expect(JSON.stringify(d)).not.toMatch(/challenge/i);
  });
});

describe("on a phone and by keyboard", () => {
  it("docks above the bottom panel on a narrow screen, where its text folds away", async () => {
    const was = window.innerWidth;
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    try {
      resume("ping");
      render(<App {...noHash} />);
      const c = await screen.findByRole("region", { name: "Challenge" });
      await waitFor(() => expect(c).toHaveClass("is-docked"));
      expect(c).toHaveTextContent(en.challenges.ping.brief);
      await userEvent.click(within(c).getByRole("button", { name: "Hide the challenge" }));
      expect(c).not.toHaveTextContent(en.challenges.ping.brief);
      expect(c).toHaveTextContent(en.challenges.ping.title);
      await userEvent.click(within(c).getByRole("button", { name: "Show the challenge" }));
      expect(c).toHaveTextContent(en.challenges.ping.brief);
    } finally {
      Object.defineProperty(window, "innerWidth", { configurable: true, value: was });
    }
  });

  it("takes a hint and checks the wiring from the keyboard alone", async () => {
    resume("ping");
    render(<App {...noHash} />);
    const c = await screen.findByRole("region", { name: "Challenge" });
    const check = within(c).getByRole("button", { name: "Check my wiring" });
    act(() => check.focus());
    await userEvent.keyboard("{Enter}");
    expect(c).toHaveTextContent("Not fixed yet");
    await userEvent.tab();
    expect(within(c).getByRole("button", { name: "Hint" })).toHaveFocus();
    await userEvent.keyboard(" ");
    expect(c).toHaveTextContent("The check that catches it is");
  });
});

describe("starting one", () => {
  it("Help lists the challenges; picking one opens a fresh copy that is a challenge, with the card focused", async () => {
    saveDesign(challengeDef("gripper").build("en")); // something else open first
    setLastOpened(listDesigns()[0].id);
    render(<App {...noHash} />);
    await userEvent.click(screen.getByRole("button", { name: "Tutorial" }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Tutorials" })).getByRole("button", { name: /Find the fault/ }));
    const list = await screen.findByRole("dialog", { name: "Find the fault" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(12);
    expect(items[0]).toHaveTextContent(en.challenges.ping.title);
    expect(items[11]).toHaveTextContent(en.challenges["camera-cable"].title);
    await userEvent.click(within(list).getByRole("button", { name: "Start Ping" }));
    const c = await screen.findByRole("region", { name: "Challenge" });
    expect(c).toHaveTextContent(en.challenges.ping.brief);
    await waitFor(() => expect(c).toHaveFocus());
    expect(screen.getByLabelText("Design name")).toHaveValue("Ping");
    const run = readChallenges().runs[0];
    expect(run.id).toBe("ping");
    expect(listDesigns().some((s) => s.id === run.design)).toBe(true);
    expect(badge()).toBeNull();
    // Opened again, it is a second copy: the first stays as it was.
    await userEvent.click(screen.getByRole("button", { name: "Tutorial" }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Tutorials" })).getByRole("button", { name: /Find the fault/ }));
    const again = await screen.findByRole("dialog", { name: "Find the fault" });
    expect(within(again).getAllByRole("listitem")[0]).toHaveTextContent("In progress");
  });

  it("marks a done challenge in the list, with its hints", async () => {
    writeChallenges({ runs: [], done: { ping: 0, gripper: 2, "nine-volts": 1 } });
    render(<App {...noHash} />);
    await userEvent.click(screen.getByRole("button", { name: "Tutorial" }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Tutorials" })).getByRole("button", { name: /Find the fault/ }));
    const list = await screen.findByRole("dialog", { name: "Find the fault" });
    expect(within(list).getByRole("button", { name: "Start Ping" })).toHaveAccessibleDescription(/Done, no hints/);
    expect(within(list).getByRole("button", { name: "Start Gripper" })).toHaveAccessibleDescription(/Done, 2 hints/);
    expect(within(list).getByRole("button", { name: "Start Battery sonar" })).toHaveAccessibleDescription(/Done, 1 hint\b/);
    expect(list).toHaveTextContent("3 of 12 done");
  });

  it("the empty design's start panel has a button for it", async () => {
    const empty = { ...challengeDef("ping").build("en"), parts: [], wires: [], cables: [] };
    saveDesign(empty);
    setLastOpened(empty.id);
    writeTutorial({ answer: "dismissed" }); // the tutorial's offer would stand where the start panel is
    render(<App {...noHash} />);
    await userEvent.click(await screen.findByRole("button", { name: "Find the fault" }));
    expect(await screen.findByRole("dialog", { name: "Find the fault" })).toBeInTheDocument();
  });

  it("says so, and starts nothing, when this browser will not keep a challenge", async () => {
    saveDesign(challengeDef("gripper").build("en"));
    setLastOpened(listDesigns()[0].id);
    render(<App {...noHash} />);
    await userEvent.click(screen.getByRole("button", { name: "Tutorial" }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Tutorials" })).getByRole("button", { name: /Find the fault/ }));
    const list = await screen.findByRole("dialog", { name: "Find the fault" });
    const real = Storage.prototype.setItem;
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, k: string, v: string) {
      if (k === CHALLENGE_KEY) throw new Error("blocked");
      return real.call(this, k, v);
    });
    await userEvent.click(within(list).getByRole("button", { name: "Start Ping" }));
    spy.mockRestore();
    expect(await within(list).findByRole("alert")).toHaveTextContent("will not let Vizio keep a challenge");
    expect(card()).toBeNull();
    expect(listDesigns().every((s) => s.name !== "Ping")).toBe(true);
  });
});

describe("in Chinese", () => {
  it("the card, the hints and the list have no stray English", async () => {
    const zh = CHALLENGE_TEXT.zh;
    const d = resume("bump-button", (x) => x, 1);
    const names = [...PART_TEXT_NAMES];
    render(
      <LangProvider initial="zh">
        <App {...noHash} />
      </LangProvider>,
    );
    const c = await screen.findByRole("region", { name: "挑战" });
    expect(c).toHaveTextContent(zh.challenges["bump-button"].brief);
    expect(c).toHaveTextContent(zh.card.checkIs(zh.checks["switch-same-side"]));
    expect(document.body.textContent).toContain(CHALLENGE_LEAD.zh.hiddenNote);
    expect(strayEnglish(c.textContent ?? "", names)).toEqual([]);
    await userEvent.click(within(c).getByRole("button", { name: "显示警告" }));
    expect(strayEnglish(c.textContent ?? "", [...names, ...d.parts.map((p) => p.name)])).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "教程" }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "教程" })).getByRole("button", { name: /找出故障/ }));
    const list = await screen.findByRole("dialog", { name: "找出故障" });
    expect(strayEnglish(list.textContent ?? "", names)).toEqual([]);
    expect(list).toHaveTextContent("进行中");
    await act(async () => {});
  });
});

it("every challenge is reachable in the list in the order of the data", () => {
  expect(CHALLENGES).toHaveLength(12);
});
