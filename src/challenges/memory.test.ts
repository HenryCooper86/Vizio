import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CHALLENGE_KEY,
  RUNS_MAX,
  emptyChallenges,
  finishRun,
  readChallenges,
  runOf,
  startRun,
  startSharedRun,
  stopRun,
  takeHint,
  writeChallenges,
} from "./memory";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("challenge memory", () => {
  it("round-trips runs and done marks", () => {
    let m = startRun(emptyChallenges(), "d1", "ping");
    m = takeHint(m, "d1");
    m = finishRun(startRun(m, "d2", "nine-volts"), "d2");
    expect(writeChallenges(m)).toBe(true);
    expect(readChallenges()).toEqual({ runs: [{ design: "d1", id: "ping", hints: 1 }], done: { "nine-volts": 0 } });
  });

  it("reads an empty memory for nothing, bad JSON or a bad shape", () => {
    expect(readChallenges()).toEqual(emptyChallenges());
    for (const raw of ["{nope", "[1]", "3", "null", JSON.stringify({ runs: 4, done: [] })]) {
      localStorage.setItem(CHALLENGE_KEY, raw);
      expect(readChallenges()).toEqual(emptyChallenges());
    }
  });

  it("reads what is valid of a damaged record", () => {
    localStorage.setItem(
      CHALLENGE_KEY,
      JSON.stringify({
        runs: [
          { design: "ok", id: "ping", hints: 2 },
          { design: "ok", id: "gripper", hints: 0 }, // one challenge per design: the second is dropped
          { design: "other", id: "no-such-challenge", hints: 0 },
          { design: "x", id: "ping", hints: 3 },
          { design: "", id: "ping", hints: 0 },
          { design: 7, id: "ping", hints: 0 },
          "junk",
          null,
        ],
        done: { ping: 1, gripper: 5, "no-such-challenge": 0, "camera-cable": "2" },
      }),
    );
    expect(readChallenges()).toEqual({ runs: [{ design: "ok", id: "ping", hints: 2 }], done: { ping: 1 } });
  });

  it("does not throw when storage throws, and says so on a failed write", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readChallenges()).toEqual(emptyChallenges());
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => writeChallenges(emptyChallenges())).not.toThrow();
    expect(writeChallenges(emptyChallenges())).toBe(false);
  });

  it("takes hints one at a time and never past the second", () => {
    let m = startRun(emptyChallenges(), "d", "ping");
    for (const want of [1, 2, 2]) {
      m = takeHint(m, "d");
      expect(runOf(m, "d")?.hints).toBe(want);
    }
    expect(takeHint(m, "unknown")).toBe(m);
  });

  it("starting again in a design replaces its run, and stopping removes it", () => {
    let m = takeHint(startRun(emptyChallenges(), "d", "ping"), "d");
    m = startRun(m, "d", "gripper");
    expect(m.runs).toEqual([{ design: "d", id: "gripper", hints: 0 }]);
    expect(stopRun(m, "d").runs).toEqual([]);
    expect(stopRun(m, "nope")).toBe(m);
  });

  it("finishing keeps the fewest hints any run of that challenge used, and ends the run", () => {
    let m = finishRun(takeHint(startRun(emptyChallenges(), "a", "ping"), "a"), "a");
    expect(m.done).toEqual({ ping: 1 });
    m = finishRun(startRun(m, "b", "ping"), "b");
    expect(m.done).toEqual({ ping: 0 });
    m = finishRun(takeHint(takeHint(startRun(m, "c", "ping"), "c"), "c"), "c");
    expect(m.done).toEqual({ ping: 0 });
    expect(m.runs).toEqual([]);
    expect(finishRun(m, "none")).toBe(m);
  });

  it("keeps only the newest runs", () => {
    let m = emptyChallenges();
    for (let i = 0; i < RUNS_MAX + 5; i++) m = startRun(m, `d${i}`, "ping");
    expect(m.runs).toHaveLength(RUNS_MAX);
    expect(m.runs[0].design).toBe("d5");
    expect(runOf(m, "d0")).toBeNull();
  });
});

describe("a run from a teacher's link", () => {
  const shared = { title: "Mine", hint: "Look at the button", types: ["uno-r3", "push-button"] };

  it("round-trips with its title, hint and starting parts, and takes three hints", () => {
    let m = startSharedRun(emptyChallenges(), "s1", shared);
    for (let i = 0; i < 5; i++) m = takeHint(m, "s1");
    expect(runOf(m, "s1")?.hints).toBe(3);
    expect(writeChallenges(m)).toBe(true);
    expect(readChallenges().runs).toEqual([{ design: "s1", id: "shared", hints: 3, shared }]);
  });

  it("a built-in run still stops at two hints, and reads no third", () => {
    let m = startRun(emptyChallenges(), "d", "ping");
    for (let i = 0; i < 5; i++) m = takeHint(m, "d");
    expect(runOf(m, "d")?.hints).toBe(2);
    localStorage.setItem(CHALLENGE_KEY, JSON.stringify({ runs: [{ design: "d", id: "ping", hints: 3 }], done: {} }));
    expect(readChallenges().runs).toEqual([]);
  });

  it("finishing it ends the run and marks nothing done", () => {
    const m = finishRun(startSharedRun(emptyChallenges(), "s1", shared), "s1");
    expect(m).toEqual({ runs: [], done: {} });
  });

  it("drops a damaged run", () => {
    const bad = [
      { design: "a", id: "shared", hints: 0 },
      { design: "b", id: "shared", hints: 0, shared: { title: "", types: [] } },
      { design: "c", id: "shared", hints: 0, shared: { title: "T", types: [1] } },
      { design: "d", id: "shared", hints: 4, shared },
      { design: "e", id: "shared", hints: 0, shared: { title: "T", hint: "h".repeat(400), types: [] } },
    ];
    localStorage.setItem(CHALLENGE_KEY, JSON.stringify({ runs: bad, done: {} }));
    expect(readChallenges().runs).toEqual([]);
  });
});
