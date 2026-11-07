// The build checklist: every wire, pin to pin, then the board pins still free.

import type { KeyboardEvent } from "react";
import type { Design } from "../design/types";
import { freePins, pinTable, type PinRow, type WireType } from "../tables/pinTable";
import type { Selection } from "./useDesign";
import { PHONE, useMedia } from "./useMedia";
import { WIRE_STYLE } from "./WireView";

const TYPE_WORD: Record<WireType, string> = { power: "Power", ground: "Ground", signal: "Signal" };

/** A tiny line sample in the wire's color and dash, so type doesn't rely on color alone. */
export function Swatch({ type }: { type: WireType }) {
  const s = WIRE_STYLE[type];
  return (
    <svg className="swatch" width="28" height="8" viewBox="0 0 28 8" aria-hidden focusable="false">
      <line x1="1" y1="4" x2="27" y2="4" stroke={s.stroke} strokeWidth="3" strokeDasharray={s.dash} />
    </svg>
  );
}

export function PinTable({ design, selection, onSelect }: { design: Design; selection: Selection; onSelect(s: Selection): void }) {
  const phone = useMedia(PHONE);
  const rows = pinTable(design);
  const free = freePins(design);
  const pick = (r: PinRow): Selection => ({ kind: r.kind, id: r.wireId });
  const key = (r: PinRow) => (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(pick(r));
    }
  };
  return (
    <div className="pin-table">
      {rows.length === 0 ? (
        <p className="panel-empty">No wires yet.</p>
      ) : phone ? (
        // On a phone each wire is one entry: both ends, then its type.
        <ul className="pin-list">
          {rows.map((r) => (
            <li
              key={r.wireId}
              tabIndex={0}
              data-selected={selection?.kind === r.kind && selection.id === r.wireId ? "true" : undefined}
              onClick={() => onSelect(pick(r))}
              onKeyDown={key(r)}
            >
              <span className="pin-ends">{`${r.from} → ${r.to}`}</span>
              {r.kind === "cable" ? (
                <span className="pin-tag cable-name">{r.name}</span>
              ) : (
                <span className="pin-tag">
                  <Swatch type={r.type} />
                  {TYPE_WORD[r.type]}
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">From</th>
              <th scope="col">To</th>
              <th scope="col">Type</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.wireId}
                tabIndex={0}
                data-selected={selection?.kind === r.kind && selection.id === r.wireId ? "true" : undefined}
                onClick={() => onSelect(pick(r))}
                onKeyDown={key(r)}
              >
                <td>{r.from}</td>
                <td>{r.to}</td>
                {r.kind === "cable" ? (
                  // A cable is named, as on the diagram; long names wrap.
                  <td className="type-cell cable-name">{r.name}</td>
                ) : (
                  <td className="type-cell">
                    <Swatch type={r.type} />
                    {TYPE_WORD[r.type]}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {free.map((f) => (
        <p key={f.part} className="free-pins">
          <strong>Free pins</strong> · {f.part}: {f.pins.length ? f.pins.join(", ") : "none"}
        </p>
      ))}
    </div>
  );
}
