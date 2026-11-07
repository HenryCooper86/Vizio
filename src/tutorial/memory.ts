import { TUTORIAL_NAME, TUTORIAL_NAMES } from "../i18n/names";
import { TUTORIAL_IDS, type TutorialId } from "./defs";
import type { Lang } from "../i18n/lang";

/** What this browser remembers about the tutorial. Every read and write may fail (blocked storage). */
export const TUTORIAL_KEY = "vizio-maker-v1:tutorial";

export type TutorialMemory = {
  answer?: "started" | "dismissed" | "finished";
  /** The id of the design the tutorial is running in. */
  running?: string;
  /** Which tutorial runs there; a record without it, but with `running`, is the first. */
  tutorial?: TutorialId;
  /** The tutorials finished, in the order they were finished. */
  done?: TutorialId[];
};

const isId = (v: unknown): v is TutorialId => typeof v === "string" && (TUTORIAL_IDS as string[]).includes(v);

/** The tutorial the record says is running: its own id, or the first for an old record. */
export function runningTutorial(m: TutorialMemory): TutorialId | undefined {
  return m.running === undefined ? undefined : (m.tutorial ?? "first-wiring");
}

export const TUTORIAL_DESIGN_NAME = TUTORIAL_NAME.en;

const ANSWERS = ["started", "dismissed", "finished"];

export function readTutorial(): TutorialMemory {
  try {
    const raw = localStorage.getItem(TUTORIAL_KEY);
    if (!raw) return {};
    const v: unknown = JSON.parse(raw);
    if (typeof v !== "object" || v === null || Array.isArray(v)) return {};
    const o = v as Record<string, unknown>;
    const m: TutorialMemory = {};
    if (typeof o.answer === "string" && ANSWERS.includes(o.answer)) m.answer = o.answer as TutorialMemory["answer"];
    // A record naming a tutorial this build doesn't know is not an old first-tutorial record: drop its run.
    const unknownTutorial = o.tutorial !== undefined && !isId(o.tutorial);
    if (typeof o.running === "string" && !unknownTutorial) m.running = o.running;
    if (isId(o.tutorial)) m.tutorial = o.tutorial;
    if (Array.isArray(o.done)) {
      const done = o.done.filter(isId).filter((id, i, all) => all.indexOf(id) === i);
      if (done.length > 0) m.done = done;
    }
    return m;
  } catch {
    return {};
  }
}

export function writeTutorial(m: TutorialMemory): void {
  try {
    localStorage.setItem(TUTORIAL_KEY, JSON.stringify(m));
  } catch {
    // Blocked or full storage only means the offer may show again.
  }
}

/** "My first robot", or the first of "My first robot 2", "3"... not already taken. */
export function tutorialDesignName(existing: string[], lang: Lang = "en", id: TutorialId = "first-wiring"): string {
  const base = TUTORIAL_NAMES[lang][id];
  const taken = new Set(existing);
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const name = `${base} ${n}`;
    if (!taken.has(name)) return name;
  }
}
