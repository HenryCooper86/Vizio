// The parts reference (parts.html): one entry per catalog part, generated from
// the catalog so it can't drift from it. A part's pins, figures and sources
// are the ones the warnings use; each figure links to the maker's document it
// came from. Nothing here hosts a datasheet: the page only links out.

import { memo, useMemo, useState } from "react";
import { wrongPartHref } from "../feedback/links";
import { FEEDBACK } from "../i18n/feedback";
import { PARTS_REF, type PartsRefMessages } from "../i18n/partsRef";
import { type Lang } from "../i18n/lang";
import { useLang, useUi } from "../i18n/LangProvider";
import { categoryLabel, partText, pinLabelText, portTypeLabel } from "../i18n/partText";
import { UI } from "../i18n/ui";
import { CATALOG, getPart, searchParts } from "../parts/catalog";
import { rdkBoardPage } from "../parts/rdkBoardPages";
import { isShopUrl, SEARCH_SHOP, SEARCH_SHOP_TAOBAO } from "../parts/shops";
import { defaultSettings, resolvePins, type Figure, type PartDef, type SettingDef } from "../parts/types";
import { CATEGORY_ORDER } from "../ui/Library";
import { PageShell } from "./PageShell";
import { PartThumbnail } from "../ui/PartThumbnail";
import { type FigureItem, pinFigures, pinKindWords, sourceLabel } from "./partsData";
import { useAim } from "./useAim";

/** Where "User guide" goes: the guide, beside this page. */
export const GUIDE_HREF = "./guide.html";

/** A pin table longer than this folds behind a "Show the N pins" disclosure. */
export const LONG_TABLE = 12;

const num = (n: number) => String(Math.round(n * 100) / 100);
export const categoryId = (category: string) => `category-${category.toLowerCase()}`;

export function PartsRef() {
  const { lang } = useLang();
  const t = PARTS_REF[lang];
  const ui = useUi();
  const aim = useAim();
  const [query, setQuery] = useState("");

  const found = useMemo(() => (query.trim() ? new Set(searchParts(query, lang).map((p) => p.id)) : null), [query, lang]);
  const groups = CATEGORY_ORDER.map((category) => ({
    category,
    parts: CATALOG.filter((p) => p.category === category && (!found || found.has(p.id))),
  })).filter((g) => g.parts.length);
  const shown = groups.reduce((n, g) => n + g.parts.length, 0);
  const sections = groups.map((g) => ({ id: categoryId(g.category), label: categoryLabel(lang, g.category) }));

  return (
    <PageShell
      chrome={t}
      label={t.pageLabel}
      sibling={{ href: GUIDE_HREF, label: t.guideLink }}
      sections={sections}
      aim={aim}
      mainClass="parts-main"
    >
      <div className="guide-intro">
        <h1>{t.title}</h1>
        <p className="guide-lede">{t.lede}</p>
        <p>{t.provenance}</p>
        <p data-hosting="">{t.hosting}</p>
      </div>
      <div className="parts-search" role="search">
        <input
          type="search"
          className="parts-search-input"
          aria-label={ui.library.search}
          placeholder={t.search.placeholder}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <p className="parts-count" role="status" data-count="">
          {t.search.count(shown, CATALOG.length)}
        </p>
      </div>
      {shown === 0 && (
        <div className="parts-empty" data-empty="">
          <p>{ui.library.noMatch(query.trim())}</p>
          <button type="button" className="icon-btn" onClick={() => setQuery("")}>
            {t.search.clear}
          </button>
        </div>
      )}
      {groups.map(({ category, parts }) => {
        const id = categoryId(category);
        return (
          <section key={category} id={id} className="guide-section" aria-labelledby={`${id}-title`} data-category={category}>
            <h2 id={`${id}-title`}>
              {categoryLabel(lang, category)} <span className="guide-count">{t.partsInCategory(parts.length)}</span>
            </h2>
            {parts.map((def) => (
              <Entry key={def.id} def={def} lang={lang} />
            ))}
          </section>
        );
      })}
    </PageShell>
  );
}

/** [1] [2]: numbered links into a part's source list, one per document. */
function Refs({ urls, sources, t }: { urls: string[]; sources: string[]; t: PartsRefMessages }) {
  return (
    <>
      {urls.map((url) => {
        const n = sources.indexOf(url) + 1;
        if (!n) return null;
        return (
          <a
            key={url}
            className="parts-ref"
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t.sources.ref(n)}
            data-source-ref={n}
          >
            [{n}]
          </a>
        );
      })}
    </>
  );
}

function Figures({ items, sources, t }: { items: FigureItem[]; sources: string[]; t: PartsRefMessages }) {
  if (!items.length) {
    return (
      <span className="parts-none">
        <span aria-hidden="true">—</span>
        <span className="sr-only">{t.pins.noFigures}</span>
      </span>
    );
  }
  return (
    <ul className="parts-figs">
      {items.map((f, i) => (
        <li key={i} data-figure="" data-estimate={f.estimate ? "" : undefined}>
          {f.label && <span className="parts-fig-label">{f.label} </span>}
          <span className="parts-fig-value">{f.value}</span>
          {f.estimate && <span className="parts-est">{t.estimate}</span>}
          <Refs urls={f.sources} sources={sources} t={t} />
        </li>
      ))}
    </ul>
  );
}

const Entry = memo(function Entry({ def, lang }: { def: PartDef; lang: Lang }) {
  const t = PARTS_REF[lang];
  const ui = UI[lang];
  const text = partText(lang, def.id);
  const pins = resolvePins(def, defaultSettings(def));
  const boardPage = rdkBoardPage(def.id);
  const titleId = `${def.id}-title`;
  const price = t.price(def.priceUsd, def.priceCny && { value: def.priceCny.value, estimate: Boolean(def.priceCny.estimate) });
  const buy = def.buy && isShopUrl(def.buy.url) ? def.buy : undefined;

  const table = (
    <table className="parts-pins" data-pins="">
      <caption className="sr-only">{t.pins.caption(def.name)}</caption>
      <thead>
        <tr>
          <th scope="col">{t.pins.pin}</th>
          <th scope="col">{t.pins.figures}</th>
        </tr>
      </thead>
      <tbody>
        {pins.map((pin) => {
          const port = pin.port && text.port(pin.port.id);
          const kind = [pinKindWords(pin, lang), port ? t.pins.inSocket(port) : ""].filter(Boolean).join(ui.pin.sep);
          return (
            <tr key={pin.id} data-pin={pin.id}>
              <th scope="row">
                <span className="parts-pin-label">{pinLabelText(lang, pin.label)}</span>
                <span className="parts-pin-kind">{kind}</span>
              </th>
              <td>
                <Figures items={pinFigures(pin, pins, lang, def.channelMaxMa)} sources={def.sources} t={t} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );

  return (
    <section id={def.id} className="parts-entry" aria-labelledby={titleId} data-part={def.id}>
      <div className={boardPage ? "parts-head parts-board-head" : "parts-head"}>
        <PartThumbnail type={def.id} />
        <div className="parts-head-text">
          <h3 id={titleId}>{def.name}</h3>
          <p className="parts-meta">
            <span title={t.priceNote}>{price}</span>
            {buy && (
              <>
                {" · "}
                <a
                  href={buy.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={buy.shop === SEARCH_SHOP || buy.shop === SEARCH_SHOP_TAOBAO ? ui.partsList.signInNote(buy.shop) : undefined}
                  aria-label={ui.partsList.buyOn(def.name, buy.shop)}
                  data-buy=""
                >
                  {ui.partsList.buy}
                </a>
              </>
            )}
          </p>
          {boardPage && <a className="parts-source" href={boardPage} target="_blank" rel="noopener noreferrer">{t.boardPhotos}</a>}
        </div>
      </div>
      <p className="parts-desc">{text.description}</p>
      {def.camera && <CameraLine def={def} t={t} />}

      <h4>{t.pins.heading}</h4>
      {pins.length > LONG_TABLE ? (
        <details className="parts-fold">
          <summary>{t.pins.show(pins.length)}</summary>
          {table}
        </details>
      ) : (
        table
      )}

      {def.ports && def.ports.length > 0 && (
        <>
          <h4>{t.sockets.heading}</h4>
          <dl className="parts-list" data-ports="">
            {def.ports.map((port) => (
              <div key={port.id} data-port={port.id}>
                <dt>{text.port(port.id)}</dt>
                <dd>
                  {portTypeLabel(lang, port.type)}
                  {port.required ? `${ui.pin.sep}${t.sockets.required}` : ""}
                  {port.worksWith ? `${ui.pin.sep}${t.sockets.worksWith(port.worksWith.map(boardName))}` : ""}
                  {port.madeFor ? `${ui.pin.sep}${t.sockets.madeFor(port.madeFor.map(boardName))}` : ""}
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}

      {def.settings && def.settings.length > 0 && (
        <>
          <h4>{t.settings.heading}</h4>
          <dl className="parts-list" data-settings="">
            {def.settings.map((s) => {
              const label = text.setting(s.id);
              return (
                <div key={s.id} data-setting={s.id}>
                  <dt>{label.label}</dt>
                  <dd>
                    {label.help && <span className="parts-setting-help">{label.help} </span>}
                    <span className="parts-setting-value">{settingValue(s, def, lang)}</span>
                  </dd>
                </div>
              );
            })}
          </dl>
          {typeof def.pins === "function" && <p className="parts-note">{t.settings.pinsNote}</p>}
        </>
      )}

      <h4>{t.sources.heading}</h4>
      <ol className="parts-sources" data-sources="">
        {def.sources.map((url) => (
          <li key={url}>
            <a href={url} target="_blank" rel="noopener noreferrer" className="parts-source">
              <span data-url-text="">{sourceLabel(url)}</span>
              <span className="sr-only">{t.sources.opens}</span>
            </a>
          </li>
        ))}
      </ol>
      <p className="parts-report">
        <a href={wrongPartHref(def.name)} target="_blank" rel="noopener noreferrer" aria-label={FEEDBACK[lang].wrongPartNamed(def.name)} data-report-part="">
          {FEEDBACK[lang].wrongPart}
        </a>
      </p>
    </section>
  );
});

const boardName = (id: string) => getPart(id)?.name ?? id;

function CameraLine({ def, t }: { def: PartDef; t: PartsRefMessages }) {
  const cam = def.camera!;
  const figs: Figure[] = [cam.width, cam.height, cam.fps];
  const estimate = figs.some((f) => f.estimate);
  return (
    <p className="parts-camera" data-camera="">
      <span className="parts-fig-label">{t.camera.label} </span>
      {t.camera.frames(num(cam.width.value), num(cam.height.value), num(cam.fps.value))}
      {cam.depth ? `, ${t.camera.depth}` : ""}
      {estimate && <span className="parts-est">{t.estimate}</span>}
      <Refs urls={[...new Set(figs.map((f) => f.source))]} sources={def.sources} t={t} />
    </p>
  );
}

function settingValue(s: SettingDef, def: PartDef, lang: Lang): string {
  const t = PARTS_REF[lang];
  const text = partText(lang, def.id);
  if (s.type === "boolean") return t.settings.default(s.default ? t.settings.on : t.settings.off);
  if (s.type === "number") {
    return `${t.settings.range(num(s.min), num(s.max), s.unit)}${t.settings.sep}${t.settings.default(`${num(s.default)}${s.unit ? ` ${s.unit}` : ""}`)}`;
  }
  return `${t.settings.options(s.options.map((o) => text.option(s.id, o.value)))}${t.settings.sep}${t.settings.default(text.option(s.id, s.default))}`;
}
