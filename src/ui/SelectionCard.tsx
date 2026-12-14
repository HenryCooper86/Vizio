// The floating card at the top right of the diagram: what's selected, and
// (unless read-only) the controls to change it. Every change goes through
// onApply, so each is one undo step.

import { isJointId, JOINT_IDS, takesJoint } from "../design/joint";
import { SIM3D } from "../i18n/sim3d";
import { Cable as CableIcon, Copy, CopyPlus, Pencil, Trash2, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { addWire, deleteCable, deletePart, deleteWire, duplicatePart, PARTS_LIMIT_MESSAGE, renamePart, setPartColor, setPartJoint, setPartNote, setSetting, WIRES_LIMIT_MESSAGE } from "../design/commands";
import { NAME_MAX, NOTE_MAX, type Design, type PinRef, type PortRef, type PlacedPart } from "../design/types";
import type { Lang } from "../i18n/lang";
import { useLang, useUi } from "../i18n/LangProvider";
import { partText, pinLabelText, portTypeLabel, type PartText } from "../i18n/partText";
import { UI, type UiMessages } from "../i18n/ui";
import { getPart } from "../parts/catalog";
import { PART_ACCENTS } from "../parts/accents";
import { isCustomPartId, newCustomPartId, specFromCatalog } from "../parts/custom";
import { CUSTOM_PARTS } from "../i18n/customParts";
import { PART_CARD, type PartCardMessages } from "../i18n/partCard";
import { useWarningsHidden } from "../challenges/hiding";
import { ConnectForMe } from "../connect/ConnectForMe";
import { wrongPartHref } from "../feedback/links";
import { FEEDBACK } from "../i18n/feedback";
import { paletteFor } from "./palette";
import { useTheme } from "./ThemeProvider";
import { useCustomPartActions } from "./customPartsContext";
import { cableShape, portName } from "./CableView";
import { findPort } from "../design/ports";
import { resolvePins, type Figure, type PinDef, type SettingDef } from "../parts/types";
import { pinTable } from "../tables/pinTable";
import { focusPartButton, heirOf } from "./PartBox";
import { fieldKeys, useDraft } from "./useDraft";
import type { Selection } from "./useDesign";

/** The placed part and pin definition a reference points at, if both exist. */
export function findPin(d: Design, ref: PinRef): { part: PlacedPart; pin: PinDef; pins: PinDef[] } | null {
  const part = d.parts.find((p) => p.id === ref.part);
  const def = part && getPart(part.type);
  if (!part || !def) return null;
  const pins = resolvePins(def, part.settings);
  const pin = pins.find((p) => p.id === ref.pin);
  return pin ? { part, pin, pins } : null;
}

/** "Arduino Uno R3, pin D9": a pin's accessible name. */
export function pinName(d: Design, ref: PinRef, lang: Lang = "en"): string {
  const found = findPin(d, ref);
  return found ? UI[lang].pin.name(found.part.name, pinLabelText(lang, found.pin.label)) : ref.pin;
}

/** Serial the pin can be set to by routing, beyond what its caps already say. */
function routableWords(pin: PinDef, m: UiMessages["pin"]): string | null {
  const extra = (pin.routable ?? []).filter((c) => !pin.caps?.includes(c));
  const tx = extra.includes("uart-tx");
  const rx = extra.includes("uart-rx");
  if (tx && rx) return m.serialAny.both;
  if (tx) return m.serialAny.tx;
  if (rx) return m.serialAny.rx;
  return null;
}

const num = (n: number) => String(Math.round(n * 100) / 100);

/** One plain line about a pin, e.g. "D9 · digital, PWM, 5 V logic" or "5V · power, 5 V". */
export function describePin(pin: PinDef, pins: PinDef[] = [], lang: Lang = "en"): string {
  const m = UI[lang].pin;
  const volts = (f: Figure | undefined) => (f ? `${f.estimate ? m.about : ""}${num(f.value)} V` : null);
  const range = (min: Figure | undefined, max: Figure | undefined): string | null => {
    if (min && max) return `${min.estimate || max.estimate ? m.about : ""}${num(min.value)}–${num(max.value)} V`;
    return volts(min ?? max);
  };
  const words: (string | null)[] = [];
  switch (pin.kind) {
    case "ground":
      words.push(m.ground);
      break;
    case "power-out":
    case "power-rail":
      words.push(m.power, volts(pin.volts));
      break;
    case "power-in":
      words.push(m.powerInput, range(pin.minInVolts, pin.maxInVolts));
      break;
    case "io":
      words.push(pin.caps?.includes("out") ? m.digital : m.digitalInputOnly);
      for (const c of pin.caps ?? []) words.push(m.caps[c]);
      words.push(routableWords(pin, m));
      break;
    case "input":
      words.push(m.signalInput);
      break;
    case "output":
      words.push(m.signalOutput);
      break;
    case "shifted":
      words.push(m.shifted);
      break;
    case "motor-out":
      words.push(m.motorOutput);
      break;
    case "motor-in":
      words.push(m.motorTerminal);
      break;
    case "contact":
      words.push(m.switchContact);
      break;
    case "reserved":
      words.push(m.reserved);
      break;
  }
  const logic = pin.logic;
  if (logic && "followsPin" in logic) {
    const rail = pins.find((p) => p.id === logic.followsPin);
    words.push(m.follows(rail ? pinLabelText(lang, rail.label) : logic.followsPin));
  } else if (logic) {
    words.push(m.logic(volts(logic)!));
    if (pin.tolerant5V && logic.value < 5) words.push(m.tolerant5V);
  }
  return `${pinLabelText(lang, pin.label)} · ${words.filter(Boolean).join(m.sep)}`;
}

const samePort = (a: PortRef, b: PortRef) => a.part === b.part && a.port === b.port;
const sameRef = (a: PinRef, b: PinRef) => a.part === b.part && a.pin === b.pin;

/** "L298N motor driver · IN1": the other end of a wire, as the pin table writes it. */
function endLabel(d: Design, ref: PinRef, lang: Lang): string {
  const found = findPin(d, ref);
  return `${found?.part.name ?? ref.part} · ${found ? pinLabelText(lang, found.pin.label) : ref.pin}`;
}

type Props = {
  design: Design;
  selection: Selection;
  readOnly: boolean;
  /** The ready parts (readyParts): a ready part's card says so in words, not only by its glow. */
  ready?: ReadonlySet<string>;
  onApply(d: Design): void;
  onSelect(s: Selection): void;
  /** Tells the maker why an edit was refused (the part cap). */
  onNotice?(text: string): void;
  /** Bump to move focus to the card's heading once it shows the new selection. */
  focusRequest?: number;
  /** "Connect it for me" brought parts in, which may be out of view. */
  onPartsAdded?(): void;
};

type Inner = Props & {
  /** The latest design, even from a cleanup after the card stopped rendering. */
  getDesign(): Design;
  /** Move focus to the heading after the next render. */
  focusCard(): void;
};

export function SelectionCard(props: Props) {
  const slot = useRef<HTMLDivElement>(null);
  const designRef = useRef(props.design);
  designRef.current = props.design; // set during render, so child cleanups see it
  const focusNext = useRef(false);
  const focusHeading = () => slot.current?.querySelector<HTMLElement>(".card-title")?.focus();
  useEffect(() => {
    if (!focusNext.current) return;
    focusNext.current = false;
    focusHeading();
  });
  useEffect(() => {
    if (props.focusRequest) focusHeading();
  }, [props.focusRequest]);

  const inner: Inner = {
    ...props,
    getDesign: () => designRef.current,
    focusCard: () => {
      focusNext.current = true;
    },
  };
  return (
    <div ref={slot} className="selection-slot">
      <CardFor {...inner} />
    </div>
  );
}

function CardFor(props: Inner) {
  const { design, selection } = props;
  const { lang } = useLang();
  const ui = useUi();
  if (!selection) return null;
  if (selection.kind === "part") {
    const part = design.parts.find((p) => p.id === selection.id);
    return part ? <PartCard key={part.id} {...props} part={part} /> : null;
  }
  if (selection.kind === "pin") {
    const found = findPin(design, selection.ref);
    if (!found) return null;
    const ref = selection.ref;
    const wires = design.wires.filter((w) => sameRef(w.a, ref) || sameRef(w.b, ref));
    return (
      <Card kind={ui.card.pin} title={found.part.name} onClose={() => props.onSelect(null)}>
        <p className="card-line">{describePin(found.pin, found.pins, lang)}</p>
        <WireList
          {...props}
          items={wires.map((w) => {
            const other = endLabel(design, sameRef(w.a, ref) ? w.b : w.a, lang);
            return { id: w.id, text: ui.card.toText(other), name: ui.card.toName(other) };
          })}
        />
      </Card>
    );
  }
  if (selection.kind === "port") {
    const ref = selection.ref;
    const end = findPort(design, ref);
    if (!end) return null;
    const { part, port } = end;
    const cable = design.cables.find((c) => samePort(c.a, ref) || samePort(c.b, ref));
    const other = cable && (samePort(cable.a, ref) ? cable.b : cable.a);
    return (
      <Card kind={ui.card.port} title={part.name} onClose={() => props.onSelect(null)}>
        <p className="card-line">
          {partText(lang, part.type).port(port.id)} · {portTypeLabel(lang, port.type)}
        </p>
        <p className="card-line card-sub">
          {other ? ui.card.pluggedInto(portName(design, other, lang)) : ui.card.empty}
        </p>
      </Card>
    );
  }
  if (selection.kind === "cable") {
    const cable = design.cables.find((c) => c.id === selection.id);
    const shape = cable && cableShape(design, cable, lang);
    if (!cable) return null;
    return (
      <Card kind={ui.card.cable} title={shape?.name ?? ui.card.cable} onClose={() => props.onSelect(null)}>
        <p className="card-line">
          {shape ? `${portName(design, cable.a, lang)} → ${portName(design, cable.b, lang)}` : ui.card.cableGone}
        </p>
        {!props.readOnly && (
          <div className="card-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                const heir = heirOf(design, [cable.a, cable.b]);
                props.onApply(deleteCable(design, cable.id));
                props.onSelect(null);
                if (heir) focusPartButton(heir);
              }}
            >
              <Trash2 aria-hidden size={16} />
              {ui.card.delete}
            </button>
          </div>
        )}
      </Card>
    );
  }
  if (selection.kind !== "wire") return null;
  const row = pinTable(design, lang).find((r) => r.kind === "wire" && r.wireId === selection.id);
  if (!row || row.type === "cable") return null;
  return (
    <Card kind={ui.card.wire} title={ui.card.wireTitle[row.type]} onClose={() => props.onSelect(null)}>
      <p className="card-line">
        {row.from} → {row.to}
      </p>
      {!props.readOnly && (
        <div className="card-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              const wire = design.wires.find((w) => w.id === selection.id);
              const heir = wire && heirOf(design, [wire.a, wire.b]);
              props.onApply(deleteWire(design, selection.id));
              props.onSelect(null);
              if (heir) focusPartButton(heir);
            }}
          >
            <Trash2 aria-hidden size={16} />
            {ui.card.delete}
          </button>
        </div>
      )}
    </Card>
  );
}

type WireItem = { id: string; text: string; name: string }; // name finishes "Select wire …"

/**
 * Wires attached to the selected pin or part, each with Select wire (opens the
 * wire card) and, when editable, Delete wire. Shared by the pin and part cards
 * so every wire has a keyboard path: part button → card → these buttons.
 */
function WireList(p: Inner & { items: WireItem[] }) {
  const ui = useUi();
  if (!p.items.length) return <p className="card-line card-sub">{ui.card.notConnected}</p>;
  return (
    <ul className="card-wires" aria-label={ui.card.wires}>
      {p.items.map((w) => (
        <li key={w.id}>
          <span>{w.text}</span>
          <div className="card-actions">
            <button
              type="button"
              className="icon-btn"
              aria-label={ui.card.selectWireName(w.name)}
              onClick={() => {
                p.onSelect({ kind: "wire", id: w.id });
                p.focusCard();
              }}
            >
              {ui.card.selectWire}
            </button>
            {!p.readOnly && (
              <button
                type="button"
                className="icon-btn"
                aria-label={ui.card.deleteWireName(w.name)}
                onClick={() => {
                  p.onApply(deleteWire(p.design, w.id));
                  p.focusCard(); // its button is gone; don't drop focus on the page
                }}
              >
                <Trash2 aria-hidden size={14} />
                {ui.card.deleteWire}
              </button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** A part's wires in its pin order: "D5 → L298N motor driver · IN2". */
function partWires(d: Design, part: PlacedPart, ui: UiMessages, lang: Lang): WireItem[] {
  const def = getPart(part.type);
  const pins = def ? resolvePins(def, part.settings) : [];
  const order = (pin: string) => pins.findIndex((x) => x.id === pin);
  const label = (pin: string) => {
    const found = pins.find((x) => x.id === pin);
    return found ? pinLabelText(lang, found.label) : pin;
  };
  return d.wires
    .filter((w) => w.a.part === part.id || w.b.part === part.id)
    .map((w) => {
      const [own, other] = w.a.part === part.id ? [w.a, w.b] : [w.b, w.a];
      const to = endLabel(d, other, lang);
      return { id: w.id, pin: own.pin, text: ui.card.fromToText(label(own.pin), to), name: ui.card.fromToName(label(own.pin), to) };
    })
    .sort((x, y) => order(x.pin) - order(y.pin))
    .map(({ id, text, name }) => ({ id, text, name }));
}

function Card(p: { kind: string; title: string; sub?: string; onClose(): void; children: ReactNode }) {
  const ui = useUi();
  const id = useId();
  return (
    <section className="selection-card" aria-labelledby={id}>
      <div className="card-head">
        <div className="card-titles">
          <p className="card-kind">{p.kind}</p>
          <h2 id={id} className="card-title" tabIndex={-1}>
            {p.title}
          </h2>
          {p.sub && <p className="card-sub">{p.sub}</p>}
        </div>
        <button type="button" className="icon-btn card-close" aria-label={ui.card.close} title={ui.card.close} onClick={p.onClose}>
          <X aria-hidden size={16} />
        </button>
      </div>
      {p.children}
    </section>
  );
}

function PartCard(props: Inner & { part: PlacedPart }) {
  const { design, part, readOnly, onApply, onSelect, getDesign } = props;
  const { lang } = useLang();
  const ui = useUi();
  const warningsHidden = useWarningsHidden();
  const def = getPart(part.type);
  const text = partText(lang, part.type);
  const typeName = def?.name ?? part.type;
  const nameId = useId();
  // From getDesign(): a commit on unmount must not use the design this card
  // last saw (the part may be gone; renamePart is then a no-op).
  const applyTo = (change: (d: Design) => Design) => {
    const d = getDesign();
    const next = change(d);
    if (next !== d) onApply(next); // unchanged, missing part or rejected: nothing to record
  };
  const name = useDraft((text) => applyTo((d) => renamePart(d, part.id, text)));
  const own = isCustomPartId(part.type);
  const ownText = CUSTOM_PARTS[lang].card;
  const ownActions = useCustomPartActions();
  const x = PART_CARD[lang];
  const palette = paletteFor(useTheme().theme);
  const noteId = useId();
  const note = useDraft((text) => applyTo((d) => setPartNote(d, part.id, text)));
  const [connecting, setConnecting] = useState<string | null>(null); // the pin the connect form starts on ("" = none chosen)
  const [said, setSaid] = useState("");
  const pins = def ? resolvePins(def, part.settings).filter((pin) => !pin.port) : [];
  // An exact copy, or none: specFromCatalog refuses a part an own part can't fully say.
  const copy = !own && def && ownActions ? specFromCatalog(def, part.settings, newCustomPartId(), x.card.copyName(def.name).slice(0, NAME_MAX)) : null;

  return (
    <Card
      kind={ui.card.part}
      title={part.name}
      sub={typeName !== part.name ? typeName : undefined}
      onClose={() => onSelect(null)}
    >
      {def?.description && <p className="card-line card-description">{text.description}</p>}
      {/* Said in words, so nobody takes the maker's figures for a datasheet's (R151). */}
      {own && <p className="card-line card-own" data-own-part-note="">{ownText.note}</p>}
      {props.ready?.has(part.id) && <p className="card-line card-ready">{ui.card.ready}</p>}
      {readOnly && !!def?.settings?.length && (
        <dl className="card-settings">
          {def.settings.map((s) => (
            <div key={s.id}>
              <dt>{text.setting(s.id).label}</dt>
              <dd>{settingText(s, part.settings[s.id] ?? s.default, ui, text)}</dd>
            </div>
          ))}
        </dl>
      )}
      {!readOnly && (
        <>
          <div className="card-field">
            <label htmlFor={nameId}>{ui.card.name}</label>
            <input
              id={nameId}
              type="text"
              value={name.draft ?? part.name}
              maxLength={NAME_MAX}
              onChange={(e) => name.set(e.target.value)}
              onBlur={name.commit}
              onKeyDown={fieldKeys(name.commit, name.revert)}
            />
          </div>
          {def?.settings?.map((s) => (
            <SettingControl
              key={s.id}
              setting={s}
              text={text}
              value={part.settings[s.id] ?? s.default}
              onChange={(v) => applyTo((d) => setSetting(d, part.id, s.id, v))}
            />
          ))}
        </>
      )}
      {readOnly && part.note && (
        <p className="card-line card-note" data-part-note="">
          {part.note}
        </p>
      )}
      {!readOnly && takesJoint(part.type) && (
        <div className="card-field">
          <label htmlFor={`${noteId}-joint`}>{x.card.joint}</label>
          <select
            id={`${noteId}-joint`}
            data-part-joint=""
            value={part.joint ?? ""}
            aria-describedby={`${noteId}-joint-help`}
            onChange={(e) => {
              const n = Number(e.target.value);
              applyTo((d) => setPartJoint(d, part.id, isJointId(n) ? n : null));
            }}
          >
            <option value="">{x.card.jointNone}</option>
            {JOINT_IDS.map((n) => (
              <option key={n} value={n}>
                {x.card.jointOption(n, SIM3D[lang].joints[n - 1])}
              </option>
            ))}
          </select>
          <p id={`${noteId}-joint-help`} className="card-help">
            {x.card.jointHelp}
          </p>
        </div>
      )}
      {!readOnly && (
        <>
          <div className="card-field">
            <label htmlFor={noteId}>{x.card.note}</label>
            <textarea
              id={noteId}
              data-part-note=""
              rows={2}
              maxLength={NOTE_MAX}
              placeholder={x.card.notePlaceholder}
              value={note.draft ?? part.note ?? ""}
              onChange={(e) => note.set(e.target.value)}
              onBlur={note.commit}
              onKeyDown={(e) => {
                if (e.key === "Escape" && note.draft !== null) {
                  e.stopPropagation();
                  note.revert();
                }
              }}
            />
          </div>
          <fieldset className="card-swatches" data-part-colour="">
            <legend>{x.card.colour}</legend>
            <div className="tone-row">
              {([null, ...PART_ACCENTS] as const).map((a) => (
                <label key={a ?? "auto"} className="tone" title={a ? x.accents[a] : x.card.colourAuto}>
                  <input
                    type="radio"
                    name={`${noteId}-colour`}
                    checked={(part.color ?? null) === a}
                    onChange={() => applyTo((d) => setPartColor(d, part.id, a))}
                  />
                  <span className={`tone-dot${a ? "" : " tone-auto"}`} style={a ? { background: palette.partAccent[a].color } : undefined} aria-hidden="true" />
                  <span className="sr-only">{a ? x.accents[a] : x.card.colourAuto}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </>
      )}
      <WireList {...props} items={partWires(design, part, ui, lang)} />
      {pins.length > 0 && (
        <details className="card-pins" data-part-pins="">
          <summary>{x.card.pins(pins.length)}</summary>
          <ul>
            {pins.map((pin) => {
              const ref = { part: part.id, pin: pin.id };
              const ends = design.wires.filter((w) => sameRef(w.a, ref) || sameRef(w.b, ref)).map((w) => (sameRef(w.a, ref) ? w.b : w.a));
              const state =
                ends.length === 0 ? x.card.pinFree : ends.length === 1 ? x.card.pinTo(endLabel(design, ends[0]!, lang)) : x.card.pinWires(ends.length);
              const label = pinLabelText(lang, pin.label);
              return (
                <li key={pin.id} className={ends.length ? "is-wired" : undefined}>
                  <button
                    type="button"
                    className="card-pin"
                    aria-label={x.card.selectPin(label)}
                    onClick={() => {
                      onSelect({ kind: "pin", ref });
                      props.focusCard();
                    }}
                  >
                    <span className="card-pin-what">{describePin(pin, pins, lang)}</span>
                    <span className="card-pin-state">{state}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </details>
      )}
      {!readOnly && connecting !== null && (
        <ConnectForm
          design={design}
          part={part}
          pins={pins}
          start={connecting}
          text={x.card}
          onCancel={() => setConnecting(null)}
          onAdd={(from, to) => {
            const r = addWire(getDesign(), from, to);
            if (!r.wireId) return r.atLimit ? WIRES_LIMIT_MESSAGE : x.card.connectSame;
            onApply(r.design);
            setSaid(x.card.connectDone(pinName(r.design, from, lang), pinName(r.design, to, lang)));
            setConnecting(null);
            return null;
          }}
        />
      )}
      <p className="sr-only" role="status">
        {said}
      </p>
      {/* Not while a challenge hides the warnings: its preview would name the fault. */}
      {!readOnly && !warningsHidden && <ConnectForMe design={design} part={part} getDesign={getDesign} onApply={onApply} onSaid={setSaid} onPartsAdded={props.onPartsAdded} />}
      {!readOnly && (
        <div className="card-actions">
          {connecting === null && pins.some((pin) => pin.kind !== "reserved") && (
            <button type="button" className="icon-btn" data-connect-pin="" onClick={() => setConnecting("")}>
              <CableIcon aria-hidden size={16} />
              {x.card.connect}
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              const r = duplicatePart(design, part.id);
              if (!r.partId) {
                props.onNotice?.(PARTS_LIMIT_MESSAGE);
                return;
              }
              onApply(r.design);
              onSelect({ kind: "part", id: r.partId });
            }}
          >
            <Copy aria-hidden size={16} />
            {ui.card.duplicate}
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              onApply(deletePart(design, part.id));
              onSelect(null);
            }}
          >
            <Trash2 aria-hidden size={16} />
            {ui.card.delete}
          </button>
          {own && ownActions && (
            <button type="button" className="icon-btn" data-edit-own-part="" onClick={() => ownActions.edit(part.type)}>
              <Pencil aria-hidden size={16} />
              {ownText.edit}
            </button>
          )}
          {copy && ownActions && (
            <button type="button" className="icon-btn" data-copy-as-own="" title={x.card.copyAsOwnHelp} onClick={() => ownActions.makeFrom(copy, def!.name)}>
              <CopyPlus aria-hidden size={16} />
              {x.card.copyAsOwn}
            </button>
          )}
        </div>
      )}
      {/* Last in the card, under the settings and wires: the part's pins and datasheets, on the parts reference
          page. The maker's own parts have no entry there. */}
      {def && !own && (
        <p className="card-line">
          <a className="card-reference" href={`parts.html#${encodeURIComponent(def.id)}`} target="_blank" rel="noopener">
            {ui.card.reference}
          </a>
          {" · "}
          <a className="card-reference" data-report-part="" href={wrongPartHref(def.name)} target="_blank" rel="noopener noreferrer">
            {FEEDBACK[lang].wrongPart}
          </a>
        </p>
      )}
    </Card>
  );
}

function settingText(s: SettingDef, v: boolean | number | string, ui: UiMessages, text: PartText): string {
  if (s.type === "boolean") return v === true ? ui.card.yes : ui.card.no;
  if (s.type === "number") return `${v} ${s.unit}`;
  return s.options.some((o) => o.value === v) ? text.option(s.id, String(v)) : String(v);
}

function SettingControl(p: {
  setting: SettingDef;
  text: PartText;
  value: boolean | number | string;
  onChange(v: boolean | number | string): void;
}) {
  const { setting: s } = p;
  const ui = useUi();
  const { label, help: helpText } = p.text.setting(s.id);
  const id = useId();
  const helpId = `${id}-help`;
  // Number fields only. setSetting rejects out-of-range values, so a rejected
  // draft just shows the stored value again.
  const numDraft = useDraft((draft) => {
    const text = draft.trim();
    const n = Number(text);
    if (text !== "" && Number.isFinite(n)) p.onChange(n);
  });
  const help = (
    <p id={helpId} className="card-help">
      {helpText}
    </p>
  );

  if (s.type === "boolean") {
    return (
      <div className="card-field card-check">
        <input
          id={id}
          type="checkbox"
          checked={p.value === true}
          aria-describedby={helpId}
          onChange={(e) => p.onChange(e.target.checked)}
        />
        <label htmlFor={id}>{label}</label>
        {help}
      </div>
    );
  }

  if (s.type === "choice") {
    return (
      <div className="card-field">
        <label htmlFor={id}>{label}</label>
        <select id={id} value={String(p.value)} aria-describedby={helpId} onChange={(e) => p.onChange(e.target.value)}>
          {s.options.map((o) => (
            <option key={o.value} value={o.value}>
              {p.text.option(s.id, o.value)}
            </option>
          ))}
        </select>
        {help}
      </div>
    );
  }

  // Number: commit on blur or Enter (or when the card goes away).
  return (
    <div className="card-field">
      <label htmlFor={id}>{endsWithUnit(label, s.unit) ? label : ui.card.numberLabel(label, s.unit)}</label>
      <input
        id={id}
        type="number"
        min={s.min}
        max={s.max}
        step={s.step}
        value={numDraft.draft ?? String(p.value)}
        aria-describedby={helpId}
        onChange={(e) => numDraft.set(e.target.value)}
        onBlur={numDraft.commit}
        onKeyDown={fieldKeys(numDraft.commit, numDraft.revert)}
      />
      {help}
    </div>
  );
}

/** A label that already ends with its unit in brackets, "Capacity (mAh)", is shown as it is. */
function endsWithUnit(label: string, unit: string): boolean {
  return label.endsWith(`(${unit})`) || label.endsWith(`（${unit}）`);
}

/**
 * Wires one of this part's pins to a pin of another part by choosing both
 * from lists: a way to wire without drawing, for a keyboard, a small screen
 * or a crowded diagram. It adds the wire through `addWire`, exactly as a
 * drawn wire is added, and the checks judge it the same way.
 */
function ConnectForm(p: {
  design: Design;
  part: PlacedPart;
  pins: PinDef[];
  start: string;
  text: PartCardMessages["card"];
  onCancel(): void;
  /** Adds the wire; returns why not, or null when it was added. */
  onAdd(from: PinRef, to: PinRef): string | null;
}) {
  const { lang } = useLang();
  const id = useId();
  const t = p.text;
  const wireable = (pins: PinDef[]) => pins.filter((pin) => !pin.port && pin.kind !== "reserved");
  const mine = wireable(p.pins);
  const others = p.design.parts
    .filter((o) => o.id !== p.part.id)
    .map((o) => {
      const def = getPart(o.type);
      return { part: o, pins: def ? wireable(resolvePins(def, o.settings)) : [] };
    })
    .filter((o) => o.pins.length);
  const [from, setFrom] = useState(p.start);
  const [toPart, setToPart] = useState("");
  const [toPin, setToPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const first = useRef<HTMLSelectElement>(null);
  useEffect(() => first.current?.focus(), []);
  const target = others.find((o) => o.part.id === toPart);
  const ready = !!from && !!target && target.pins.some((x) => x.id === toPin);

  if (!others.length)
    return (
      <div className="card-connect" data-connect-form="">
        <p className="card-line card-sub">{t.connectNoParts}</p>
        <div className="card-actions">
          <button type="button" className="icon-btn" onClick={p.onCancel}>
            {t.connectCancel}
          </button>
        </div>
      </div>
    );
  return (
    <form
      className="card-connect"
      data-connect-form=""
      aria-label={t.connectTitle}
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        setError(p.onAdd({ part: p.part.id, pin: from }, { part: toPart, pin: toPin }));
      }}
    >
      <div className="card-field">
        <label htmlFor={`${id}-from`}>{t.connectFrom}</label>
        <select ref={first} id={`${id}-from`} value={from} onChange={(e) => setFrom(e.target.value)}>
          <option value="">{t.connectPick}</option>
          {mine.map((pin) => (
            <option key={pin.id} value={pin.id}>
              {describePin(pin, p.pins, lang)}
            </option>
          ))}
        </select>
      </div>
      <div className="card-field">
        <label htmlFor={`${id}-part`}>{t.connectToPart}</label>
        <select
          id={`${id}-part`}
          value={toPart}
          onChange={(e) => {
            setToPart(e.target.value);
            setToPin("");
          }}
        >
          <option value="">{t.connectPick}</option>
          {others.map((o) => (
            <option key={o.part.id} value={o.part.id}>
              {o.part.name}
            </option>
          ))}
        </select>
      </div>
      <div className="card-field">
        <label htmlFor={`${id}-pin`}>{t.connectToPin}</label>
        <select id={`${id}-pin`} value={toPin} disabled={!target} onChange={(e) => setToPin(e.target.value)}>
          <option value="">{t.connectPick}</option>
          {target?.pins.map((pin) => (
            <option key={pin.id} value={pin.id}>
              {describePin(pin, target.pins, lang)}
            </option>
          ))}
        </select>
      </div>
      {error && (
        <p className="card-line card-error" role="alert">
          {error}
        </p>
      )}
      <div className="card-actions">
        <button type="submit" className="icon-btn primary" data-connect-add="" disabled={!ready}>
          {t.connectAdd}
        </button>
        <button type="button" className="icon-btn" onClick={p.onCancel}>
          {t.connectCancel}
        </button>
      </div>
    </form>
  );
}
