// The overview page (welcome.html): what Vizio is, for someone who has not
// opened it yet, shown rather than told. It opens on a car with a loose wire to
// plug in (live: the app's own drawing and checks), then five things the app
// does, each one heading, one line and the app moving. The guide has the rest.

import { Cable, Languages, Pause, Play } from "lucide-react";
import { lazy, useEffect, useRef, useState } from "react";
import { Loaded } from "../ui/Loaded";
import { EXAMPLES } from "../examples";
import { HTML_LANG, type Lang } from "../i18n/lang";
import { useLang, useUi } from "../i18n/LangProvider";
import { WELCOME } from "../i18n/welcome";
import { WIRING } from "../i18n/wiring";
import { CATALOG } from "../parts/catalog";
import { encodeShare } from "../share/share";
import { partPreview } from "../ui/partPreview";
import { ThemeMenu } from "../ui/ThemeMenu";
import { useTheme } from "../ui/ThemeProvider";
import { NARROW, useMedia } from "../ui/useMedia";
import { Clip } from "./Clip";
import { DEMO_EXAMPLE } from "./demo";
import { FourWays } from "./FourWays";
import { ROBOTS, ROBOT_SERVO } from "./robots";
import { useMotion } from "./useMotion";

/** The car: the picture's drawing and the checks, fetched once the page's words are up. */
const RobotCar = lazy(() => import("./RobotCar"));

/** The recordings with words in them, one for each language (and theme). */
const FILES = import.meta.glob<string>("./clips/{run,connect}-*.{mp4,jpg}", { eager: true, import: "default", query: "?url&no-inline" });
export const clipFile = (name: string, kind: "mp4" | "jpg"): string => FILES[`./clips/${name}.${kind}`];

/** The catalog in two rows, every other part to each, so both rows mix the categories' colours. */
const ROWS = [0, 1].map((row) => CATALOG.filter((_, i) => i % 2 === row));

/** A link that opens an example in the editor: a share link to it, which the
 *  editor shows read-only with a button to make a copy. */
export async function exampleLink(id: string, base: string, lang: Lang): Promise<string | null> {
  const example = EXAMPLES.find((e) => e.id === id);
  return example ? encodeShare(example.build(lang), base) : null;
}

/** How many servos move a robot: counted in its example. */
export const servosIn = (id: string): number => EXAMPLES.find((e) => e.id === id)!.build("en").parts.filter((p) => p.type === ROBOT_SERVO).length;
const SERVOS = new Map<string, number>(ROBOTS.map((r) => [r.example, servosIn(r.example)]));

/** Where the buttons go: the app, the guide and the parts reference, beside this page. */
export const EDITOR_HREF = "app";
export const GUIDE_HREF = "guide.html";
export const PARTS_HREF = "parts.html";
export const WIRING_HREF = "wiring/";
export const NOTICES_HREF = "THIRD_PARTY_NOTICES.txt";

/** True once the element has been on screen. */
function useArrived<T extends Element>() {
  const ref = useRef<T>(null);
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    if (!ref.current || typeof IntersectionObserver === "undefined") return setArrived(true);
    const watch = new IntersectionObserver(([e]) => e.isIntersecting && setArrived(true), { threshold: 0.6 });
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return [ref, arrived] as const;
}

export function Welcome() {
  const { lang, setLang } = useLang();
  const t = WELCOME[lang];
  const languageTitle = useUi().topBar.language;
  const { theme } = useTheme();
  const other = lang === "en" ? "zh" : "en";
  const { moving, toggle } = useMotion();
  const narrow = useMedia(NARROW);
  const [driving, setDriving] = useState(false);
  const [closeRef, plugged] = useArrived<HTMLElement>();
  const heading = narrow ? "up" : "right";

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
  const connect = `connect-${lang}-${theme}`;

  return (
    <div className="guide welcome" id="guide-top" data-moving={moving ? "yes" : "no"}>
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
          <div className="topbar-group guide-actions">
            <a className="guide-header-link" href={GUIDE_HREF}>
              {t.guideLink}
            </a>
            <a className="guide-header-link" href={PARTS_HREF}>
              {t.partsLink}
            </a>
            <ThemeMenu />
            <button type="button" className="icon-btn lang-btn" data-lang-btn="" lang={HTML_LANG[other]} title={languageTitle} onClick={() => setLang(other)}>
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
        <section className={`welcome-hero${driving ? " is-driving" : ""}`}>
          <div className="welcome-ground" aria-hidden="true"><div /></div>
          <div className="welcome-hero-in">
            <div className="welcome-hero-words">
              <h1>{t.title}</h1>
              <p className="welcome-lede">{t.lede}</p>
              <a className="welcome-btn solid" href={EDITOR_HREF}>
                {t.openEditor}
              </a>
              <p className="welcome-fine">{t.fine}</p>
            </div>
            <div className="welcome-hero-car">
              <Loaded fallback={<p className="car-loading">{t.car.loading}</p>}>
                <RobotCar key={heading} moving={moving} heading={heading} onDrive={setDriving} />
              </Loaded>
            </div>
          </div>
        </section>

        <div className="welcome-ink">
          <section className="welcome-run" aria-labelledby="welcome-run">
            <div className="welcome-head">
              <h2 id="welcome-run">{t.run.title}</h2>
              <p>{t.run.text}</p>
              <p>
                <a className="welcome-btn" href={EDITOR_HREF} data-example={DEMO_EXAMPLE} onClick={(e) => void openExample(e, DEMO_EXAMPLE)}>
                  {t.run.open}
                </a>
              </p>
            </div>
            <figure className="welcome-clip" data-clip="run">
              <Clip src={clipFile(`run-${lang}`, "mp4")} poster={clipFile(`run-${lang}`, "jpg")} size={[1440, 800]} label={t.run.clip} moving={moving} />
            </figure>
          </section>

          <section className="welcome-robots" aria-labelledby="welcome-robots">
            <div className="welcome-head">
              <h2 id="welcome-robots">{t.robots.title}</h2>
              <p>{t.robots.text}</p>
            </div>
            <ul className="lineup">
              {ROBOTS.map((r) => (
                <li key={r.id} data-robot={r.id}>
                  <a href={EDITOR_HREF} data-example={r.example} onClick={(e) => void openExample(e, r.example)}>
                    <Clip src={r.src} poster={r.poster} size={[600, 800]} label={t.robots.clips[r.id]} moving={moving} controls={false} />
                    <span className="lineup-name">
                      {t.robots.names[r.id]}
                      <small>{t.robots.servos(SERVOS.get(r.example)!)}</small>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <FourWays />

        <section className="welcome-connect" aria-labelledby="welcome-connect">
          <div className="welcome-head">
            <h2 id="welcome-connect">{t.connect.title}</h2>
            <p>{t.connect.text}</p>
          </div>
          <figure className="welcome-clip" data-clip="connect">
            <Clip src={clipFile(connect, "mp4")} poster={clipFile(connect, "jpg")} size={[1280, 680]} label={t.connect.clip} moving={moving} />
          </figure>
        </section>

        <section className="welcome-parts" aria-labelledby="welcome-parts">
          <div className="welcome-head">
            <h2 id="welcome-parts">{t.parts.title(CATALOG.length)}</h2>
            <p>
              {t.parts.text} <a href={PARTS_HREF}>{t.parts.link}</a>
            </p>
          </div>
          {/* A picture of the shelf: the link above is the way to the parts for a keyboard or a screen reader. */}
          <div className="belts" aria-hidden="true">
            {ROWS.map((parts, row) => (
              <div key={row} className="belt" style={{ "--belt": `${parts.length * 2.6}s` } as React.CSSProperties}>
                {[0, 1].map((copy) => (
                  <ul key={copy}>
                    {parts.map((part) => (
                      <li key={part.id}>
                        <a href={`${PARTS_HREF}#${part.id}`} tabIndex={-1} data-part-link={copy ? undefined : part.id}>
                          <img src={partPreview(part.id)} width={150} height={150} loading="lazy" decoding="async" alt="" />
                          <span>{part.name}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                ))}
              </div>
            ))}
          </div>
        </section>

        <section ref={closeRef} className={`welcome-ink welcome-close${plugged ? " is-plugged" : ""}`} aria-labelledby="welcome-close">
          <div className="welcome-close-in">
            <h2 id="welcome-close">{t.close}</h2>
            <div className="welcome-close-lead">
              {/* The page's last loose wire finds its own pin: the button. */}
              <svg viewBox="0 0 600 120" preserveAspectRatio="xMaxYMid meet" aria-hidden="true">
                <path className="lead-edge" pathLength={1} d="M-900 18C-420 18 -300 18 -120 70S240 130 372 84S500 60 586 60" />
                <path className="lead-core" pathLength={1} d="M-900 18C-420 18 -300 18 -120 70S240 130 372 84S500 60 586 60" />
                <rect className="lead-plug" x={570} y={50} width={30} height={20} rx={4} />
              </svg>
              <a className="welcome-btn solid" href={EDITOR_HREF}>
                {t.openEditor}
              </a>
            </div>
            <p className="welcome-fine">{t.fine}</p>
          </div>
        </section>
      </main>

      <footer className="welcome-footer">
        <div className="welcome-footer-inner">
          <nav aria-label={t.pageLabel}>
            <a href={EDITOR_HREF}>{t.openEditor}</a>
            <a href={GUIDE_HREF}>{t.guideLink}</a>
            <a href={PARTS_HREF}>{t.partsLink}</a>
            <a href={WIRING_HREF} data-wiring-guides="">{WIRING[lang].label}</a>
          </nav>
          <p data-limits="">{t.limits}</p>
          <p>
            {t.credits} <a href={NOTICES_HREF}>{t.notices}</a>
          </p>
        </div>
      </footer>

      <button type="button" className="welcome-motion" aria-label={moving ? t.stopMotion : t.startMotion} title={moving ? t.stopMotion : t.startMotion} data-motion-btn="" onClick={toggle}>
        {moving ? <Pause aria-hidden size={18} /> : <Play aria-hidden size={18} />}
      </button>
    </div>
  );
}
