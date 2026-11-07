// The shopping list. Prices are approximate and the maker can override each.

import { useId, useRef, useState } from "react";
import { setPrice } from "../design/commands";
import type { ErrorCode } from "../design/errors";
import type { Design } from "../design/types";
import { errorText } from "../i18n/errors";
import { useLang, useUi } from "../i18n/LangProvider";
import { isShopUrl, SEARCH_SHOP, SEARCH_SHOP_TAOBAO, type Shop } from "../parts/shops";
import type { Currency } from "../parts/types";
import { estimateFoot, star } from "../tables/powerCopy";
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
  shop?: Shop;
  onShop?(s: Shop): void;
  onApply(d: Design): void;
};

function CurrencySwitch(p: { currency: Currency; onCurrency(c: Currency): void }) {
  const ui = useUi();
  return (
    <div className="currency-switch" role="group" aria-label={ui.partsList.currency}>
      <button type="button" aria-pressed={p.currency === "usd"} onClick={() => p.onCurrency("usd")}>
        {ui.partsList.usd}
      </button>
      <button type="button" aria-pressed={p.currency === "cny"} onClick={() => p.onCurrency("cny")}>
        {ui.partsList.cny}
      </button>
    </div>
  );
}

function ShopSwitch(p: { shop: Shop; onShop(s: Shop): void }) {
  const ui = useUi();
  return (
    <div className="currency-switch shop-switch" role="group" aria-label={ui.partsList.shopGroup}>
      <button type="button" aria-pressed={p.shop === "jd"} onClick={() => p.onShop("jd")}>
        {ui.partsList.jd}
      </button>
      <button type="button" aria-pressed={p.shop === "taobao"} onClick={() => p.onShop("taobao")}>
        {ui.partsList.taobao}
      </button>
    </div>
  );
}

export function PartsList({ design, readOnly, currency, onCurrency, shop = "jd", onShop, onApply }: Props) {
  const ui = useUi();
  const { lang } = useLang();
  const { rows, total } = partsList(design, currency, lang, shop);
  const latest = useRef(design);
  latest.current = design;
  const fmt = FORMAT[currency];
  const anyEstimate = rows.some((r) => r.estimate);
  const switcher = (
    <div className="parts-switches">
      <CurrencySwitch currency={currency} onCurrency={onCurrency} />
      {onShop && <ShopSwitch shop={shop} onShop={onShop} />}
    </div>
  );
  if (rows.length === 0) {
    return (
      <>
        {switcher}
        <p className="panel-empty">{ui.partsList.none}</p>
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
          <th scope="col">{ui.partsList.part}</th>
          <th scope="col" className="num">{ui.partsList.qty}</th>
          <th scope="col" className="num">{ui.partsList.unit}</th>
          <th scope="col" className="num">{ui.partsList.line}</th>
          <th scope="col">
            <span className="sr-only">{ui.partsList.buy}</span>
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
            {ui.partsList.total}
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
      {anyEstimate && <p className="parts-note">{estimateFoot(lang)}</p>}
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
  const ui = useUi();
  const run = (text: string) => {
    const d = p.getDesign();
    const r = setPrice(d, row.type, text, currency);
    setError(r.error);
    setErrorCode(r.errorCode);
    if (r.design !== d) p.onApply(r.design);
  };
  const draft = useDraft(run);
  const name = ui.partsList.unitPrice(row.name);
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
                <span className="edited">{ui.partsList.edited}</span>
                <button
                  type="button"
                  className="link-btn"
                  aria-label={ui.partsList.resetPrice(row.name)}
                  // Keep focus in the field, so its blur doesn't commit the draft before Reset runs.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    draft.revert();
                    run("");
                  }}
                >
                  {ui.partsList.reset}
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
        {p.readOnly && row.overridden && <span className="edited">{ui.partsList.edited}</span>}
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
            title={row.buy.shop === SEARCH_SHOP || row.buy.shop === SEARCH_SHOP_TAOBAO ? ui.partsList.signInNote(row.buy.shop) : undefined}
            aria-label={ui.partsList.buyOn(row.name, row.buy.shop)}
          >
            {ui.partsList.buy}
          </a>
        )}
      </td>
    </tr>
  );
}

function Star({ on }: { on: boolean }) {
  const ui = useUi();
  return on ? (
    <>
      <span aria-hidden>{star(true)}</span>
      <span className="sr-only">{ui.partsList.estimate}</span>
    </>
  ) : null;
}
