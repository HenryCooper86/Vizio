import { TUTORIAL_NAME } from "../i18n/names";
import type { Lang } from "../i18n/lang";

/** What this browser remembers about the tutorial. Every read and write may fail (blocked storage). */
export const TUTORIAL_KEY = "vizio-maker-v1:tutorial";

export type TutorialMemory = { answer?: "started" | "dismissed" | "finished"; running?: string };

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
    if (typeof o.running === "string") m.running = o.running;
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
export function tutorialDesignName(existing: string[], lang: Lang = "en"): string {
  const base = TUTORIAL_NAME[lang];
  const taken = new Set(existing);
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const name = `${base} ${n}`;
    if (!taken.has(name)) return name;
  }
}
