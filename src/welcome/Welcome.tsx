// The overview page (welcome.html): what Vizio is, for someone who has not
// opened it yet. The editor stays at the site root; this page sits beside it,
// with the reference pages' header and the app's theme and language.

import { Cable, Languages } from "lucide-react";
import { Suspense, lazy } from "react";
import { HTML_LANG, type Lang } from "../i18n/lang";
import { useLang, useUi } from "../i18n/LangProvider";
import { RULE_ORDER } from "../checks/types";
import { EXAMPLES } from "../examples";
import { RULE_KIND, checkAnchor } from "../guide/ids";
import { GUIDE } from "../i18n/guide";
import { categoryLabel } from "../i18n/partText";
import { WELCOME, type WelcomeCase } from "../i18n/welcome";
import { WIRING } from "../i18n/wiring";
import { CATALOG } from "../parts/catalog";
import type { Category } from "../parts/types";
import { encodeShare } from "../share/share";
import { TUTORIALS } from "../tutorial/defs";
import { partPreview } from "../ui/partPreview";
import { ThemeMenu } from "../ui/ThemeMenu";
import { DEMO_EXAMPLE } from "./demo";
import benchPoster from "./clips/bench.jpg";
import benchClip from "./clips/bench.mp4";
import robotPoster from "./clips/robot.jpg";
import robotClip from "./clips/robot.mp4";
import simulatePoster from "./clips/simulate.jpg";
import simulateClip from "./clips/simulate.mp4";
import warningsPoster from "./clips/warnings.jpg";
import warningsClip from "./clips/warnings.mp4";
import { useClips } from "./useClips";
import { useReveal } from "./useReveal";

/** The live demonstration: the editor's drawing and checks, fetched once the page's words are up. */
const HeroDemo = lazy(() => import("./HeroDemo"));

/** The catalog by category, in the library's order. */
const SHELVES: { category: Category; parts: typeof CATALOG }[] = [...new Set(CATALOG.map((p) => p.category))].map((category) => ({
  category,
  parts: CATALOG.filter((p) => p.category === category),
}));

/** The recordings, by the name a case gives. */
const CLIPS: Record<WelcomeCase["clip"], { src: string; poster: string }> = {
  warnings: { src: warningsClip, poster: warningsPoster },
  simulate: { src: simulateClip, poster: simulatePoster },
  robot: { src: robotClip, poster: robotPoster },
  bench: { src: benchClip, poster: benchPoster },
};

/** The counts under the hero, read from the app so they cannot go stale. */
export const STATS = {
  examples: EXAMPLES.length,
  parts: CATALOG.length,
  checks: RULE_ORDER.length,
  tutorials: TUTORIALS.length,
} as const;

/** A link that opens an example in the editor: a share link to it, which the
 *  editor shows read-only with a button to make a copy. */
export async function exampleLink(id: string, base: string, lang: Lang): Promise<string | null> {
  const example = EXAMPLES.find((e) => e.id === id);
  return example ? encodeShare(example.build(lang), base) : null;
}

/** Where the buttons go: the app, the guide and the parts reference, beside this page. */
export const EDITOR_HREF = "app";
export const GUIDE_HREF = "guide.html";
export const PARTS_HREF = "parts.html";
export const WIRING_HREF = "wiring/";

export function Welcome() {
  const { lang, setLang } = useLang();
  const t = WELCOME[lang];
  const languageTitle = useUi().topBar.language;
  const other = lang === "en" ? "zh" : "en";
  const guide = GUIDE[lang].warnings;
  useClips();
  useReveal(lang);
  const openExample = async (event: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button) return;
    event.preventDefault();
    const fallback = event.currentTarget.href;
    try {
      const link = await exampleLink(id, new URL(EDITOR_HREF, window.location.href).href, lang);
      window.location.href = link ?? fallback;
    } catch {
      window.location.href = fallback;
    }
  };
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
            <span className="brand-mark">
              <Cable aria-hidden size={16} />
            </span>
            Vizio
          </a>
          <span className="guide-header-label">{t.pageLabel}</span>
          <div className="topbar-group guide-actions">
            <a className="guide-header-link" href={GUIDE_HREF}>
              {t.guideLink}
            </a>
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
          <h1>{t.title}</h1>
          <div className="welcome-hero-side">
            <p className="welcome-lede">{t.lede}</p>
            {actions}
            <p className="welcome-fine">{t.fine}</p>
          </div>
        </section>

        <section className="welcome-demo" aria-labelledby="welcome-demo">
          <Suspense
            fallback={
              <div className="welcome-stage is-loading">
                <p>{t.demo.loading}</p>
              </div>
            }
          >
            <HeroDemo guideHref={GUIDE_HREF} />
          </Suspense>
          <p className="welcome-demo-caption">
            {t.demo.caption}{" "}
            <a href={EDITOR_HREF} data-example={DEMO_EXAMPLE} onClick={(e) => void openExample(e, DEMO_EXAMPLE)}>
              {t.demo.open}
            </a>
          </p>
        </section>

        <section className="welcome-stats" aria-label={t.stats.label}>
          <dl data-stats="">
            {(["examples", "parts", "checks", "tutorials"] as const).map((key) => (
              <div key={key} data-stat={key}>
                <dt>{STATS[key]}</dt>
                <dd>{t.stats[key]}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="welcome-band" aria-labelledby="welcome-cases">
          <h2 id="welcome-cases">
            {t.cases.title}
          </h2>
          <p className="welcome-band-lede">{t.cases.lede}</p>
          {t.cases.items.map((item) => (
            <article key={item.clip} className="welcome-case" data-case={item.clip}>
              <div className="welcome-case-text">
                <h3>{item.title}</h3>
                <p>{item.text}</p>
                <ul>
                  {item.points.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
                <p>
                  <a className="welcome-btn" href={EDITOR_HREF} data-example={item.example} onClick={(e) => void openExample(e, item.example)}>
                    {t.cases.open}
                  </a>
                </p>
              </div>
              <figure className="welcome-clip">
                <video
                  src={CLIPS[item.clip].src}
                  poster={CLIPS[item.clip].poster}
                  width={1280}
                  height={800}
                  muted
                  loop
                  playsInline
                  controls
                  preload="none"
                  aria-label={item.clipLabel}
                />
              </figure>
            </article>
          ))}
        </section>

        <section className="welcome-band" aria-labelledby="welcome-build">
          <h2 id="welcome-build">{t.build.title}</h2>
          <p className="welcome-band-lede">{t.build.lede}</p>
          <ul className="welcome-cards" data-build="">
            {t.build.cards.map((card) => (
              <li key={card.title}>
                <h3>{card.title}</h3>
                <p>{card.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="welcome-band" aria-labelledby="welcome-checks">
          <h2 id="welcome-checks">
            {t.checks.title}
          </h2>
          <p className="welcome-band-lede">{t.checks.lede}</p>
          <ul className="welcome-checks" data-checks="">
            {RULE_ORDER.map((rule) => (
              <li key={rule} data-check={rule}>
                <h3>
                  <a href={`${GUIDE_HREF}#${checkAnchor(rule)}`}>{guide.rules[rule].name}</a>
                </h3>
                <span className={`welcome-kind is-${RULE_KIND[rule]}`}>{guide.kind[RULE_KIND[rule]]}</span>
                <p>{guide.rules[rule].what}</p>
              </li>
            ))}
          </ul>
          <p className="welcome-band-more">
            <a href={`${GUIDE_HREF}#${checkAnchor(RULE_ORDER[0])}`}>{t.checks.more}</a>
          </p>
        </section>

        <section className="welcome-band" aria-labelledby="welcome-parts">
          <h2 id="welcome-parts">{t.parts.title(CATALOG.length)}</h2>
          <p className="welcome-band-lede">{t.parts.lede}</p>
          <div className="welcome-shelves" data-shelves="">
            {SHELVES.map(({ category, parts }) => (
              <section key={category} className="welcome-shelf" aria-labelledby={`welcome-shelf-${category}`}>
                <h3 id={`welcome-shelf-${category}`}>
                  {categoryLabel(lang, category)} <span>{parts.length}</span>
                </h3>
                <ul>
                  {parts.map((part) => (
                    <li key={part.id}>
                      <a href={`${PARTS_HREF}#${part.id}`} data-part-link={part.id}>
                        <img src={partPreview(part.id)} width={96} height={96} loading="lazy" decoding="async" alt="" />
                        <span>{part.name}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <p className="welcome-band-more">
            <a href={PARTS_HREF}>{t.parts.link}</a>
          </p>
          <p className="welcome-band-more">
            <a href={WIRING_HREF} data-wiring-guides="">
              {WIRING[lang].teaser}
            </a>
          </p>
        </section>

        <section className="welcome-band" aria-labelledby="welcome-route">
          <h2 id="welcome-route">
            {t.route.title}
          </h2>
          <ol className="welcome-route" data-route="">
            {t.route.steps(CATALOG.length).map((step) => (
              <li key={step.title}>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="welcome-band" aria-labelledby="welcome-more">
          <h2 id="welcome-more">
            {t.more.title}
          </h2>
          <ul className="welcome-cards welcome-more" data-more="">
            {t.more.cards.map((card) => (
              <li key={card.title}>
                <h3>{card.title}</h3>
                <p>{card.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="welcome-band welcome-limits" aria-labelledby="welcome-limits">
          <h2 id="welcome-limits">
            {t.limits.title}
          </h2>
          <ul data-limits="">
            {t.limits.items.map((item) => (
              <li key={item}>
                {item}
              </li>
            ))}
          </ul>
        </section>

        <section className="welcome-band welcome-close" aria-labelledby="welcome-close">
          <h2 id="welcome-close">
            {t.close}
          </h2>
          {actions}
        </section>
      </main>
      <footer className="welcome-footer">
        <div className="welcome-footer-inner">
          <span className="guide-brand">
            <span className="brand-mark">
              <Cable aria-hidden size={16} />
            </span>
            Vizio
          </span>
          <p>{t.fine}</p>
          <nav aria-label={t.pageLabel}>
            <a href={EDITOR_HREF}>{t.openEditor}</a>
            <a href={GUIDE_HREF}>{t.guideLink}</a>
            <a href={PARTS_HREF}>{t.partsLink}</a>
            <a href={WIRING_HREF}>{WIRING[lang].label}</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
