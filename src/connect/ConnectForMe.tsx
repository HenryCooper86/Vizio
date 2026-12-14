// The "Connect it for me" section of a placed part's card (R180): a button, a
// preview of the wires the plan would add and of what it leaves, and Apply,
// which adds them as one undo step. Nothing changes until Apply, and a plan
// made for an older design is dropped rather than applied. When the wiring
// needs a part the design doesn't have, the plan says which it would add, and
// a box leaves it out (R185).

import { WandSparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Design, PinRef, PlacedPart } from "../design/types";
import { CONNECT, type ConnectMessages, type TakesVolts } from "../i18n/connect";
import type { Lang } from "../i18n/lang";
import { useLang } from "../i18n/LangProvider";
import { pinLabelText } from "../i18n/partText";
import { getPart } from "../parts/catalog";
import { resolvePins, type PinDef } from "../parts/types";
import { addedText } from "./addedText";
import "./connect.css";
import { canConnect, planConnection, type ConnectPlan, type ConnectResult, type LeftPin } from "./plan";
import { planWithParts } from "./withParts";

type Props = {
  design: Design;
  part: PlacedPart;
  /** The latest design, to make sure the plan is still for it. */
  getDesign(): Design;
  onApply(d: Design): void;
  /** Said to screen readers once the wires are in. */
  onSaid(text: string): void;
  /** The edit brought parts in. */
  onPartsAdded?(): void;
};

function pinOf(d: Design, ref: PinRef): { part: PlacedPart; pin: PinDef } | null {
  const part = d.parts.find((p) => p.id === ref.part);
  const def = part && getPart(part.type);
  const pin = def && resolvePins(def, part.settings).find((p) => p.id === ref.pin);
  return part && pin ? { part, pin } : null;
}

const pinText = (d: Design, ref: PinRef, lang: Lang) => {
  const found = pinOf(d, ref);
  return found ? pinLabelText(lang, found.pin.label) : ref.pin;
};
const endText = (d: Design, ref: PinRef, lang: Lang) => `${pinOf(d, ref)?.part.name ?? ref.part} · ${pinText(d, ref, lang)}`;

/** One "left for you" line, worded by its reason. Motor terminals left for the same reason share a line. */
function leftLines(plan: ConnectPlan, t: ConnectMessages, lang: Lang): string[] {
  const label = (l: LeftPin) => pinText(plan.design, { part: plan.part, pin: l.pin }, lang);
  const takes = (l: LeftPin): TakesVolts | null => {
    const pin = pinOf(plan.design, { part: plan.part, pin: l.pin })?.pin;
    return pin && (pin.minInVolts || pin.maxInVolts) ? { min: pin.minInVolts?.value, max: pin.maxInVolts?.value } : null;
  };
  const lines: string[] = [];
  const noDriver = plan.left.filter((l) => l.why === "no-driver");
  if (noDriver.length) lines.push(t.left.noDriver(noDriver.map(label).join(", ")));
  for (const l of plan.left) {
    if (l.why === "no-driver") continue;
    if (l.why === "check" && l.turnedDown) lines.push(t.left.check(label(l), l.turnedDown.what, l.turnedDown.fix));
    else if (l.why === "no-supply") lines.push(t.left.noSupply(label(l), takes(l)));
    else if (l.why === "load-supply") lines.push(t.left.loadSupply(label(l), takes(l)));
    else if (l.why === "no-pin") lines.push(t.left.noPin(label(l)));
    else lines.push(t.left.yours(label(l)));
  }
  return lines;
}

export function ConnectForMe({ design, part, getDesign, onApply, onSaid, onPartsAdded }: Props) {
  const { lang } = useLang();
  const t = CONNECT[lang];
  const [shown, setShown] = useState<{ base: Design; whole: ConnectResult; bare: ConnectResult } | null>(null);
  const [withParts, setWithParts] = useState(true);
  // A plan is for the design it was made from: any edit takes it down.
  useEffect(() => {
    if (shown && shown.base !== design) setShown(null);
  }, [design, shown]);
  const offered = useMemo(() => canConnect(design, part.id), [design, part.id]);
  if (!offered && !shown) return null;

  const plan = (board?: string) => {
    const whole = planWithParts(design, part.id, { board, lang });
    const bare = whole.ok && whole.added.length ? planConnection(design, part.id, { board, lang }) : whole;
    setWithParts(true);
    setShown({ base: design, whole, bare });
  };
  const extra = shown?.whole.ok ? shown.whole.added : [];
  const result = shown && (withParts ? shown.whole : shown.bare);

  return (
    <div className="card-connect" data-connect-for-me="">
      {!shown && (
        <>
          <button type="button" className="icon-btn" data-connect-plan="" onClick={() => plan()}>
            <WandSparkles aria-hidden size={16} />
            {t.button}
          </button>
          <p className="card-help">{t.help}</p>
        </>
      )}
      {result && !result.ok && (
        <div className="card-connect-plan" role="group" aria-label={t.button}>
          <p className="card-line">{t.refused[result.reason]}</p>
          {result.reason === "which-board" && result.boards && (
            <div className="card-field">
              <label htmlFor={`connect-board-${part.id}`}>{t.whichBoard}</label>
              <select id={`connect-board-${part.id}`} defaultValue="" data-connect-board="" onChange={(e) => e.target.value && plan(e.target.value)}>
                <option value="" disabled>
                  …
                </option>
                {result.boards.map((id) => (
                  <option key={id} value={id}>
                    {design.parts.find((p) => p.id === id)?.name ?? id}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="card-actions">
            <button type="button" className="icon-btn" onClick={() => setShown(null)}>
              {t.cancel}
            </button>
          </div>
        </div>
      )}
      {result?.ok && (
        <div
          className="card-connect-plan"
          role="group"
          aria-label={t.button}
          data-connect-wires={result.wires.length}
          data-connect-added={result.added.length}
          data-connect-complete={result.complete ? "" : undefined}
        >
          {extra.length > 0 && shown?.whole.ok && (
            <label className="card-connect-parts">
              <input type="checkbox" checked={withParts} data-connect-parts="" onChange={(e) => setWithParts(e.target.checked)} />
              <span>{t.alsoAdd(extra.map((id) => addedText((shown.whole as ConnectPlan).design, id, lang)))}</span>
            </label>
          )}
          {result.wires.length > 0 ? (
            <>
              <p className="card-line card-connect-head">{t.heading(result.wires.length)}</p>
              <ul className="card-connect-list">
                {result.wires.map((w) => (
                  <li key={w.id}>
                    {w.bridge
                      ? t.bridge(endText(result.design, w.from, lang), endText(result.design, w.to, lang))
                      : t.wire((w.from.part === part.id ? pinText : endText)(result.design, w.from, lang), endText(result.design, w.to, lang))}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="card-line">{t.nothing}</p>
          )}
          {result.left.length > 0 && (
            <>
              <p className="card-line card-connect-head">{t.leftHeading}</p>
              <ul className="card-connect-list card-connect-left">
                {leftLines(result, t, lang).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </>
          )}
          {/* The part's own to-finish note only repeats the pins listed above. */}
          {result.left.length === 0 && result.remaining.length > 0 && (
            <>
              <p className="card-line card-connect-head">{t.stillHeading}</p>
              <ul className="card-connect-list card-connect-left">
                {result.remaining.map((w) => (
                  <li key={w.id}>
                    {w.what} {w.fix}
                  </li>
                ))}
              </ul>
            </>
          )}
          {result.optional.length > 0 && <p className="card-help">{t.optional(result.optional.map((pin) => pinText(result.design, { part: result.part, pin }, lang)))}</p>}
          {result.wires.length > 0 && <p className="card-help">{t.checked}</p>}
          <div className="card-actions">
            {result.wires.length > 0 && (
              <button
                type="button"
                className="icon-btn primary"
                data-connect-apply=""
                onClick={() => {
                  if (getDesign() !== shown!.base) return setShown(null);
                  onApply(result.design);
                  onSaid(t.done(result.wires.length, result.added.length));
                  if (result.added.length) onPartsAdded?.();
                  setShown(null);
                }}
              >
                {t.apply(result.wires.length, result.added.length)}
              </button>
            )}
            <button type="button" className="icon-btn" onClick={() => setShown(null)}>
              {t.cancel}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
