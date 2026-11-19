// The overview page (welcome.html): what Vizio is, for someone who has not
// opened it yet. The editor stays at the site root; this page sits beside it,
// with the reference pages' header and the app's theme and language.

import { Languages } from "lucide-react";
import { HTML_LANG, type Lang } from "../i18n/lang";
import { useLang, useUi } from "../i18n/LangProvider";
import { RULE_ORDER } from "../checks/types";
import { EXAMPLES } from "../examples";
import { WELCOME, type WelcomeCase } from "../i18n/welcome";
import { CATALOG } from "../parts/catalog";
import { encodeShare } from "../share/share";
import { TUTORIALS } from "../tutorial/defs";
import { ThemeMenu } from "../ui/ThemeMenu";
import car from "./car.jpg";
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

export function Welcome() {
  const { lang, setLang } = useLang();
  const t = WELCOME[lang];
  const languageTitle = useUi().topBar.language;
  const other = lang === "en" ? "zh" : "en";
  useReveal();
  useClips();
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

        <section className="welcome-stats" aria-label={t.stats.label}>
          <dl data-stats="">
            {(["examples", "parts", "checks", "tutorials"] as const).map((key, i) => (
              <div key={key} data-reveal="" data-stat={key} style={{ "--i": i } as React.CSSProperties}>
                <dt>{STATS[key]}</dt>
                <dd>{t.stats[key]}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="welcome-band" aria-labelledby="welcome-cases">
          <h2 id="welcome-cases" data-reveal="">
            {t.cases.title}
          </h2>
          <p className="welcome-band-lede">{t.cases.lede}</p>
          {t.cases.items.map((item, i) => (
            <article key={item.clip} className={`welcome-case${i % 2 ? " flip" : ""}`} data-case={item.clip}>
              <div className="welcome-case-text" data-reveal="">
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
              <figure className="welcome-clip" data-reveal="">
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

        <section className="welcome-band" aria-labelledby="welcome-more">
          <h2 id="welcome-more" data-reveal="">
            {t.more.title}
          </h2>
          <ul className="welcome-cards welcome-more" data-more="">
            {t.more.cards.map((card, i) => (
              <li key={card.title} data-reveal="" style={{ "--i": i % 4 } as React.CSSProperties}>
                <h3>{card.title}</h3>
                <p>{card.text}</p>
              </li>
            ))}
          </ul>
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
