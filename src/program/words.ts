// What both writers (cpp.ts and python.ts) need besides the plan: the
// program's words, a part's name made safe for code, names for the program's
// own variables, and a printed message split where its readings go.

import { oneLine, pinTexts } from "../export/codeText";
import type { Design } from "../design/types";
import type { Lang } from "../i18n/lang";
import { STARTER } from "../i18n/starterProgram";
import type { StarterMessages } from "../i18n/starterProgram";
import type { Job, JobOf, Pin, ProgramPlan, Wheel } from "./plan";

// Characters that turn the reading direction or hide: they could make a comment read as code to a person.
const HIDDEN = /[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;
/** The maker's own text on one line, with nothing that can end a comment or a literal, or mislead a reader.
 * A backslash (or its trigraph) at the end goes too: in C++ it would carry a comment on over the next line. */
export const plain = (s: string): string => oneLine(s.replace(HIDDEN, "")).replace(/(?:\\|\?\?\/|\s)+$/, "");

export type Words = {
  t: StarterMessages;
  /** A placed part's name, safe in a comment or (through cString / pyString) a literal. */
  name(id: string): string;
  /** "TT motor (L298N OUT1/OUT2)". */
  wheel(driver: string, w: Wheel): string;
  /** A wired board pin's partners in words, the ones behind a level shifter too. */
  partners(p: Pin): string;
  /** A part's pin labels, for a reason. */
  label(part: string, pin: string): string;
};

export function wordsFor(d: Design, plan: ProgramPlan, lang: Lang): Words {
  const t = STARTER[lang];
  const texts = pinTexts(d, lang);
  const name = (id: string) => plain(texts.partName(id)) || plain(d.parts.find((p) => p.id === id)?.type ?? "");
  return {
    t,
    name,
    wheel: (driver, w) => t.onOutputs(name(driver), w.out.map((o) => texts.pinLabel(driver, o)).join("/"), w.motor && name(w.motor)),
    partners(p) {
      const beyond = plan.jobs.flatMap((j) => pinsOf(j).filter((q) => q.sp === p.sp && q.through).map(() => j.id));
      const near = plain(texts.partnersText(p.sp.partners));
      return beyond.length ? `${near} -> ${[...new Set(beyond)].map(name).join(", ")}` : near;
    },
    label: (part, pin) => plain(texts.pinLabel(part, pin)),
  };
}

/** Every board pin a job names. */
export function pinsOf(job: Job): Pin[] {
  const found: Pin[] = [];
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") {
      if ("sp" in v && "def" in v) found.push(v as Pin);
      else Object.values(v).forEach(walk);
    }
  };
  walk(job);
  return found;
}

/** Names for the program's own variables and functions: `servo`, then `servo2`; every one ASCII, none used twice. */
export function namer() {
  const used = new Set<string>();
  return (base: string): string => {
    let n = base;
    for (let i = 2; used.has(n); i++) n = `${base}${i}`;
    used.add(n);
    return n;
  };
}

/** A message split at its {0}, {1}… slots: text and slot numbers in turn. */
export const pieces = (message: string): (string | number)[] =>
  message
    .split(/(\{\d\})/)
    .filter((x) => x !== "")
    .map((x) => (/^\{\d\}$/.test(x) ? Number(x[1]) : x));

export const SERVO_PATH = [60, 120, 90] as const;
/** The motors' part power (percent) and how long each way (ms). */
export const MOTOR_PERCENT = 60;
export const MOTOR_MS = 800;
export const STEP_COUNT = 50;
/** Half a step pulse, in ms. */
export const STEP_HALF_MS = 3;
export const BEEP_HZ = 2000;
/** The strip's brightest channel, of 255: one dim LED takes a few milliamps. */
export const PIXEL_LEVEL = 40;

/** The jobs that move something, so the program warns and waits first. */
export const movesThings = (jobs: Job[]): boolean => jobs.some((j) => ["servo", "servoDriver", "motors", "stepper", "relay"].includes(j.kind));
export const jobsOf = <K extends Job["kind"]>(jobs: Job[], kind: K): JobOf<K>[] => jobs.filter((j): j is JobOf<K> => j.kind === kind);

/** A filter that lets each comment through once: a second motor's function doesn't explain motors again. `always` is for what must be said each time. */
export function onceEach(always: string[]) {
  const said = new Set<string>();
  return (comment: string): boolean => always.includes(comment) || (!said.has(comment) && said.add(comment) !== undefined);
}
