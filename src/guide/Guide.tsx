// The user guide (guide.html): a header with the theme and language buttons
// (the app's own choices, so the editor and the guide always agree), the
// section list, and the sections. Text is in src/i18n/guide.ts; the reference
// lists are generated from the app's data in ./reference.tsx.

import { useEffect, useState } from "react";
import { GUIDE, type GuideMessages } from "../i18n/guide";
import { useLang, useUi } from "../i18n/LangProvider";
import type { UiMessages } from "../i18n/ui";
import { CONSOLE } from "../i18n/console";
import { CATALOG } from "../parts/catalog";
import { SECTION_IDS, type SectionId } from "./ids";
import { EDITOR_HREF, PageShell } from "./PageShell";
import {
  ExportReference,
  PARTS_HREF,
  PartsReference,
  plainRows,
  Rows,
  RulesReference,
  ShortcutsReference,
  ToolbarReference,
  TutorialsList,
  WarningKinds,
  WireLegend,
} from "./reference";
import { Rich } from "./Rich";
import { useAim } from "./useAim";

export { EDITOR_HREF };

export function Guide() {
  const g = GUIDE[useLang().lang];
  const ui = useUi();
  const aim = useAim();
  const sections = SECTION_IDS.map((id) => ({ id, label: g.sections[id] }));

  return (
    <PageShell chrome={g} label={g.userGuide} sibling={{ href: PARTS_HREF, label: g.partsRef }} sections={sections} aim={aim}>
      <div className="guide-intro">
        <h1>{g.title}</h1>
        <p className="guide-lede">{g.lede}</p>
        <p>{g.intro}</p>
      </div>
      {SECTION_IDS.map((id) => (
        <section key={id} id={id} className="guide-section" aria-labelledby={`${id}-title`}>
          <h2 id={`${id}-title`}>{g.sections[id]}</h2>
          <SectionBody id={id} g={g} ui={ui} onExamplesShown={aim.reaim} />
        </section>
      ))}
    </PageShell>
  );
}

type ExamplesListType = typeof import("./ExamplesList").default;

/** The examples list, once its code has loaded; nothing if it can't load (the section's text still says where to find them). */
function LazyExamples({ onShown }: { onShown(): void }) {
  const [List, setList] = useState<ExamplesListType | null>(null);
  useEffect(() => {
    let live = true;
    import("./ExamplesList").then(
      (m) => live && setList(() => m.default),
      () => {},
    );
    return () => {
      live = false;
    };
  }, []);
  return List ? <List onShown={onShown} /> : null;
}

function Para({ text }: { text: string }) {
  return (
    <p>
      <Rich text={text} />
    </p>
  );
}

function SectionBody({ id, g, ui, onExamplesShown }: { id: SectionId; g: GuideMessages; ui: UiMessages; onExamplesShown(): void }) {
  const { lang } = useLang();
  switch (id) {
    case "start-here":
      return (
        <>
          <Para text={g.start.intro} />
          <Rows rows={plainRows(g.start.rows)} />
        </>
      );
    case "first-wiring":
      return (
        <>
          <Para text={g.firstWiring.intro} />
          <ol className="guide-steps">
            {g.firstWiring.steps.map((s) => (
              <li key={s.title}>
                <h3>{s.title}</h3>
                <p>
                  <Rich text={s.text} />
                </p>
              </li>
            ))}
          </ol>
          <aside className="guide-tip">
            <h3>{g.firstWiring.tipTitle}</h3>
            <p>
              <Rich text={g.firstWiring.tip} />
            </p>
          </aside>
        </>
      );
    case "find-your-way": {
      const t = g.areas.text;
      return (
        <>
          <Para text={g.areas.intro} />
          <Rows
            rows={[
              { key: "top-bar", term: g.areas.topBar, text: t.topBar },
              { key: "library", term: ui.library.region, text: t.library },
              { key: "diagram", term: ui.diagram.region, text: t.diagram },
              { key: "warnings", term: ui.warnings.region, text: t.warnings },
              { key: "card", term: g.areas.selectionCard, text: t.card },
              { key: "panel", term: ui.panel.tabs, text: t.panel },
            ]}
          />
        </>
      );
    }
    case "toolbar":
      return (
        <>
          <Para text={g.toolbar.intro} />
          <ToolbarReference />
          <Para text={g.toolbar.narrow} />
        </>
      );
    case "parts":
      return (
        <>
          {g.parts.intro.map((t) => (
            <Para key={t} text={t} />
          ))}
          <p className="guide-note">
            {g.parts.all(CATALOG.length)} {g.parts.refIntro}{" "}
            <a href={PARTS_HREF} data-parts-reference="">
              {g.parts.refLink}
            </a>
            {g.parts.refEnd}
          </p>
          <PartsReference />
          <h3>{g.parts.ownTitle}</h3>
          {g.parts.own.map((t) => (
            <Para key={t} text={t} />
          ))}
        </>
      );
    case "wire-it": {
      const w = g.wire;
      return (
        <>
          <h3>{w.pinsTitle}</h3>
          <Para text={w.pins} />
          <Para text={w.typesIntro} />
          <WireLegend />
          <h3>{w.portsTitle}</h3>
          <Para text={w.ports} />
          <h3>{w.moveTitle}</h3>
          <Para text={w.move} />
          <h3>{w.flowTitle}</h3>
          <Para text={w.flow} />
          <h3>{w.zoomTitle}</h3>
          <Para text={w.zoom} />
        </>
      );
    }
    case "warnings": {
      const w = g.warnings;
      return (
        <>
          <Para text={w.intro} />
          <WarningKinds />
          {w.paras.map((t) => (
            <Para key={t} text={t} />
          ))}
          <h3>{w.glowTitle}</h3>
          <Para text={w.glow} />
          <h3>{w.rulesTitle}</h3>
          <Para text={w.rulesIntro} />
          <RulesReference />
        </>
      );
    }
    case "tables":
      return (
        <>
          <Para text={g.tables.intro} />
          <Rows
            rows={[
              { key: "pins", term: ui.panel.pinTable, text: g.tables.pinTable },
              { key: "parts", term: ui.panel.partsList, text: g.tables.partsList },
              { key: "power", term: ui.panel.power, text: g.tables.power },
            ]}
          />
        </>
      );
    case "console":
      return (
        <>
          <Para text={g.console.intro} />
          <blockquote className="guide-tip">
            <p>{CONSOLE[lang].simulated}</p>
          </blockquote>
          <Rows rows={plainRows(g.console.rows)} />
          <h3>{g.console.labTitle}</h3>
          <Para text={g.console.lab} />
        </>
      );
    case "examples-tutorials":
      return (
        <>
          <h3>{g.examples.examplesTitle}</h3>
          <Para text={g.examples.examplesIntro} />
          <LazyExamples onShown={onExamplesShown} />
          <h3>{g.examples.tutorialsTitle}</h3>
          <Para text={g.examples.tutorialsIntro} />
          <TutorialsList />
        </>
      );
    case "save-share-export":
      return (
        <>
          <Rows
            rows={[
              { key: "saving", term: g.save.saving, text: g.save.savingText },
              { key: "designs", term: ui.topBar.designs, text: g.save.designsText },
              { key: "share", term: ui.topBar.share, text: g.save.shareText },
            ]}
          />
          <h3>{ui.exportMenu.export}</h3>
          <Para text={g.save.exportIntro} />
          <ExportReference />
        </>
      );
    case "assistant":
      return (
        <>
          <Para text={g.assistant.intro} />
          <Rows rows={plainRows(g.assistant.rows)} />
          <Para text={g.assistant.note} />
        </>
      );
    case "present-record":
      return (
        <>
          <Para text={g.present.intro} />
          <Rows rows={plainRows(g.present.rows)} />
          <Para text={g.present.note} />
        </>
      );
    case "appearance":
      return (
        <>
          {g.appearance.paras.map((t) => (
            <Para key={t} text={t} />
          ))}
        </>
      );
    case "keyboard":
      return (
        <>
          <Para text={g.keyboard.intro} />
          <ShortcutsReference shortcuts={g.keyboard.shortcuts} />
        </>
      );
    case "questions":
      return (
        <div className="guide-faq">
          {g.questions.map((q) => (
            <details key={q.q}>
              <summary>
                <h3>{q.q}</h3>
              </summary>
              <p>
                <Rich text={q.a} />
              </p>
            </details>
          ))}
        </div>
      );
  }
}
