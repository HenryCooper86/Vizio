import { describe, expect, it } from "vitest";
import { EMPTY_LOG, LOG_MAX_LINE, LOG_MAX_LINES, appendLog, type SerialLog } from "./log";

const feed = (...chunks: string[]): SerialLog => chunks.reduce(appendLog, EMPTY_LOG);

describe("the serial log", () => {
  it("keeps a line open until its ending arrives, however the chunks fall", () => {
    expect(feed("dist")).toEqual({ lines: [], open: "dist", dropped: 0 });
    expect(feed("dist", "ance: 42 cm\nne")).toEqual({ lines: ["distance: 42 cm"], open: "ne", dropped: 0 });
    expect(feed("a\nb\n")).toEqual({ lines: ["a", "b"], open: "", dropped: 0 });
  });

  it("reads \\n, \\r\\n and \\r as one line ending each, also when \\r\\n is split across chunks", () => {
    expect(feed("a\r\nb\rc\n").lines).toEqual(["a", "b", "c"]);
    expect(feed("a\r", "\nb\n").lines).toEqual(["a", "b"]);
    // A \n that starts a chunk after a finished \n line is a blank line of its own.
    expect(feed("a\n", "\nb\n").lines).toEqual(["a", "", "b"]);
  });

  it("is a plain log: control characters and direction overrides are dropped, tabs stay", () => {
    const log = feed("ok\u0007\u001b[31m red‮\tend\n");
    expect(log.lines).toEqual(["ok[31m red\tend"]);
  });

  it("keeps the newest lines and counts the ones that scrolled away", () => {
    const log = feed(Array.from({ length: LOG_MAX_LINES + 5 }, (_, i) => `line ${i}`).join("\n") + "\n");
    expect(log.lines).toHaveLength(LOG_MAX_LINES);
    expect(log.lines[0]).toBe("line 5");
    expect(log.dropped).toBe(5);
    expect(appendLog(log, "one more\n").dropped).toBe(6);
  });

  it("breaks a line that never ends, so it cannot grow without end", () => {
    const log = feed("x".repeat(LOG_MAX_LINE * 2 + 3));
    expect(log.lines.map((l) => l.length)).toEqual([LOG_MAX_LINE, LOG_MAX_LINE]);
    expect(log.open).toBe("xxx");
  });

  it("returns the same log for an empty chunk", () => {
    const log = feed("a\n");
    expect(appendLog(log, "")).toBe(log);
  });
});
