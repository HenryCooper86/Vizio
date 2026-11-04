// The shopping list. Prices are approximate and the maker can override each.

import { useId, useRef, useState } from "react";
import { setPrice } from "../design/commands";
import type { Design } from "../design/types";
import { partsList, type PartRow } from "../tables/partsList";
import { fieldKeys, useDraft } from "./useDraft";

const fmt = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const plain = (n: number) => n.toFixed(2);

type Props = { design: Design; readOnly: boolean; onApply(d: Design): void };

export function PartsList({ design, readOnly, onApply }: Props) {
  const { rows, totalUsd } = partsList(design);
  const latest = useRef(design);
  latest.current = design;
  if (rows.length === 0) return <p className="panel-empty">No parts yet.</p>;
  return (
    <table className="parts-table">
      <thead>
        <tr>
          <th scope="col">Part</th>
          <th scope="col" className="num">Qty</th>
          <th scope="col" className="num">Unit (approx.)</th>
          <th scope="col" className="num">Line (approx.)</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <PriceRow key={r.type} row={r} readOnly={readOnly} getDesign={() => latest.current} onApply={onApply} />
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row" colSpan={3}>
            Total (approx.)
          </th>
          <td className="num total">{fmt.format(totalUsd)}</td>
        </tr>
      </tfoot>
    </table>
  );
}

function PriceRow(p: { row: PartRow; readOnly: boolean; getDesign(): Design; onApply(d: Design): void }) {
  const { row } = p;
  const errId = useId();
  const [error, setError] = useState<string | null>(null);
  const run = (text: string) => {
    const d = p.getDesign();
    const r = setPrice(d, row.type, text);
    setError(r.error);
    if (r.design !== d) p.onApply(r.design);
  };
  const draft = useDraft(run);
  const name = `Unit price for ${row.name}`;
  return (
    <tr>
      <th scope="row">{row.name}</th>
      <td className="num">{row.qty}</td>
      <td className="num price-cell">
        {p.readOnly ? (
          fmt.format(row.unitUsd)
        ) : (
          <>
            <span aria-hidden>$</span>
            <input
              type="text"
              inputMode="decimal"
              aria-label={name}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errId : undefined}
              value={draft.draft ?? plain(row.unitUsd)}
              onChange={(e) => {
                setError(null);
                draft.set(e.target.value);
              }}
              onBlur={draft.commit}
              onKeyDown={fieldKeys(draft.commit, () => {
                setError(null);
                draft.revert();
              })}
            />
            {row.overridden && (
              <>
                <span className="edited">edited</span>
                <button
                  type="button"
                  className="link-btn"
                  aria-label={`Reset price for ${row.name}`}
                  // Keep focus in the field, so its blur doesn't commit the draft before Reset runs.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    draft.revert();
                    run("");
                  }}
                >
                  Reset
                </button>
              </>
            )}
            {error && (
              <span id={errId} className="field-error" role="alert">
                {error}
              </span>
            )}
          </>
        )}
        {p.readOnly && row.overridden && <span className="edited">edited</span>}
      </td>
      <td className="num">{fmt.format(row.lineUsd)}</td>
    </tr>
  );
}
