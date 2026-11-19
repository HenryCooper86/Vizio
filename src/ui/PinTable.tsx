// The build checklist: every wire, pin to pin, then the board pins still free.

import { useState, type KeyboardEvent } from "react";
import { ListChecks } from "lucide-react";
import { BuildChecklist } from "./BuildChecklist";
import { setInstalled } from "../design/commands";
import type { Design } from "../design/types";
import { useLang, useUi } from "../i18n/LangProvider";
import { freePins, pinTable, type PinRow, type WireType } from "../tables/pinTable";
import type { Selection } from "./useDesign";
import { PHONE, useMedia } from "./useMedia";
import { paletteFor } from "./palette";
import { useTheme } from "./ThemeProvider";

/** A tiny line sample in the wire's color and dash, so type doesn't rely on color alone. */
export function Swatch({ type }: { type: WireType }) {
  const s = paletteFor(useTheme().theme).wire[type];
  return (
    <svg className="swatch" width="28" height="8" viewBox="0 0 28 8" aria-hidden focusable="false">
      <line x1="1" y1="4" x2="27" y2="4" stroke={s.color} strokeWidth="3" strokeDasharray={s.dash} />
    </svg>
  );
}

type Props = {
  design: Design;
  selection: Selection;
  onSelect(s: Selection): void;
  onApply?(d: Design): void;
  onBuildFocus?(id: string | null): void;
  onBuildOpen?(): void;
};

export function PinTable({ design, selection, onSelect, onApply, onBuildFocus, onBuildOpen }: Props) {
  const [building, setBuilding] = useState(false);
  const ui = useUi();
  const phone = useMedia(PHONE);
  const { lang } = useLang();
  const rows = pinTable(design, lang);
  const done = rows.filter((r) => r.installed).length;
  const buttonLabel = done === rows.length ? ui.pinTable.review : done > 0 ? ui.pinTable.resume : ui.pinTable.build;
  const free = building ? [] : freePins(design, lang);
  const pick = (r: PinRow): Selection => ({ kind: r.kind, id: r.wireId });
  const key = (r: PinRow) => (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(pick(r));
    }
  };
  return (
    <div className="pin-table">
      {rows.length > 0 && (
        <div className="build-bar">
          <button type="button" className="icon-btn" aria-expanded={building}
            onClick={() => {
              if (!building) {
                onSelect(null);
                onBuildOpen?.();
              }
              setBuilding(!building);
            }}>
            <ListChecks aria-hidden size={16} />
            {building ? ui.pinTable.closeBuild : buttonLabel}
          </button>
          {(building || done > 0) && <span role="status">{ui.pinTable.progress(done, rows.length)}</span>}
        </div>
      )}
      {rows.length === 0 ? (
        <p className="panel-empty">{ui.pinTable.none}</p>
      ) : building ? (
        <BuildChecklist rows={rows} onFocus={onBuildFocus}
          onMark={onApply && ((id, installed) => onApply(setInstalled(design, id, installed)))} />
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
                  {ui.pinTable.typeWord[r.type]}
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">{ui.pinTable.from}</th>
              <th scope="col">{ui.pinTable.to}</th>
              <th scope="col">{ui.pinTable.type}</th>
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
                    {ui.pinTable.typeWord[r.type]}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {free.map((f) => (
        <p key={f.id} className="free-pins">
          <strong>{ui.pinTable.freePins}</strong> · {ui.pinTable.freeOn(f.part, f.pins)}
        </p>
      ))}
    </div>
  );
}
