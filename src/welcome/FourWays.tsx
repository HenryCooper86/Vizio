// One design in its four views, each wiped over the last as the page is
// scrolled (the section is tall and its picture stays put). The pictures are
// the app's own views of the car, in the page's theme. Where the visitor asks
// for less motion there is no wipe: the four are shown side by side.

import { useCallback, useEffect, useRef, useState } from "react";
import { useLang } from "../i18n/LangProvider";
import { WELCOME } from "../i18n/welcome";
import { useTheme } from "../ui/ThemeProvider";
import { motionWelcome } from "./useMotion";

const FILES = import.meta.glob<string>("./clips/view-*.jpg", { eager: true, import: "default", query: "?url&no-inline" });
export const VIEWS = ["diagram", "picture", "breadboard", "bench"] as const;
export const viewPicture = (view: (typeof VIEWS)[number], theme: "light" | "dark"): string => FILES[`./clips/view-${view}-${theme}.jpg`];

/** How much of each step the wipe takes; the rest holds still, so the picture can be looked at. */
const WIPE = 0.55;

/** How far each picture after the first has been wiped in (0 to 1), `at` of the way through the section. */
export function wipes(at: number): number[] {
  const steps = VIEWS.length - 1;
  return Array.from({ length: steps }, (_, i) => Math.min(1, Math.max(0, (at * steps - i - (1 - WIPE) / 2) / WIPE)));
}

export function FourWays() {
  const { lang } = useLang();
  const t = WELCOME[lang].views;
  const theme = useTheme().theme;
  const [scrolls] = useState(motionWelcome);
  const section = useRef<HTMLElement>(null);
  const [shown, setShown] = useState(0);

  useEffect(() => {
    const el = section.current;
    if (!scrolls || !el) return;
    let frame = 0;
    const draw = () => {
      frame = 0;
      const box = el.getBoundingClientRect();
      const at = Math.min(1, Math.max(0, -box.top / Math.max(1, box.height - window.innerHeight)));
      const done = wipes(at);
      done.forEach((k, i) => el.style.setProperty(`--wipe-${i + 1}`, String(Math.round(k * 1000) / 1000)));
      setShown(done.filter((k) => k > 0.5).length);
    };
    const ask = () => (frame ||= requestAnimationFrame(draw));
    draw();
    addEventListener("scroll", ask, { passive: true });
    addEventListener("resize", ask);
    return () => {
      removeEventListener("scroll", ask);
      removeEventListener("resize", ask);
      cancelAnimationFrame(frame);
    };
  }, [scrolls]);

  const go = useCallback((i: number) => {
    const el = section.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + ((el.offsetHeight - window.innerHeight) * i) / (VIEWS.length - 1) });
  }, []);

  return (
    <section ref={section} className={`ways${scrolls ? " is-scrolled" : ""}`} aria-labelledby="welcome-ways" data-ways={scrolls ? shown : "all"}>
      <div className="ways-stay">
        <div className="welcome-head">
          <h2 id="welcome-ways">{t.title}</h2>
          <p>{t.text}</p>
        </div>
        {scrolls && (
          <ol className="ways-names">
            {VIEWS.map((v, i) => (
              <li key={v}>
                <button type="button" aria-current={shown === i ? "true" : undefined} onClick={() => go(i)}>
                  {t.names[v]}
                </button>
              </li>
            ))}
          </ol>
        )}
        <div className="ways-stack">
          {VIEWS.map((v, i) => (
            <figure key={v} data-view={v} style={scrolls && i ? ({ "--in": `var(--wipe-${i}, 0)` } as React.CSSProperties) : undefined}>
              <img src={viewPicture(v, theme)} width={1680} height={1050} loading="lazy" decoding="async" alt={t.alts[v]} />
              {!scrolls && <figcaption>{t.names[v]}</figcaption>}
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
