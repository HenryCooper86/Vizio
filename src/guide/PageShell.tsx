// The page both reference pages share (guide.html and parts.html): a header
// with the brand, a page label, links to the sibling page and the app, the
// theme and language buttons (the app's own stored choices, so the editor and
// these pages always agree), the "On this page" list that marks where the
// reader is, and the reading column. What goes in the column is the page's.

import { Cable, Languages, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useEffect, useRef } from "react";
import { HTML_LANG } from "../i18n/lang";
import { useLang, useUi } from "../i18n/LangProvider";
import { STAGE } from "../i18n/stage";
import { WIRING } from "../i18n/wiring";
import { useStoredFlag } from "../ui/useStoredFlag";
import { ThemeMenu } from "../ui/ThemeMenu";
import { NARROW, useMedia } from "../ui/useMedia";
import type { Aim } from "./useAim";
import { useCurrentSection } from "./useCurrentSection";

/** Where "Open editor" goes: the app, at /app beside this page. The site's
 *  root is the overview (ops/deploy-lightsail.sh puts it there on release). */
export const EDITOR_HREF = "app";
/** The wiring guides' index (R181): static pages under /wiring/, made at build time. */
export const WIRING_HREF = "wiring/";

/** The words the shell needs from a page's messages. */
export type PageChrome = {
  skip: string;
  onThisPage: string;
  /** The section list's accessible name. */
  navLabel: string;
  backToTop: string;
  openEditor: string;
  /** The language button: named in the language it switches to. */
  langSwitch: string;
};

export type PageLink = { href: string; label: string };

type Props = {
  chrome: PageChrome;
  /** The header's page label. */
  label: string;
  /** A link to the sibling page: in the header (not on a phone) and the footer. */
  sibling: PageLink;
  sections: { id: string; label: string }[];
  aim: Aim;
  /** A class for the reading column. */
  mainClass?: string;
  children: React.ReactNode;
};

export function PageShell({ chrome, label, sibling, sections, aim, mainClass, children }: Props) {
  const ids = sections.map((s) => s.id);
  const current = useCurrentSection(ids);
  // A wide window's section list can be put away (R174), remembered for both pages.
  const narrow = useMedia(NARROW);
  const [navOff, setNavOff] = useStoredFlag("page-nav-hidden");
  const navHidden = navOff && !narrow;
  const { lang } = useLang();
  return (
    <div className="guide" id="guide-top">
      <a className="guide-skip" href="#guide-content">
        {chrome.skip}
      </a>
      <header className="guide-header">
        <div className="guide-header-inner">
          <a className="guide-brand" href={EDITOR_HREF}>
            <span className="brand-mark">
              <Cable aria-hidden size={16} />
            </span>
            Vizio
          </a>
          <span className="guide-header-label">{label}</span>
          <div className="topbar-group guide-actions">
            <a className="guide-header-link" href={sibling.href} data-sibling="">
              {sibling.label}
            </a>
            <ThemeMenu />
            <LangButton label={chrome.langSwitch} />
            <a className="guide-open" href={EDITOR_HREF} data-open-editor="">
              {chrome.openEditor}
            </a>
          </div>
        </div>
      </header>
      <div className={`guide-layout${navHidden ? " is-nav-hidden" : ""}`}>
        <SectionNav chrome={chrome} sections={sections} current={current} aim={aim} narrow={narrow} hidden={navHidden} onHidden={setNavOff} />
        <main id="guide-content" className={`guide-main${mainClass ? ` ${mainClass}` : ""}`} tabIndex={-1}>
          {children}
          <footer className="guide-footer">
            <a href={EDITOR_HREF}>{chrome.openEditor}</a>
            <a href={sibling.href}>{sibling.label}</a>
            <a href={WIRING_HREF} data-wiring-guides="">
              {WIRING[lang].label}
            </a>
            <a href="#guide-top">{chrome.backToTop}</a>
          </footer>
        </main>
      </div>
    </div>
  );
}

/** One press switches language. Like the app's, it is named in the language it switches to. */
function LangButton({ label }: { label: string }) {
  const { lang, setLang } = useLang();
  const other = lang === "en" ? "zh" : "en";
  return (
    <button
      type="button"
      className="icon-btn lang-btn"
      data-lang-btn=""
      lang={HTML_LANG[other]}
      title={useUi().topBar.language}
      onClick={() => setLang(other)}
    >
      <Languages aria-hidden size={16} />
      <span>{label}</span>
    </button>
  );
}

/** The section list: a column that stays in view, or a fold above the page in a narrow window. */
function SectionNav({
  chrome,
  sections,
  current,
  aim,
  narrow,
  hidden,
  onHidden,
}: {
  chrome: PageChrome;
  sections: { id: string; label: string }[];
  current: string;
  aim: Aim;
  narrow: boolean;
  /** Put away (a wide window only): one button stands in for the list. */
  hidden: boolean;
  onHidden(hidden: boolean): void;
}) {
  const { lang } = useLang();
  const t = STAGE[lang].pageNav;
  const fold = useRef<HTMLDetailsElement>(null);
  // Focus follows the press: to the button that undoes it.
  const toggle = useRef<HTMLButtonElement>(null);
  const pressed = useRef(false);
  useEffect(() => {
    if (pressed.current) toggle.current?.focus();
    pressed.current = false;
  }, [hidden]);
  const set = (to: boolean) => {
    pressed.current = true;
    onHidden(to);
  };
  const links = (
    <ol>
      {sections.map(({ id, label }) => (
        <li key={id}>
          <a
            href={`#${id}`}
            aria-current={current === id ? "location" : undefined}
            onClick={() => {
              aim.go(id);
              if (fold.current) fold.current.open = false;
            }}
          >
            {label}
          </a>
        </li>
      ))}
    </ol>
  );
  return (
    <nav className={`guide-nav${hidden ? " is-hidden" : ""}`} aria-label={chrome.navLabel}>
      {narrow ? (
        <details ref={fold}>
          <summary>{chrome.onThisPage}</summary>
          {links}
        </details>
      ) : hidden ? (
        <button ref={toggle} type="button" className="icon-btn guide-nav-toggle" aria-label={t.show} title={t.show} aria-expanded={false} data-nav-toggle="" onClick={() => set(false)}>
          <PanelLeftOpen aria-hidden size={18} />
        </button>
      ) : (
        <>
          <div className="guide-nav-head">
            <p className="guide-nav-title">{chrome.onThisPage}</p>
            <button ref={toggle} type="button" className="icon-btn guide-nav-toggle" aria-label={t.hide} title={t.hide} aria-expanded={true} data-nav-toggle="" onClick={() => set(true)}>
              <PanelLeftClose aria-hidden size={18} />
            </button>
          </div>
          {links}
        </>
      )}
    </nav>
  );
}
