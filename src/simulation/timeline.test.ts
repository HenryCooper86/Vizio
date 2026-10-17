import { describe, expect, it } from "vitest";
import { SAMPLE_STEP } from "./motion";
import { CollisionTimeline, timelineCSV, timelineJSON } from "./timeline";
import type { CollisionFinding } from "../spatial/collisions";

const finding = (
  id: string,
  a = id.split("|")[0],
  b = id.split("|")[1],
): CollisionFinding => ({
  id,
  a: { itemId: a, label: a.toUpperCase() },
  b: { itemId: b, label: b.toUpperCase() },
});

describe("CollisionTimeline", () => {
  it("records first contact and extends while the pair persists", () => {
    const timeline = new CollisionTimeline();
    timeline.sample(0, []);
    timeline.sample(SAMPLE_STEP, [finding("a|b")]);
    timeline.sample(SAMPLE_STEP * 2, [finding("a|b")]);
    timeline.sample(SAMPLE_STEP * 3, []);
    const { contacts, visited } = timeline.snapshot();
    expect(contacts).toHaveLength(1);
    expect(contacts[0].start).toBeCloseTo(SAMPLE_STEP);
    expect(contacts[0].end).toBeCloseTo(SAMPLE_STEP * 2);
    expect(visited).toEqual([{ from: 0, to: SAMPLE_STEP * 3 }]);
  });

  it("splits repeated contacts into separate intervals", () => {
    const timeline = new CollisionTimeline();
    timeline.sample(0, [finding("a|b")]);
    timeline.sample(SAMPLE_STEP, []);
    timeline.sample(SAMPLE_STEP * 2, [finding("a|b")]);
    timeline.finalize();
    const { contacts } = timeline.snapshot();
    expect(contacts).toHaveLength(2);
    expect(contacts[0].end).toBeCloseTo(0);
    expect(contacts[1].start).toBeCloseTo(SAMPLE_STEP * 2);
  });

  it("closes open contacts at sampling gaps instead of bridging them", () => {
    const timeline = new CollisionTimeline();
    timeline.sample(0, [finding("a|b")]);
    timeline.sample(5, [finding("a|b")]);
    const { contacts, visited } = timeline.snapshot();
    expect(contacts).toHaveLength(2);
    expect(contacts[1].start).toBeCloseTo(5);
    expect(visited).toEqual([
      { from: 0, to: 0 },
      { from: 5, to: 5 },
    ]);
  });

  it("finalizes open contacts and resets cleanly", () => {
    const timeline = new CollisionTimeline();
    timeline.sample(0, [finding("a|b")]);
    timeline.finalize();
    expect(timeline.snapshot().contacts).toHaveLength(1);
    timeline.reset();
    expect(timeline.snapshot().contacts).toHaveLength(0);
    expect(timeline.snapshot().visited).toHaveLength(0);
  });

  it("marks capped sampling once", () => {
    const timeline = new CollisionTimeline();
    timeline.markCapped();
    const before = timeline.version;
    timeline.markCapped();
    expect(timeline.version).toBe(before);
    expect(timeline.snapshot().capped).toBe(true);
  });
});

describe("timeline exports", () => {
  const snapshot = () => {
    const timeline = new CollisionTimeline();
    timeline.sample(1, [finding("a|b")]);
    timeline.sample(1 + SAMPLE_STEP, [finding("a|b")]);
    timeline.finalize();
    timeline.markCapped();
    return timeline.snapshot();
  };

  it("exports honest JSON with sampling state", () => {
    const parsed = JSON.parse(
      timelineJSON(snapshot(), {
        project: "Rover",
        source: "Drive by",
        duration: 4,
      }),
    );
    expect(parsed.sampleHz).toBe(60);
    expect(parsed.samplingComplete).toBe(false);
    expect(parsed.sampledSpans).toEqual([
      { from: 1, to: expect.closeTo(1 + SAMPLE_STEP) },
    ]);
    expect(parsed.contacts[0]).toMatchObject({
      pair: "a|b",
      a: "A",
      b: "B",
    });
    expect(parsed.note).toMatch(/1\/60 s/);
  });

  it("exports CSV rows per contact and literalizes formula-like labels", () => {
    const csv = timelineCSV(snapshot());
    const [, row] = csv.trim().split("\n");
    expect(row.startsWith("a|b,A,B,")).toBe(true);
    const hostile = new CollisionTimeline();
    hostile.sample(0, [
      {
        id: "x|y",
        a: { itemId: "x", label: "=SUM(A1)" },
        b: { itemId: "y", label: "B,cell" },
      },
    ]);
    hostile.finalize();
    const guarded = timelineCSV(hostile.snapshot()).trim().split("\n")[1];
    expect(guarded.startsWith('x|y,\'=SUM(A1),"B,cell",')).toBe(true);
  });
});
