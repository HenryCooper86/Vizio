// The overview page (welcome.html): what Vizio is, for someone who has not
// opened it yet. The editor stays at the site root; this page sits beside it,
// with the reference pages' header and the app's theme and language.

import { Languages } from "lucide-react";
import { HTML_LANG } from "../i18n/lang";
import { useLang, useUi } from "../i18n/LangProvider";
import { WELCOME } from "../i18n/welcome";
import { CATALOG } from "../parts/catalog";
import { ThemeMenu } from "../ui/ThemeMenu";
import car from "./car.jpg";
import { useReveal } from "./useReveal";

/** Where the buttons go: the app, the guide and the parts reference, beside this page. */
export const EDITOR_HREF = "app";
export const GUIDE_HREF = "guide.html";
export const PARTS_HREF = "parts.html";

export function Welcome() {
  const { lang, setLang } = useLang();
  const t = WELCOME[lang];
  const languageTitle = useUi().topBar.language;
  const other = lang === "en" ? "zh" : "en";
  useReveal();
  const actions = (
    <p className="welcome-actions">
      <a className="welcome-btn solid" href={EDITOR_HREF}>
        {t.openEditor}
      </a>
      <a className="welcome-btn" href={GUIDE_HREF}>
        {t.readGuide}
      </a>
    </p>
  );
  return (
    <div className="guide welcome" id="guide-top">
      <a className="guide-skip" href="#welcome-content">
        {t.skip}
      </a>
      <header className="guide-header">
        <div className="guide-header-inner">
          <a className="guide-brand" href={EDITOR_HREF}>
            Vizio
          </a>
          <span className="guide-header-label">{t.pageLabel}</span>
          <div className="topbar-group guide-actions">
            <a className="guide-header-link" href={PARTS_HREF}>
              {t.partsLink}
            </a>
            <ThemeMenu />
            <button
              type="button"
              className="icon-btn lang-btn"
              data-lang-btn=""
              lang={HTML_LANG[other]}
              title={languageTitle}
              onClick={() => setLang(other)}
            >
              <Languages aria-hidden size={16} />
              <span>{t.langSwitch}</span>
            </button>
            <a className="guide-open" href={EDITOR_HREF} data-open-editor="">
              {t.openEditor}
            </a>
          </div>
        </div>
      </header>
      <main id="welcome-content" className="welcome-main" tabIndex={-1}>
        <section className="welcome-hero">
          <div>
            <h1>{t.title}</h1>
            <p className="welcome-lede">{t.lede}</p>
            {actions}
            <p className="welcome-fine">{t.fine}</p>
          </div>
          <figure className="welcome-shot" data-reveal="">
            <img src={car} width={1800} height={1125} alt={t.shotAlt} />
            <figcaption>{t.shotCaption}</figcaption>
          </figure>
        </section>

        <section className="welcome-band" aria-labelledby="welcome-checks">
          <h2 id="welcome-checks" data-reveal="">
            {t.checks.title}
          </h2>
          <p className="welcome-band-lede">{t.checks.lede}</p>
          <ul className="welcome-cards" data-checks="">
            {t.checks.cards.map((card, i) => (
              <li key={card.title} data-reveal="" style={{ "--i": i } as React.CSSProperties}>
                <h3>{card.title}</h3>
                <p>{card.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="welcome-band" aria-labelledby="welcome-route">
          <h2 id="welcome-route" data-reveal="">
            {t.route.title}
          </h2>
          <ol className="welcome-route" data-route="">
            {t.route.steps(CATALOG.length).map((step, i) => (
              <li key={step.title} data-reveal="" style={{ "--i": i } as React.CSSProperties}>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="welcome-band welcome-limits" aria-labelledby="welcome-limits">
          <h2 id="welcome-limits" data-reveal="">
            {t.limits.title}
          </h2>
          <ul data-limits="">
            {t.limits.items.map((item, i) => (
              <li key={item} data-reveal="" style={{ "--i": i } as React.CSSProperties}>
                {item}
              </li>
            ))}
          </ul>
        </section>

        <section className="welcome-band welcome-close" aria-labelledby="welcome-close">
          <h2 id="welcome-close" data-reveal="">
            {t.close}
          </h2>
          {actions}
        </section>
      </main>
    </div>
  );
}
