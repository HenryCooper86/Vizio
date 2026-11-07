// The floating card at the top right of the diagram: what's selected, and
// (unless read-only) the controls to change it. Every change goes through
// onApply, so each is one undo step.

import { Copy, Trash2, X } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import type { ReactNode } from "react";
import { deleteCable, deletePart, deleteWire, duplicatePart, PARTS_LIMIT_MESSAGE, renamePart, setSetting } from "../design/commands";
import { NAME_MAX, type Design, type PinRef, type PortRef, type PlacedPart } from "../design/types";
import { getPart } from "../parts/catalog";
import { PORT_TYPE_LABEL } from "../parts/ports";
import { cableShape, portName } from "./CableView";
import { findPort } from "../design/ports";
import { resolvePins, type Capability, type Figure, type PinDef, type SettingDef } from "../parts/types";
import { pinTable, type WireType } from "../tables/pinTable";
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
export function pinName(d: Design, ref: PinRef): string {
  const found = findPin(d, ref);
  return found ? `${found.part.name}, pin ${found.pin.label}` : ref.pin;
}

const CAP_WORDS: Record<Capability, string | null> = {
  out: null, // implied by "digital"
  pwm: "PWM",
  analog: "analog input",
  "i2c-sda": "I2C SDA",
  "i2c-scl": "I2C SCL",
  "uart-tx": "serial TX",
  "uart-rx": "serial RX",
};

/** Serial the pin can be set to by routing, beyond what its caps already say. */
function routableWords(pin: PinDef): string | null {
  const extra = (pin.routable ?? []).filter((c) => !pin.caps?.includes(c));
  const tx = extra.includes("uart-tx");
  const rx = extra.includes("uart-rx");
  if (tx && rx) return "serial TX/RX (any pin)";
  if (tx) return "serial TX (any pin)";
  if (rx) return "serial RX (any pin)";
  return null;
}

const num = (n: number) => String(Math.round(n * 100) / 100);
const volts = (f: Figure | undefined) => (f ? `${f.estimate ? "about " : ""}${num(f.value)} V` : null);

function range(min: Figure | undefined, max: Figure | undefined): string | null {
  if (min && max) return `${min.estimate || max.estimate ? "about " : ""}${num(min.value)}–${num(max.value)} V`;
  return volts(min ?? max);
}

/** One plain line about a pin, e.g. "D9 · digital, PWM, 5 V logic" or "5V · power, 5 V". */
export function describePin(pin: PinDef, pins: PinDef[] = []): string {
  const words: (string | null)[] = [];
  switch (pin.kind) {
    case "ground":
      words.push("ground");
      break;
    case "power-out":
    case "power-rail":
      words.push("power", volts(pin.volts));
      break;
    case "power-in":
      words.push("power input", range(pin.minInVolts, pin.maxInVolts));
      break;
    case "io":
      words.push(pin.caps?.includes("out") ? "digital" : "digital input only");
      for (const c of pin.caps ?? []) words.push(CAP_WORDS[c]);
      words.push(routableWords(pin));
      break;
    case "input":
      words.push("signal input");
      break;
    case "output":
      words.push("signal output");
      break;
    case "shifted":
      words.push("level-shifted signal");
      break;
    case "motor-out":
      words.push("motor output");
      break;
    case "motor-in":
      words.push("motor terminal");
      break;
    case "reserved":
      words.push("reserved, not for wiring");
      break;
  }
  const logic = pin.logic;
  if (logic && "followsPin" in logic) {
    const rail = pins.find((p) => p.id === logic.followsPin);
    words.push(`logic level follows ${rail?.label ?? logic.followsPin}`);
  } else if (logic) {
    words.push(`${volts(logic)} logic`);
    if (pin.tolerant5V && logic.value < 5) words.push("5 V tolerant");
  }
  return `${pin.label} · ${words.filter(Boolean).join(", ")}`;
}

const WIRE_TITLE: Record<WireType, string> = {
  power: "Power wire",
  ground: "Ground wire",
  signal: "Signal wire",
};

const samePort = (a: PortRef, b: PortRef) => a.part === b.part && a.port === b.port;
const sameRef = (a: PinRef, b: PinRef) => a.part === b.part && a.pin === b.pin;

/** "L298N motor driver · IN1": the other end of a wire, as the pin table writes it. */
function endLabel(d: Design, ref: PinRef): string {
  const found = findPin(d, ref);
  return `${found?.part.name ?? ref.part} · ${found?.pin.label ?? ref.pin}`;
}

type Props = {
  design: Design;
  selection: Selection;
  readOnly: boolean;
  onApply(d: Design): void;
  onSelect(s: Selection): void;
  /** Tells the maker why an edit was refused (the part cap). */
  onNotice?(text: string): void;
  /** Bump to move focus to the card's heading once it shows the new selection. */
  focusRequest?: number;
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
      <Card kind="Pin" title={found.part.name} onClose={() => props.onSelect(null)}>
        <p className="card-line">{describePin(found.pin, found.pins)}</p>
        <WireList
          {...props}
          items={wires.map((w) => {
            const other = endLabel(design, sameRef(w.a, ref) ? w.b : w.a);
            return { id: w.id, text: `To ${other}`, name: `to ${other}` };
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
      <Card kind="Port" title={part.name} onClose={() => props.onSelect(null)}>
        <p className="card-line">
          {port.label} · {PORT_TYPE_LABEL[port.type]}
        </p>
        <p className="card-line card-sub">{other ? `Plugged into ${portName(design, other)}` : "Empty"}</p>
      </Card>
    );
  }
  if (selection.kind === "cable") {
    const cable = design.cables.find((c) => c.id === selection.id);
    const shape = cable && cableShape(design, cable);
    if (!cable) return null;
    return (
      <Card kind="Cable" title={shape?.name ?? "Cable"} onClose={() => props.onSelect(null)}>
        <p className="card-line">
          {shape ? `${portName(design, cable.a)} → ${portName(design, cable.b)}` : "This cable's other end is gone."}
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
              Delete
            </button>
          </div>
        )}
      </Card>
    );
  }
  if (selection.kind !== "wire") return null;
  const row = pinTable(design).find((r) => r.kind === "wire" && r.wireId === selection.id);
  if (!row || row.type === "cable") return null;
  return (
    <Card kind="Wire" title={WIRE_TITLE[row.type]} onClose={() => props.onSelect(null)}>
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
            Delete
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
  if (!p.items.length) return <p className="card-line card-sub">Not connected.</p>;
  return (
    <ul className="card-wires" aria-label="Wires">
      {p.items.map((w) => (
        <li key={w.id}>
          <span>{w.text}</span>
          <div className="card-actions">
            <button
              type="button"
              className="icon-btn"
              aria-label={`Select wire ${w.name}`}
              onClick={() => {
                p.onSelect({ kind: "wire", id: w.id });
                p.focusCard();
              }}
            >
              Select wire
            </button>
            {!p.readOnly && (
              <button
                type="button"
                className="icon-btn"
                aria-label={`Delete wire ${w.name}`}
                onClick={() => {
                  p.onApply(deleteWire(p.design, w.id));
                  p.focusCard(); // its button is gone; don't drop focus on the page
                }}
              >
                <Trash2 aria-hidden size={14} />
                Delete wire
              </button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** A part's wires in its pin order: "D5 → L298N motor driver · IN2". */
function partWires(d: Design, part: PlacedPart): WireItem[] {
  const def = getPart(part.type);
  const pins = def ? resolvePins(def, part.settings) : [];
  const order = (pin: string) => pins.findIndex((x) => x.id === pin);
  const label = (pin: string) => pins.find((x) => x.id === pin)?.label ?? pin;
  return d.wires
    .filter((w) => w.a.part === part.id || w.b.part === part.id)
    .map((w) => {
      const [own, other] = w.a.part === part.id ? [w.a, w.b] : [w.b, w.a];
      const to = endLabel(d, other);
      return { id: w.id, pin: own.pin, text: `${label(own.pin)} → ${to}`, name: `from ${label(own.pin)} to ${to}` };
    })
    .sort((x, y) => order(x.pin) - order(y.pin))
    .map(({ id, text, name }) => ({ id, text, name }));
}

function Card(p: { kind: string; title: string; sub?: string; onClose(): void; children: ReactNode }) {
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
        <button type="button" className="icon-btn card-close" aria-label="Close" title="Close" onClick={p.onClose}>
          <X aria-hidden size={16} />
        </button>
      </div>
      {p.children}
    </section>
  );
}

function PartCard(props: Inner & { part: PlacedPart }) {
  const { design, part, readOnly, onApply, onSelect, getDesign } = props;
  const def = getPart(part.type);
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

  return (
    <Card
      kind="Part"
      title={part.name}
      sub={typeName !== part.name ? typeName : undefined}
      onClose={() => onSelect(null)}
    >
      {def?.description && <p className="card-line card-description">{def.description}</p>}
      {readOnly && !!def?.settings?.length && (
        <dl className="card-settings">
          {def.settings.map((s) => (
            <div key={s.id}>
              <dt>{s.label}</dt>
              <dd>{settingText(s, part.settings[s.id] ?? s.default)}</dd>
            </div>
          ))}
        </dl>
      )}
      {!readOnly && (
        <>
          <div className="card-field">
            <label htmlFor={nameId}>Name</label>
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
              value={part.settings[s.id] ?? s.default}
              onChange={(v) => applyTo((d) => setSetting(d, part.id, s.id, v))}
            />
          ))}
        </>
      )}
      <WireList {...props} items={partWires(design, part)} />
      {!readOnly && (
        <div className="card-actions">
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
            Duplicate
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
            Delete
          </button>
        </div>
      )}
    </Card>
  );
}

function settingText(s: SettingDef, v: boolean | number | string): string {
  if (s.type === "boolean") return v === true ? "Yes" : "No";
  if (s.type === "number") return `${v} ${s.unit}`;
  return s.options.find((o) => o.value === v)?.label ?? String(v);
}

function SettingControl(p: {
  setting: SettingDef;
  value: boolean | number | string;
  onChange(v: boolean | number | string): void;
}) {
  const { setting: s } = p;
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
      {s.help}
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
        <label htmlFor={id}>{s.label}</label>
        {help}
      </div>
    );
  }

  if (s.type === "choice") {
    return (
      <div className="card-field">
        <label htmlFor={id}>{s.label}</label>
        <select id={id} value={String(p.value)} aria-describedby={helpId} onChange={(e) => p.onChange(e.target.value)}>
          {s.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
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
      <label htmlFor={id}>
        {s.label} ({s.unit})
      </label>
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
