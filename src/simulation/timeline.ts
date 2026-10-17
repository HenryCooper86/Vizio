import { csvCell } from "../export/text";
import type { CollisionFinding } from "../spatial/collisions";
import { SAMPLE_STEP } from "./motion";
/** A contact observed across consecutive fixed samples. */
export type ContactInterval = {
  /** Stable pair id from the collision finding. */
  key: string;
  a: CollisionFinding["a"];
  b: CollisionFinding["b"];
  /** First sampled time of contact, seconds. */
  start: number;
  /** Last sampled time of contact, seconds. */
  end: number;
};

/** Contiguous span that was actually sampled; gaps were never evaluated. */
export type VisitedSpan = { from: number; to: number };

export type TimelineSnapshot = {
  contacts: readonly ContactInterval[];
  visited: readonly VisitedSpan[];
  /** True when a seek or catch-up exceeded the sampling bound. */
  capped: boolean;
};

/**
 * Contact timeline over fixed 1/60 s samples. Sampling is discrete: a contact
 * that starts and clears between two samples cannot be seen, and intervals
 * report sampled times, never interpolated contact instants.
 */
export class CollisionTimeline {
  private open = new Map<string, ContactInterval>();
  private closed: ContactInterval[] = [];
  private spans: VisitedSpan[] = [];
  private lastTime: number | null = null;
  private cappedFlag = false;
  /** Bumped on every recorded transition so callers can detect changes. */
  version = 0;

  get capped() {
    return this.cappedFlag;
  }

  reset() {
    this.open.clear();
    this.closed = [];
    this.spans = [];
    this.lastTime = null;
    this.cappedFlag = false;
    this.version++;
  }

  markCapped() {
    if (!this.cappedFlag) {
      this.cappedFlag = true;
      this.version++;
    }
  }

  /** Close any open contacts; call when sampling pauses or stops. */
  finalize() {
    if (!this.open.size) return;
    for (const interval of this.open.values()) this.closed.push(interval);
    this.open.clear();
    this.closed.sort(COLLISION_ORDER);
    this.version++;
  }

  /**
   * Record one fixed sample. Times must advance monotonically within a
   * sampling burst; a jump larger than one step opens a visited-span gap.
   */
  sample(time: number, findings: readonly CollisionFinding[]) {
    if (
      this.lastTime === null ||
      Math.abs(time - this.lastTime) > SAMPLE_STEP * 1.5
    ) {
      this.spans.push({ from: time, to: time });
      // A gap in sampled time ends every open contact: nothing between the
      // last sample and this one was evaluated, so intervals must not bridge it.
      this.finalize();
    } else {
      this.spans[this.spans.length - 1].to = time;
    }
    this.lastTime = time;
    const present = new Set<string>();
    for (const finding of findings) {
      present.add(finding.id);
      const existing = this.open.get(finding.id);
      if (existing) {
        existing.end = time;
        continue;
      }
      this.open.set(finding.id, {
        key: finding.id,
        a: finding.a,
        b: finding.b,
        start: time,
        end: time,
      });
      this.version++;
    }
    for (const [key, interval] of this.open)
      if (!present.has(key)) {
        this.closed.push(interval);
        this.open.delete(key);
        this.version++;
      }
  }

  snapshot(): TimelineSnapshot {
    const contacts = [...this.closed, ...this.open.values()].sort(
      COLLISION_ORDER,
    );
    return {
      contacts,
      visited: this.spans.map((s) => ({ ...s })),
      capped: this.cappedFlag,
    };
  }
}

function COLLISION_ORDER(a: ContactInterval, b: ContactInterval) {
  return a.start - b.start || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
}

const roundTime = (t: number) => Math.round(t * 1e6) / 1e6;

export function timelineJSON(
  snapshot: TimelineSnapshot,
  meta: { project: string; source: string; duration: number },
): string {
  return JSON.stringify(
    {
      project: meta.project,
      source: meta.source,
      sampleHz: 60,
      duration: roundTime(meta.duration),
      sampledSpans: snapshot.visited.map((s) => ({
        from: roundTime(s.from),
        to: roundTime(s.to),
      })),
      samplingComplete: !snapshot.capped,
      note: "Contacts were sampled at fixed 1/60 s steps; brief contacts between samples can be missed.",
      contacts: snapshot.contacts.map((c) => ({
        pair: c.key,
        a: c.a.label,
        b: c.b.label,
        firstSampledContact: roundTime(c.start),
        lastSampledContact: roundTime(c.end),
      })),
    },
    null,
    2,
  );
}

export function timelineCSV(snapshot: TimelineSnapshot): string {
  const rows = [
    "pair,partA,partB,firstSampledContactS,lastSampledContactS",
    ...snapshot.contacts.map((c) =>
      [
        csvCell(c.key),
        csvCell(c.a.label),
        csvCell(c.b.label),
        roundTime(c.start),
        roundTime(c.end),
      ].join(","),
    ),
  ];
  return rows.join("\n") + "\n";
}
