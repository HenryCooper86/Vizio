// The starter program: a short, complete program for one wired board that
// does something with every part it can (reads and prints each sensor about
// once a second; moves or lights each actuator once, slowly), so a maker can
// upload it and see their wiring work. It is a first example to read, not the
// Serial Monitor's command sketch (src/sim/arduinoSketch.ts).
//
// plan.ts decides what is used and why a part is not; cpp.ts and python.ts
// spell it; this file puts the header on top. Pure, deterministic, no DOM: it
// also runs at build time for every wiring guide.

import { boardStem } from "../export/codeText";
import type { CodeLanguage } from "../export/pinSetupModel";
import { slugOf } from "../export/slug";
import type { Design } from "../design/types";
import { pinSetupMessages } from "../i18n/export";
import type { Lang } from "../i18n/lang";
import { writeCpp } from "./cpp";
import { programPlan } from "./plan";
import type { Reason } from "./plan";
import { writePython } from "./python";
import { movesThings, plain, wordsFor } from "./words";
import type { Words } from "./words";

/** `covered` and `left` are placed-part ids: what the program uses, and what is wired to this board that it doesn't. */
export type StarterProgram = { code: string; filename: string; language: CodeLanguage; covered: string[]; left: string[] };

export function reasonText(reason: Reason, w: Words, pixelPin: string): string {
  const r = w.t.reasons;
  switch (reason.why) {
    case "pins":
      return r.pins(reason.pins);
    case "sameAddress":
      return r.sameAddress(w.name(reason.other));
    case "heldOff":
      return r.heldOff(w.name(reason.other));
    case "sharedPin":
      return r.sharedPin(w.name(reason.other));
    case "pixelsPin":
      return r.pixelsPin(pixelPin);
    default:
      return r[reason.why];
  }
}

export const pixelPinOf = (language: CodeLanguage) => (language === "gpiozero" ? "GPIO10" : "19");

/**
 * Why a part wired to this board isn't in its starter program, as the
 * program's header words it; null when the program uses it, or when there is
 * no code for the board at all. The wiring guides say it where a page has no
 * program to show.
 */
export function starterGap(d: Design, boardPartId: string, partId: string, lang: Lang): string | null {
  const plan = programPlan(d, boardPartId, lang);
  const gap = plan?.left.find((l) => l.id === partId);
  return plan && gap ? reasonText(gap.reason, wordsFor(d, plan, lang), pixelPinOf(plan.setup.language)) : null;
}

/**
 * The starter program for one board of a design, or null where there is no
 * pin setup code for it or nothing the program could use is wired to it. The
 * header counts the design's problems and names the parts left out, so a
 * caller hiding the warnings (a running challenge) must not show it.
 */
export function starterProgram(d: Design, boardPartId: string, lang: Lang): StarterProgram | null {
  const plan = programPlan(d, boardPartId, lang);
  if (!plan || !plan.covered.length) return null;
  const language = plan.setup.language;
  const w = wordsFor(d, plan, lang);
  const { t } = w;
  const p = pinSetupMessages[lang];
  const c = language === "arduino" ? "//" : "#";
  const written = language === "arduino" ? writeCpp(plan, w) : writePython(plan, w, language);

  const out: string[] = [];
  const comment = (text: string) => out.push(`${c} ${plain(text)}`);
  comment(p.designLine(d.name));
  comment(p.boardLine(plan.board.name));
  comment(t.madeBy);
  comment(t.checkPins);
  if (movesThings(plan.jobs)) comment(t.movesOnce);
  if (language === "arduino") comment(t.serialMonitor);
  if (plan.board.type.startsWith("arduino-") && plan.setup.pins.some((x) => x.boardPin === "d0")) comment(t.uploadD0);
  if (plan.problems + plan.todos) comment(p.countLine(plan.problems, plan.todos));
  if (written.libraries.length) {
    comment(t.install);
    for (const l of written.libraries) comment(`- ${t.library(l.name, l.how)}`);
    if (language === "gpiozero" || language === "hobot") comment(t.pipRefuses);
  }
  if (plan.left.length) {
    comment(t.notIncluded);
    for (const l of plan.left) comment(`- ${t.leftPart(w.name(l.id), reasonText(l.reason, w, pixelPinOf(language)))}`);
  }
  out.push("", ...written.body);
  return {
    code: out.join("\n") + "\n",
    filename: `${slugOf(d.name)}-${boardStem(d, boardPartId)}-starter.${language === "arduino" ? "ino" : "py"}`,
    language,
    covered: plan.covered,
    left: plan.left.map((l) => l.id),
  };
}
