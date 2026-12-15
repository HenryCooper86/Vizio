// The starter program player (R192): over every example, in both languages,
// the timeline is made only of lines the running shell takes without an error
// (each run through the real shell over the real board model, the clock moved
// by the waits), it starts at rest and moves things after the notice, and its
// loop keeps the views alive: the car's wheels turn and its sensor reads, the
// arm's servos move. Then every part on every board (the wiring guides' pairs).

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { builder } from "../checks/testing";
import type { Design } from "../design/types";
import { EXAMPLES } from "../examples";
import { AUTOPLAY } from "../i18n/autoplay";
import type { Lang } from "../i18n/lang";
import { PY_REPL } from "../i18n/pyRepl";
import { SERIAL_MONITOR } from "../i18n/serialMonitor";
import { strayEnglish } from "../i18n/testing";
import { wiringOf, wiringPairs } from "../wiring/pairs";
import { BUS_SWING, NOTICE_MS, autoplay, playSteps, type PlayStep } from "./autoplay";
import { boardsIn, buildBoard, createShell } from "./console";
import type { Shell, SimBoard } from "./types";

/** The shell's own words for a line it refused or a device that didn't answer. */
function refusals(lang: Lang): RegExp[] {
  const t = SERIAL_MONITOR[lang];
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // A message with its slots as wildcards.
  const shape = (f: (...a: string[]) => string, n: number) => new RegExp(`^${esc(f(...Array.from({ length: n }, (_, i) => `\u0000${i}\u0000`))).replace(/\u0000\d\u0000/g, ".*")}$`);
  const hints = Object.entries(t)
    .filter(([k]) => k.startsWith("hint"))
    .map(([, v]) => (typeof v === "function" ? (v as (x: string) => string)("\u00000\u0000") : (v as string)));
  return [
    shape(t.unknownCommand, 1), shape(t.noDevice, 1), shape(t.notReadable, 1), shape(t.notSettable, 1), shape(t.noAnswer, 1),
    shape(t.busNoAnswer, 2), shape(t.busServoSlow, 1), shape(t.stepLimit, 2), shape(t.outOfRange, 1),
    ...hints.map((h) => new RegExp(`^.*: ${esc(h).replace(/\u0000\d\u0000/g, ".*")}$`)),
    new RegExp(`^${esc(PY_REPL[lang].refusal(""))}`),
    /^(\w+Error|\w*Exception|OutputDeviceBadValue|Traceback)\b/,
  ];
}

type Played = { lines: string[]; out: string[]; bad: string[]; notes: string[]; steps: PlayStep[] };

/** Feed `count` steps of the design's timeline to its real shell, moving the board's clock by each wait. */
function play(d: Design, boardId: string, lang: Lang, count: number, watch?: (board: SimBoard, step: PlayStep) => void): Played & { shell: Shell } {
  const board = buildBoard(d, runChecks(d, lang), boardId);
  if (!board) throw new Error("no board");
  const shell = createShell(board, d, lang);
  if (!shell) throw new Error("no shell");
  const tl = autoplay(d, boardId, shell.code, lang);
  if (!tl) throw new Error("no timeline");
  const bad = refusals(lang);
  const r: Played = { lines: [], out: [], bad: [], notes: [], steps: [] };
  let i = 0;
  for (const s of playSteps(tl)) {
    if (i++ >= count) break;
    r.steps.push(s);
    if ("note" in s) r.notes.push(s.note);
    else {
      r.lines.push(s.line);
      for (const o of shell.run(s.line)) {
        r.out.push(o);
        if (bad.some((b) => b.test(o))) r.bad.push(`${s.line} -> ${o}`);
      }
    }
    for (let ms = s.waitMs; ms > 0; ms -= 100) {
      board.tick(Math.min(100, ms));
      shell.tick(Math.min(100, ms));
    }
    watch?.(board, s);
  }
  return { ...r, shell };
}

const boardOf = (d: Design) => boardsIn(d)[0].id;

describe("the starter program player", () => {
  it("the refusal check knows a refused line when it sees one", () => {
    const bad = refusals("en");
    const t = SERIAL_MONITOR.en;
    for (const o of [t.unknownCommand("dance"), t.badValue("servo1", t.hintServo), t.noAnswer("imu"), t.busNoAnswer("servo", "3"), "NameError: name 'x' isn't defined", PY_REPL.en.refusal("Pin")])
      expect(bad.some((b) => b.test(o))).toBe(true);
    for (const o of ["distance: 42 cm", "motor_a: forward", "[0.0, 0.0, 1.0]", "2106"]) expect(bad.some((b) => b.test(o))).toBe(false);
  });

  const cases = EXAMPLES.flatMap((e) => (["en", "zh"] as const).map((lang) => [e.id, lang, e] as const));
  it.each(cases)("%s (%s): every line is one the shell takes, and the loop goes on", (id, lang, e) => {
    const d = e.build(lang);
    const boardId = boardOf(d);
    const board = buildBoard(d, runChecks(d, lang), boardId)!;
    const shell = createShell(board, d, lang)!;
    const tl = autoplay(d, boardId, shell.code, lang);
    if (id === "pi5-lidar") {
      // A LiDAR and a camera: the plan uses neither, so there is nothing to play.
      expect(tl).toBeNull();
      return;
    }
    expect(tl).not.toBeNull();
    const r = play(d, boardId, lang, 400);
    expect(r.bad).toEqual([]);
    expect(r.lines.length).toBeGreaterThan(3);
    expect(r.notes[0]).toBe(AUTOPLAY[lang].intro(d.name));
    // The loop runs on: turn 3 has lines of its own.
    expect(tl!.turn(3).some((s) => "line" in s)).toBe(true);
    if (lang === "zh") for (const n of r.notes) expect(strayEnglish(n, [d.name, ...d.parts.map((p) => p.name)])).toEqual([]);
  });

  it("the obstacle car: wheels at rest until the notice is over, then they turn and stop; the sonar reads", () => {
    const d = EXAMPLES.find((e) => e.id === "obstacle-car")!.build("en");
    const boardId = boardOf(d);
    const speeds: number[] = [];
    let waited = 0;
    let movedAt = -1;
    const r = play(d, boardId, "en", 60, (board, s) => {
      const motors = [...board.visuals().values()].filter((v) => v.kind === "motor").map((v) => (v.kind === "motor" ? v.speed : 0));
      const top = Math.max(...motors.map(Math.abs));
      if (top > 0 && movedAt < 0) movedAt = waited;
      speeds.push(top);
      waited += s.waitMs;
    });
    expect(r.notes).toContain(AUTOPLAY.en.keepClear(NOTICE_MS / 1000));
    // Nothing turned before the notice's wait was over.
    expect(movedAt).toBeGreaterThanOrEqual(NOTICE_MS);
    expect(Math.max(...speeds)).toBeGreaterThan(0);
    expect(speeds.at(-1)).toBe(0); // the batch of turns ends with the wheels stopped
    expect(r.out.filter((o) => /^distance: \d+ cm$/.test(o)).length).toBeGreaterThan(3);
    // While a wheel turns, the step says how to stop it.
    const moving = r.steps.find((s) => "line" in s && s.line === "motor_a 153");
    expect(moving && "rest" in moving && moving.rest).toEqual(["motor_a 0"]);
  });

  it.each(["esp32-bus-arm", "pi5-robot-dog"])("%s: the bus servos swing a little and come back, turn after turn", (id) => {
    const d = EXAMPLES.find((e) => e.id === id)!.build("en");
    const boardId = boardOf(d);
    const angles = new Map<number, number[]>();
    play(d, boardId, "en", 200, (board) => {
      for (const v of board.visuals().values()) if (v.kind === "busServo") angles.set(v.id, [...(angles.get(v.id) ?? []), v.angle]);
    });
    expect(angles.size).toBeGreaterThanOrEqual(6);
    const swing = (BUS_SWING * 360) / 4096;
    for (const [, a] of angles) {
      const spread = Math.max(...a) - Math.min(...a);
      expect(spread).toBeGreaterThan(swing / 2);
      expect(spread).toBeLessThanOrEqual(swing + 0.5);
    }
  });

  it("a part the console can't drive is left out with a note, and the rest still plays", () => {
    // A stepper on an RDK X5: Hobot.GPIO can't make its pulses a line at a time.
    const b = builder();
    const rdk = b.add("rdk-x5");
    const drv = b.add("a4988");
    const led = b.add("led-5mm");
    b.wire([rdk, "pin11"], [drv, "step"]);
    b.wire([rdk, "pin13"], [drv, "dir"]);
    b.wire([rdk, "pin15"], [led, "anode"]);
    b.wire([drv, "rst"], [drv, "slp"]);
    const d = b.design;
    const r = play(d, rdk, "en", 20);
    expect(r.bad).toEqual([]);
    expect(r.notes.some((n) => n.includes(AUTOPLAY.en.noLoops))).toBe(true);
    expect(r.lines.some((l) => /^GPIO\.output\(/.test(l))).toBe(true);
  });

  it("the sweep: every part on every board plays without one refused line", () => {
    let played = 0;
    const bad: string[] = [];
    for (const pair of wiringPairs()) {
      const w = wiringOf(pair.part, pair.board);
      if (!w) continue;
      const d = w.plan.design;
      const board = buildBoard(d, runChecks(d), w.boardId);
      const shell = board && createShell(board, d, "en");
      if (!shell || !autoplay(d, w.boardId, shell.code, "en")) continue;
      const r = play(d, w.boardId, "en", 120);
      played++;
      bad.push(...r.bad.map((x) => `${pair.slug}: ${x}`));
    }
    expect(bad).toEqual([]);
    expect(played).toBeGreaterThan(300);
  }, 240_000);
});
