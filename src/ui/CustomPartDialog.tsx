// The form for the maker's own part: its name, kind and pins, with only the
// fields each pin's kind needs (rulings R151). Opened from the parts library
// ("Make your own part", a part's edit button) and from a placed part's card;
// never for a read-only design. Save checks every field (customPartForm.ts)
// and on a failure says how many need fixing and moves focus to the first.

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { CUSTOM_PARTS } from "../i18n/customParts";
import { PART_CARD } from "../i18n/partCard";
import { PART_ACCENTS } from "../parts/accents";
import { PREVIEW_PART_ID, setPreviewCustomPart } from "../parts/customRegistry";
import { errorText } from "../i18n/errors";
import { useLang } from "../i18n/LangProvider";
import { categoryLabel } from "../i18n/partText";
import {
  CUSTOM_CATEGORIES,
  CUSTOM_DESCRIPTION_MAX,
  CUSTOM_LABEL_MAX,
  CUSTOM_MA_MAX,
  CUSTOM_NAME_MAX,
  CUSTOM_PIN_KINDS,
  CUSTOM_PIN_SIDES,
  CUSTOM_PINS_MAX,
  CUSTOM_VOLTS_MAX,
  INPUT_NEEDS,
  OUTPUT_NEEDS,
  type CustomCategory,
  type CustomPartSpec,
  type CustomPinKind,
  type CustomPinSide,
  type InputNeed,
  type OutputNeed,
} from "../parts/custom";
import type { PartSaveResult } from "../storage/customParts";
import {
  blankPin,
  checkDraft,
  draftFrom,
  newDraft,
  nextPinId,
  pinKey,
  type Draft,
  type DraftPin,
  type FieldKey,
  type PinField,
} from "./customPartForm";
import { DialogHead } from "./DialogHead";
import { partBox } from "./layout";
import { paletteFor } from "./palette";
import { PartBox } from "./PartBox";
import { ICON_STROKE, IconShapes, OWN_ICON_CHOICES, partLook } from "./partLook";
import { ICON_NODES } from "./partIcons";
import { useTheme } from "./ThemeProvider";
import { useModalDialog } from "./useModalDialog";

type Props = {
  open: boolean;
  /** The part to edit, or null to make a new one. */
  spec: CustomPartSpec | null;
  /**
   * A new part that starts filled in (a copy of a catalog part, or just a
   * name typed in the library's search): `spec` is then null, and nothing
   * is saved until Save.
   */
  template?: CustomPartSpec | null;
  /** The catalog part `template` copies, named in a line above the form. */
  templateOf?: string;
  /** The part is in this device's library (Delete is offered). */
  inLibrary: boolean;
  /** The open design places the part (saving updates its copy too). */
  usedInDesign: boolean;
  onSave(spec: CustomPartSpec): PartSaveResult;
  onDelete(id: string): PartSaveResult;
  onClose(): void;
};

export function CustomPartDialog(p: Props) {
  const { lang } = useLang();
  const t = CUSTOM_PARTS[lang];
  const f = t.form;
  const x = PART_CARD[lang];
  const palette = paletteFor(useTheme().theme);
  const ref = useRef<HTMLDialogElement>(null);
  const uid = useId();
  const [draft, setDraft] = useState<Draft>(() => newDraft());
  const [showErrors, setShowErrors] = useState(false);
  const [failed, setFailed] = useState<Extract<
    PartSaveResult,
    { ok: false }
  > | null>(null);
  const [confirming, setConfirming] = useState(false);
  // Bumped to move focus after the render that shows it: a field key, or a pin's label.
  const [focus, setFocus] = useState<{
    key: FieldKey | "add" | "keep";
    n: number;
  } | null>(null);

  const close = useModalDialog(ref, p.open, p.onClose, () => {
    setDraft(p.spec ? draftFrom(p.spec) : p.template ? draftFrom(p.template) : newDraft());
    lastGood.current = null;
    setShowErrors(false);
    setFailed(null);
    setConfirming(false);
    setFocus(null);
  });

  useEffect(() => {
    if (!focus) return;
    const el =
      focus.key === "add"
        ? ref.current?.querySelector<HTMLElement>("[data-add-pin]")
        : focus.key === "keep"
          ? ref.current?.querySelector<HTMLElement>("[data-keep-part]")
          : ref.current?.querySelector<HTMLElement>(
              `[data-field="${CSS.escape(focus.key)}"]`,
            );
    el?.focus();
  }, [focus]);

  const checked = checkDraft(draft, t.errors);
  // The preview draws the last version of the form that was a valid part.
  const lastGood = useRef<CustomPartSpec | null>(null);
  if (p.open && checked.spec) lastGood.current = checked.spec;
  const shown = p.open ? lastGood.current : null;
  setPreviewCustomPart(shown); // during render, as useDesign registers a design's parts: the preview below reads it
  useEffect(() => () => setPreviewCustomPart(null), []);
  const errors = showErrors ? checked.errors : [];
  const errorOf = (key: FieldKey) => errors.find((e) => e.key === key)?.message;
  const focusOn = (key: FieldKey | "add" | "keep") =>
    setFocus((x) => ({ key, n: (x?.n ?? 0) + 1 }));

  const save = () => {
    if (checked.errors.length || !checked.spec) {
      setShowErrors(true);
      // No pins (or too many) is fixed at Add pin, which the message describes.
      const first = checked.errors[0]?.key ?? "name";
      focusOn(first === "pins" ? "add" : first);
      return;
    }
    const r = p.onSave(checked.spec);
    if (!r.ok) {
      setFailed(r);
      return;
    }
    close();
  };

  const remove = () => {
    if (!p.spec) return;
    const r = p.onDelete(p.spec.id);
    if (!r.ok) {
      setConfirming(false);
      setFailed(r);
      return;
    }
    close();
  };

  const setPin = (id: string, patch: Partial<DraftPin>) =>
    setDraft((d) => ({
      ...d,
      pins: d.pins.map((x) => (x.id === id ? { ...x, ...patch } : x)),
    }));
  const addPin = () => {
    if (draft.pins.length >= CUSTOM_PINS_MAX) return;
    const id = nextPinId(draft.pins);
    setDraft((d) => ({ ...d, pins: [...d.pins, blankPin(id)] }));
    focusOn(pinKey(id, "label"));
  };
  const removePin = (i: number) => {
    const next = draft.pins[i + 1] ?? draft.pins[i - 1];
    setDraft((d) => ({ ...d, pins: d.pins.filter((_, j) => j !== i) }));
    focusOn(next ? pinKey(next.id, "label") : "add");
  };
  const movePin = (i: number, by: -1 | 1) => {
    const j = i + by;
    if (j < 0 || j >= draft.pins.length) return;
    setDraft((d) => {
      const pins = [...d.pins];
      [pins[i], pins[j]] = [pins[j], pins[i]];
      return { ...d, pins };
    });
  };

  /** Props tying an input to its label, its help and its error. */
  const field = (key: FieldKey, help?: string) => {
    const err = errorOf(key);
    const describedBy = [
      err ? `${uid}-${key}-err` : null,
      help ? `${uid}-${key}-help` : null,
    ]
      .filter(Boolean)
      .join(" ");
    return {
      id: `${uid}-${key}`,
      "data-field": key,
      "aria-invalid": err ? true : undefined,
      "aria-describedby": describedBy || undefined,
    };
  };
  const helpText = ({ k, text }: { k: FieldKey; text: string }) => (
    <p id={`${uid}-${k}-help`} className="cp-help">
      {text}
    </p>
  );
  const errText = ({ k }: { k: FieldKey }) => {
    const e = errorOf(k);
    return e ? (
      <p id={`${uid}-${k}-err`} className="cp-error">
        {e}
      </p>
    ) : null;
  };
  const textField = ({
    k,
    label,
    value,
    max,
    help,
    onChange,
  }: {
    k: FieldKey;
    label: string;
    value: string;
    max: number;
    help?: string;
    onChange(v: string): void;
  }) => (
    <div className="cp-field">
      <label htmlFor={`${uid}-${k}`}>{label}</label>
      <input
        type="text"
        {...field(k, help)}
        value={value}
        maxLength={max}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
      />
      {help && helpText({ k, text: help })}
      {errText({ k: k })}
    </div>
  );
  const numField = ({
    k,
    label,
    value,
    max,
    onChange,
  }: {
    k: FieldKey;
    label: string;
    value: string;
    max: number;
    onChange(v: string): void;
  }) => (
    <div className="cp-field">
      <label htmlFor={`${uid}-${k}`}>{label}</label>
      <input
        type="number"
        inputMode="decimal"
        min={0}
        max={max}
        step="any"
        {...field(k)}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {errText({ k: k })}
    </div>
  );
  const checkField = ({
    id,
    label,
    checked: on,
    help,
    onChange,
  }: {
    id: string;
    label: string;
    checked: boolean;
    help?: ReactNode;
    onChange(v: boolean): void;
  }) => (
    <div className="cp-check">
      <input
        type="checkbox"
        id={id}
        checked={on}
        onChange={(e) => onChange(e.target.checked)}
      />
      <label htmlFor={id}>{label}</label>
      {help}
    </div>
  );

  const powerIns = draft.pins.filter((x) => x.kind === "power-in");
  const pinName = (x: DraftPin) =>
    x.label.trim() || f.pin(draft.pins.indexOf(x) + 1);

  const pinFields = (pin: DraftPin): ReactNode => {
    const k = (fl: PinField) => pinKey(pin.id, fl);
    const set = (patch: Partial<DraftPin>) => setPin(pin.id, patch);
    // Where a power output's or a driver output's current comes from: one of this part's power inputs.
    const fromField = powerIns.length > 0 && (
              <div className="cp-field">
                <label htmlFor={`${uid}-${k("from")}`}>{f.from}</label>
                <select
                  {...field(k("from"))}
                  value={pin.from}
                  onChange={(e) => set({ from: e.target.value })}
                >
                  <option value="">{f.fromNone}</option>
                  {powerIns.map((x) => (
                    <option key={x.id} value={x.id}>
                      {pinName(x)}
                    </option>
                  ))}
                  {pin.from && !powerIns.some((x) => x.id === pin.from) && (
                    <option value={pin.from} disabled>
                      —
                    </option>
                  )}
                </select>
                {errText({ k: k("from") })}
              </div>
            );
    switch (pin.kind) {
      case "power-in":
        return (
          <>
            {numField({
              k: k("minV"),
              label: f.minV,
              value: pin.minV,
              max: CUSTOM_VOLTS_MAX,
              onChange: (v) => set({ minV: v }),
            })}
            {numField({
              k: k("maxV"),
              label: f.maxV,
              value: pin.maxV,
              max: CUSTOM_VOLTS_MAX,
              onChange: (v) => set({ maxV: v }),
            })}
            {numField({
              k: k("peakMa"),
              label: f.drawPeak,
              value: pin.peakMa,
              max: CUSTOM_MA_MAX,
              onChange: (v) => set({ peakMa: v }),
            })}
            {numField({
              k: k("typicalMa"),
              label: f.drawTypical,
              value: pin.typicalMa,
              max: CUSTOM_MA_MAX,
              onChange: (v) => set({ typicalMa: v }),
            })}
          </>
        );
      case "power-out":
        return (
          <>
            {numField({
              k: k("volts"),
              label: f.volts,
              value: pin.volts,
              max: CUSTOM_VOLTS_MAX,
              onChange: (v) => set({ volts: v }),
            })}
            {numField({
              k: k("maxMa"),
              label: f.giveMa,
              value: pin.maxMa,
              max: CUSTOM_MA_MAX,
              onChange: (v) => set({ maxMa: v }),
            })}
            {fromField}
          </>
        );
      case "motor":
        return (
          <>
            {numField({
              k: k("peakMa"),
              label: f.stall,
              value: pin.peakMa,
              max: CUSTOM_MA_MAX,
              onChange: (v) => set({ peakMa: v }),
            })}
            {numField({
              k: k("typicalMa"),
              label: f.running,
              value: pin.typicalMa,
              max: CUSTOM_MA_MAX,
              onChange: (v) => set({ typicalMa: v }),
            })}
          </>
        );
      case "motor-out":
        return <>{fromField}</>;
      case "signal-in":
      case "signal-out": {
        const levelValue =
          pin.levelMode === "follows"
            ? `follows:${pin.follows}`
            : pin.levelMode;
        const dangling =
          pin.levelMode === "follows" &&
          !powerIns.some((x) => x.id === pin.follows);
        return (
          <>
            <div className="cp-field">
              <label htmlFor={`${uid}-${k("levelMode")}`}>{f.level}</label>
              <select
                {...field(k("levelMode"))}
                value={levelValue}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v.startsWith("follows:"))
                    set({ levelMode: "follows", follows: v.slice(8) });
                  else set({ levelMode: v as "unknown" | "fixed" });
                }}
              >
                <option value="unknown">{f.levelUnknown}</option>
                {powerIns.map((x) => (
                  <option key={x.id} value={`follows:${x.id}`}>
                    {f.levelFollows(pinName(x))}
                  </option>
                ))}
                <option value="fixed">{f.levelFixed}</option>
                {dangling && (
                  <option value={levelValue} disabled>
                    —
                  </option>
                )}
              </select>
              {errText({ k: k("levelMode") })}
            </div>
            {pin.levelMode === "fixed" &&
              numField({
                k: k("levelV"),
                label: f.levelV,
                value: pin.levelV,
                max: CUSTOM_VOLTS_MAX,
                onChange: (v) => set({ levelV: v }),
              })}
            <div className="cp-field">
              <label htmlFor={`${uid}-${pin.id}-needs`}>{f.needs}</label>
              {pin.kind === "signal-in" ? (
                <select
                  id={`${uid}-${pin.id}-needs`}
                  value={pin.needIn}
                  onChange={(e) =>
                    set({ needIn: e.target.value as InputNeed | "" })
                  }
                >
                  <option value="">{f.needsAny}</option>
                  {INPUT_NEEDS.map((n) => (
                    <option key={n} value={n}>
                      {f.inputNeeds[n]}
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  id={`${uid}-${pin.id}-needs`}
                  value={pin.needOut}
                  onChange={(e) =>
                    set({ needOut: e.target.value as OutputNeed | "" })
                  }
                >
                  <option value="">{f.needsAny}</option>
                  {OUTPUT_NEEDS.map((n) => (
                    <option key={n} value={n}>
                      {f.outputNeeds[n]}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {pin.kind === "signal-in" &&
              checkField({
                id: `${uid}-${pin.id}-5v`,
                label: f.tolerant5V,
                checked: pin.tolerant5V,
                onChange: (v) => set({ tolerant5V: v }),
              })}
          </>
        );
      }
      default:
        return null;
    }
  };

  const failedText =
    failed && errorText(lang, failed.code, failed.params, failed.message);
  return (
    <dialog
      ref={ref}
      className="designs-dialog custom-part-dialog"
      aria-labelledby={`${uid}-title`}
      onClose={p.onClose}
    >
      <DialogHead
        id={`${uid}-title`}
        title={p.spec ? f.titleEdit : f.titleNew}
        closeLabel={f.close}
        onClose={close}
      />
      {/* Drawn only while open, so a closed form leaves no fields on the page. noValidate: the
          form's own messages, in the maker's language, replace the browser's. */}
      {p.open && (
        <form
          noValidate
          className="cp-form"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <p className="cp-intro">{f.intro}</p>
          {!p.spec && p.template && p.templateOf && (
            <p className="cp-intro" data-copy-note="">
              {x.form.copyNote(p.templateOf)}
            </p>
          )}
          {p.spec && p.usedInDesign && <p className="cp-intro">{f.editNote}</p>}
          {errors.length > 0 && (
            <p role="alert" className="dialog-error" data-form-errors="">
              {f.fixFields(errors.length)}
            </p>
          )}
          {failedText && (
            <p role="alert" className="dialog-error">
              {failedText}
            </p>
          )}
          <div className="cp-part">
            {textField({
              k: "name",
              label: f.name,
              value: draft.name,
              max: CUSTOM_NAME_MAX,
              onChange: (v) => setDraft((d) => ({ ...d, name: v })),
            })}
            <div className="cp-field">
              <label htmlFor={`${uid}-category`}>{f.category}</label>
              <select
                id={`${uid}-category`}
                value={draft.category}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    category: e.target.value as CustomCategory,
                  }))
                }
              >
                {CUSTOM_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {categoryLabel(lang, c)}
                  </option>
                ))}
              </select>
            </div>
            {textField({
              k: "description",
              label: f.description,
              value: draft.description,
              max: CUSTOM_DESCRIPTION_MAX,
              onChange: (v) => setDraft((d) => ({ ...d, description: v })),
            })}
            <div className="cp-check cp-wide">
              <input
                type="checkbox"
                id={`${uid}-makesPower`}
                data-field="makesPower"
                checked={draft.makesPower}
                aria-invalid={errorOf("makesPower") ? true : undefined}
                aria-describedby={[
                  `${uid}-makesPower-help`,
                  errorOf("makesPower") ? `${uid}-makesPower-err` : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, makesPower: e.target.checked }))
                }
              />
              <label htmlFor={`${uid}-makesPower`}>{f.makesPower}</label>
              {helpText({ k: "makesPower", text: f.makesPowerHelp })}
              {errText({ k: "makesPower" })}
            </div>
          </div>

          <div className="cp-look">
            <div className="cp-look-fields">
              <fieldset className="cp-swatches" data-part-accent="">
                <legend>{x.form.colour}</legend>
                <div className="tone-row">
                  {(["", ...PART_ACCENTS] as const).map((a) => (
                    <label key={a || "auto"} className="tone" title={a ? x.accents[a] : x.form.colourAuto}>
                      <input
                        type="radio"
                        name={`${uid}-accent`}
                        value={a}
                        checked={draft.accent === a}
                        onChange={() => setDraft((d) => ({ ...d, accent: a }))}
                      />
                      <span
                        className={`tone-dot${a ? "" : " tone-auto"}`}
                        style={a ? { background: palette.partAccent[a].color } : undefined}
                        aria-hidden="true"
                      />
                      <span className="sr-only">{a ? x.accents[a] : x.form.colourAuto}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset className="cp-icons" data-part-icon-choice="">
                <legend>{x.form.icon}</legend>
                <div className="icon-row">
                  {OWN_ICON_CHOICES.map((name, i) => {
                    const value = name === "part-own" ? "" : name;
                    const label = value ? x.form.iconChoice(i) : x.form.iconDefault;
                    return (
                      <label key={name} className="icon-choice" title={label}>
                        <input
                          type="radio"
                          name={`${uid}-icon`}
                          value={value}
                          checked={draft.icon === value}
                          onChange={() => setDraft((d) => ({ ...d, icon: value }))}
                        />
                        <svg aria-hidden="true" viewBox="0 0 24 24" width={18} height={18} stroke="currentColor" {...ICON_STROKE}>
                          <IconShapes icon={ICON_NODES[name]!} />
                        </svg>
                        <span className="sr-only">{label}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            </div>
            <figure className="cp-preview" data-part-preview="">
              <figcaption>{x.form.preview}</figcaption>
              {shown ? <Preview name={shown.name} lang={lang} palette={palette} /> : <div className="cp-preview-empty" />}
              <p className="cp-help">{x.form.previewHelp}</p>
            </figure>
          </div>

          <fieldset className="cp-pins">
            <legend>{f.pins}</legend>
            <p className="cp-help">{f.pinsHelp}</p>
            {errText({ k: "pins" })}
            <ol className="cp-pin-list">
              {draft.pins.map((pin, i) => {
                const n = i + 1;
                return (
                  <li key={pin.id} className="cp-pin" data-pin-row={pin.id}>
                    <fieldset>
                      {/* The legend names the group for a screen reader; the same words show in the head row, beside the pin's buttons. */}
                      <legend className="sr-only">{f.pin(n)}</legend>
                      <div className="cp-pin-head">
                        <span className="cp-pin-title" aria-hidden="true">
                          {f.pin(n)}
                        </span>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={f.moveUp(n)}
                          title={f.moveUp(n)}
                          aria-disabled={i === 0 || undefined}
                          onClick={() => movePin(i, -1)}
                        >
                          <ArrowUp aria-hidden size={16} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={f.moveDown(n)}
                          title={f.moveDown(n)}
                          aria-disabled={
                            i === draft.pins.length - 1 || undefined
                          }
                          onClick={() => movePin(i, 1)}
                        >
                          <ArrowDown aria-hidden size={16} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={f.removePin(n)}
                          title={f.removePin(n)}
                          onClick={() => removePin(i)}
                        >
                          <Trash2 aria-hidden size={16} />
                        </button>
                      </div>
                      <div className="cp-grid">
                        {textField({
                          k: pinKey(pin.id, "label"),
                          label: f.label,
                          value: pin.label,
                          max: CUSTOM_LABEL_MAX,
                          help: i === 0 ? f.labelHelp : undefined,
                          onChange: (v) => setPin(pin.id, { label: v }),
                        })}
                        <div className="cp-field">
                          <label htmlFor={`${uid}-${pin.id}-kind`}>
                            {f.kind}
                          </label>
                          <select
                            id={`${uid}-${pin.id}-kind`}
                            data-pin-kind=""
                            value={pin.kind}
                            onChange={(e) =>
                              setPin(pin.id, {
                                kind: e.target.value as CustomPinKind,
                              })
                            }
                          >
                            {CUSTOM_PIN_KINDS.map((k) => (
                              <option key={k} value={k}>
                                {f.kinds[k]}
                              </option>
                            ))}
                          </select>
                        </div>
                        {pinFields(pin)}
                        <div className="cp-field">
                          <label htmlFor={`${uid}-${pin.id}-side`}>{x.form.side}</label>
                          <select
                            id={`${uid}-${pin.id}-side`}
                            data-pin-side=""
                            value={pin.side}
                            onChange={(e) => setPin(pin.id, { side: e.target.value as CustomPinSide | "auto" })}
                          >
                            <option value="auto">{x.form.sides.auto}</option>
                            {CUSTOM_PIN_SIDES.map((sd) => (
                              <option key={sd} value={sd}>
                                {x.form.sides[sd]}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      {checkField({
                        id: `${uid}-${pin.id}-required`,
                        label: f.required,
                        checked: pin.required,
                        onChange: (v) => setPin(pin.id, { required: v }),
                      })}
                    </fieldset>
                  </li>
                );
              })}
            </ol>
            <button
              type="button"
              className="icon-btn"
              data-add-pin=""
              aria-describedby={errorOf("pins") ? `${uid}-pins-err` : undefined}
              disabled={draft.pins.length >= CUSTOM_PINS_MAX}
              onClick={addPin}
            >
              <Plus aria-hidden size={16} />
              {f.addPin}
            </button>
          </fieldset>

          {confirming && p.spec && (
            <div
              className="confirm"
              role="group"
              aria-labelledby={`${uid}-confirm`}
            >
              <p id={`${uid}-confirm`}>{f.confirmDelete(p.spec.name)}</p>
              <button
                type="button"
                className="icon-btn danger"
                data-confirm-delete=""
                onClick={remove}
              >
                {f.confirm}
              </button>
              <button
                type="button"
                className="icon-btn"
                data-keep-part=""
                onClick={() => setConfirming(false)}
              >
                {f.keep}
              </button>
            </div>
          )}
          <div className="dialog-actions cp-actions">
            <button
              type="submit"
              className="icon-btn cp-save"
              data-save-part=""
            >
              {f.save}
            </button>
            <button type="button" className="icon-btn" onClick={close}>
              {f.cancel}
            </button>
            {p.spec && p.inLibrary && !confirming && (
              <button
                type="button"
                className="icon-btn danger cp-delete"
                data-delete-part=""
                onClick={() => {
                  setConfirming(true);
                  focusOn("keep");
                }}
              >
                {f.delete}
              </button>
            )}
          </div>
        </form>
      )}
    </dialog>
  );
}

/** The part as the diagram would draw it, from the registry's preview slot. Still: no glow, no pins to press. */
function Preview({ name, lang, palette }: { name: string; lang: "en" | "zh"; palette: ReturnType<typeof paletteFor> }) {
  const part = { id: "preview", type: PREVIEW_PART_ID, name, x: 0, y: 0, settings: {} };
  const box = partBox(part);
  const pad = 14;
  // partLook is asked so a changed colour or icon redraws even when the box's size is the same.
  const look = partLook(PREVIEW_PART_ID, palette);
  return (
    <svg
      className="cp-preview-svg"
      role="img"
      aria-label={name}
      data-preview-ink={look.color}
      viewBox={`${-pad} ${-pad} ${box.width + 2 * pad} ${box.height + 2 * pad}`}
      style={{ background: palette.canvas, maxWidth: box.width + 2 * pad }}
    >
      <PartBox part={part} lang={lang} palette={palette} />
    </svg>
  );
}
