// The floating card at the top right of the diagram: what's selected, and
// (unless read-only) the controls to change it. Every change goes through
// onApply, so each is one undo step.

import { Copy, Trash2, X } from "lucide-react";
import { useId, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { deletePart, deleteWire, duplicatePart, renamePart, setSetting } from "../design/commands";
import { NAME_MAX, type Design, type PinRef, type PlacedPart } from "../design/types";
import { getPart } from "../parts/catalog";
import { resolvePins, type Capability, type Figure, type PinDef, type SettingDef } from "../parts/types";
import { pinTable, type WireType } from "../tables/pinTable";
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

type Props = {
  design: Design;
  selection: Selection;
  readOnly: boolean;
  onApply(d: Design): void;
  onSelect(s: Selection): void;
};

export function SelectionCard(props: Props) {
  const { design, selection } = props;
  if (!selection) return null;
  if (selection.kind === "part") {
    const part = design.parts.find((p) => p.id === selection.id);
    return part ? <PartCard key={part.id} {...props} part={part} /> : null;
  }
  if (selection.kind === "pin") {
    const found = findPin(design, selection.ref);
    if (!found) return null;
    return (
      <Card kind="Pin" title={found.part.name} onClose={() => props.onSelect(null)}>
        <p className="card-line">{describePin(found.pin, found.pins)}</p>
      </Card>
    );
  }
  const row = pinTable(design).find((r) => r.wireId === selection.id);
  if (!row) return null;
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
              props.onApply(deleteWire(design, selection.id));
              props.onSelect(null);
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

function Card(p: { kind: string; title: string; sub?: string; onClose(): void; children: ReactNode }) {
  const id = useId();
  return (
    <section className="selection-card" aria-labelledby={id}>
      <div className="card-head">
        <div className="card-titles">
          <p className="card-kind">{p.kind}</p>
          <h2 id={id} className="card-title">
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

/** Enter commits, Escape reverts; both keep focus in the field. */
function fieldKeys(commit: () => void, revert: () => void) {
  return (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      revert();
    }
  };
}

function PartCard({ design, part, readOnly, onApply, onSelect }: Props & { part: PlacedPart }) {
  const def = getPart(part.type);
  const typeName = def?.name ?? part.type;
  const nameId = useId();
  // null while the field shows the part's real name; text while being edited.
  const [draft, setDraft] = useState<string | null>(null);
  const commitName = () => {
    if (draft !== null) onApply(renamePart(design, part.id, draft));
    setDraft(null);
  };

  return (
    <Card
      kind="Part"
      title={part.name}
      sub={typeName !== part.name ? typeName : undefined}
      onClose={() => onSelect(null)}
    >
      {readOnly ? (
        def?.settings?.length ? (
          <dl className="card-settings">
            {def.settings.map((s) => (
              <div key={s.id}>
                <dt>{s.label}</dt>
                <dd>{settingText(s, part.settings[s.id] ?? s.default)}</dd>
              </div>
            ))}
          </dl>
        ) : null
      ) : (
        <>
          <div className="card-field">
            <label htmlFor={nameId}>Name</label>
            <input
              id={nameId}
              type="text"
              value={draft ?? part.name}
              maxLength={NAME_MAX}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commitName}
              onKeyDown={fieldKeys(commitName, () => setDraft(null))}
            />
          </div>
          {def?.settings?.map((s) => (
            <SettingControl
              key={s.id}
              setting={s}
              value={part.settings[s.id] ?? s.default}
              onChange={(v) => onApply(setSetting(design, part.id, s.id, v))}
            />
          ))}
          <div className="card-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                const r = duplicatePart(design, part.id);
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
        </>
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
  const [draft, setDraft] = useState<string | null>(null);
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

  // Number: commit on blur or Enter. Input setSetting rejects (empty, out of
  // range) leaves the stored value, so clearing the draft shows it again.
  const commit = () => {
    if (draft !== null) {
      const text = draft.trim();
      const n = Number(text);
      if (text !== "" && Number.isFinite(n)) p.onChange(n);
    }
    setDraft(null);
  };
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
        value={draft ?? String(p.value)}
        aria-describedby={helpId}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={fieldKeys(commit, () => setDraft(null))}
      />
      {help}
    </div>
  );
}
