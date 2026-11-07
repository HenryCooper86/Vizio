import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TUTORIAL_KEY, readTutorial, tutorialDesignName, writeTutorial } from "./memory";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("tutorial memory", () => {
  it("round-trips", () => {
    writeTutorial({ answer: "started", running: "abc" });
    expect(readTutorial()).toEqual({ answer: "started", running: "abc" });
  });

  it("reads {} for bad JSON or a bad shape", () => {
    localStorage.setItem(TUTORIAL_KEY, "{nope");
    expect(readTutorial()).toEqual({});
    localStorage.setItem(TUTORIAL_KEY, JSON.stringify({ answer: "maybe", running: 3 }));
    expect(readTutorial()).toEqual({});
    localStorage.setItem(TUTORIAL_KEY, "[1]");
    expect(readTutorial()).toEqual({});
  });

  it("reads {} and does not throw when storage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readTutorial()).toEqual({});
  });

  it("swallows a failing write", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => writeTutorial({ answer: "finished" })).not.toThrow();
  });

  it("names the design, numbering when taken", () => {
    expect(tutorialDesignName([])).toBe("My first robot");
    expect(tutorialDesignName(["My first robot"])).toBe("My first robot 2");
    expect(tutorialDesignName(["My first robot", "My first robot 2"])).toBe("My first robot 3");
  });
});
