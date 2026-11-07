// The shopping list. Prices are approximate and the maker can override each.

import { useId, useRef, useState } from "react";
import { setPrice } from "../design/commands";
import type { ErrorCode } from "../design/errors";
import type { Design } from "../design/types";
import { errorText } from "../i18n/errors";
import { useLang } from "../i18n/LangProvider";
import { isShopUrl, SEARCH_SHOP, SEARCH_SIGN_IN_NOTE } from "../parts/shops";
import type { Currency } from "../parts/types";
import { ESTIMATE_FOOT, star } from "../tables/powerCopy";
import { partsList, type PartRow } from "../tables/partsList";
import { fieldKeys, useDraft } from "./useDraft";

const FORMAT: Record<Currency, Intl.NumberFormat> = {
  usd: new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }),
  cny: new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY", maximumFractionDigits: 0 }),
};
const SYMBOL: Record<Currency, string> = { usd: "$", cny: "¥" };
const plain = (n: number, c: Currency) => (c === "cny" ? String(n) : n.toFixed(2));

type Props = {
  design: Design;
  readOnly: boolean;
  currency: Currency;
  onCurrency(c: Currency): void;
  onApply(d: Design): void;
};

function CurrencySwitch(p: { currency: Currency; onCurrency(c: Currency): void }) {
  return (
    <div className="currency-switch" role="group" aria-label="Currency">
      <button type="button" aria-pressed={p.currency === "usd"} onClick={() => p.onCurrency("usd")}>
        USD
      </button>
      <button type="button" aria-pressed={p.currency === "cny"} onClick={() => p.onCurrency("cny")}>
        ¥ RMB
      </button>
    </div>
  );
}

export function PartsList({ design, readOnly, currency, onCurrency, onApply }: Props) {
  const { rows, total } = partsList(design, currency);
  const latest = useRef(design);
  latest.current = design;
  const fmt = FORMAT[currency];
  const anyEstimate = rows.some((r) => r.estimate);
  const switcher = <CurrencySwitch currency={currency} onCurrency={onCurrency} />;
  if (rows.length === 0) {
    return (
      <>
        {switcher}
        <p className="panel-empty">No parts yet.</p>
      </>
    );
  }
  return (
    <>
      {switcher}
      <div className="table-scroll">
      <table className="parts-table">
      <thead>
        <tr>
          <th scope="col">Part</th>
          <th scope="col" className="num">Qty</th>
          <th scope="col" className="num">Unit (approx.)</th>
          <th scope="col" className="num">Line (approx.)</th>
          <th scope="col">
            <span className="sr-only">Buy</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <PriceRow key={`${currency}:${r.type}`} row={r} currency={currency} readOnly={readOnly} getDesign={() => latest.current} onApply={onApply} />
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row" colSpan={3}>
            Total (approx.)
          </th>
          <td className="num total">
            {fmt.format(total)}
            <Star on={anyEstimate} />
          </td>
          <td />
        </tr>
      </tfoot>
    </table>
      </div>
      {anyEstimate && <p className="parts-note">{ESTIMATE_FOOT}</p>}
    </>
  );
}

function PriceRow(p: { row: PartRow; currency: Currency; readOnly: boolean; getDesign(): Design; onApply(d: Design): void }) {
  const { row, currency } = p;
  const fmt = FORMAT[currency];
  const errId = useId();
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<ErrorCode | undefined>(undefined);
  const { lang } = useLang();
  const run = (text: string) => {
    const d = p.getDesign();
    const r = setPrice(d, row.type, text, currency);
    setError(r.error);
    setErrorCode(r.errorCode);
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
          <>
            {fmt.format(row.unit)}
            <Star on={row.estimate} />
          </>
        ) : (
          <>
            <span aria-hidden>{SYMBOL[currency]}</span>
            <input
              type="text"
              inputMode={currency === "cny" ? "numeric" : "decimal"}
              aria-label={name}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errId : undefined}
              value={draft.draft ?? plain(row.unit, currency)}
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
            <Star on={row.estimate} />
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
                {errorText(lang, errorCode, undefined, error)}
              </span>
            )}
          </>
        )}
        {p.readOnly && row.overridden && <span className="edited">edited</span>}
      </td>
      <td className="num">
        {fmt.format(row.line)}
        <Star on={row.estimate} />
      </td>
      <td>
        {row.buy && isShopUrl(row.buy.url) && (
          <a
            href={row.buy.url}
            target="_blank"
            rel="noopener noreferrer"
            title={row.buy.shop === SEARCH_SHOP ? SEARCH_SIGN_IN_NOTE : undefined}
            aria-label={`Buy ${row.name} on ${row.buy.shop} (opens in a new tab)`}
          >
            Buy
          </a>
        )}
      </td>
    </tr>
  );
}

function Star({ on }: { on: boolean }) {
  return on ? (
    <>
      <span aria-hidden>{star(true)}</span>
      <span className="sr-only"> (estimate)</span>
    </>
  ) : null;
}
