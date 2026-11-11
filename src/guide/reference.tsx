// The guide's reference lists, generated from the app's own data so they can't
// drift from it: the top bar's controls (their icons as the top bar draws them,
// their names from the app's messages), every catalog part with its glyph, the
// wire types in their real colours, the twelve rules, the Export menu, the
// examples and the tutorials. Only the descriptions come from src/i18n/guide.ts.

import {
  Bot,
  CircleQuestionMark,
  Download,
  Ellipsis,
  FolderOpen,
  Languages,
  LayoutGrid,
  Maximize,
  Monitor,
  Moon,
  PanelLeft,
  Redo2,
  Share2,
  SquareTerminal,
  Sun,
  Undo2,
  Waves,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from "lucide-react";
import { RULE_ORDER } from "../checks/types";
import { GUIDE, type ExportItem, type GuideRow, type GuideShortcut } from "../i18n/guide";
import { useLang, useUi } from "../i18n/LangProvider";
import { categoryLabel, partText } from "../i18n/partText";
import { tutorialListText } from "../i18n/tutorial";
import type { UiMessages } from "../i18n/ui";
import { CATALOG } from "../parts/catalog";
import type { WireType } from "../tables/pinTable";
import { TUTORIALS } from "../tutorial/defs";
import { CATEGORY_ORDER } from "../ui/Library";
import { paletteFor } from "../ui/palette";
import { ICON_STROKE, IconShapes, partLook } from "../ui/partLook";
import { useTheme } from "../ui/ThemeProvider";
import { RULE_KIND, TOOL_IDS, type ToolId } from "./ids";
import { Rich } from "./Rich";

const g = () => GUIDE[useLang().lang];

/** "term | description" rows. */
export function Rows({ rows, className }: { rows: { term: React.ReactNode; text: string; key?: string }[]; className?: string }) {
  return (
    <dl className={`guide-rows${className ? ` ${className}` : ""}`}>
      {rows.map((r, i) => (
        <div key={r.key ?? i} data-row={r.key}>
          <dt>{typeof r.term === "string" ? <Rich text={r.term} /> : r.term}</dt>
          <dd>
            <Rich text={r.text} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

export const plainRows = (rows: GuideRow[]) => rows.map((r) => ({ term: r.term, text: r.text }));

// ---- The top bar

const THEME_ICON = { light: Sun, dark: Moon, system: Monitor } as const;

/** Each control's icon, as the top bar draws it, and its name, as the app labels it. */
const TOOLS: Record<ToolId, { icon: LucideIcon | "zoom" | "theme"; name(ui: UiMessages): string }> = {
  undo: { icon: Undo2, name: (ui) => ui.topBar.undo },
  redo: { icon: Redo2, name: (ui) => ui.topBar.redo },
  zoomOut: { icon: ZoomOut, name: (ui) => ui.topBar.zoomOut },
  zoomLevel: { icon: "zoom", name: (ui) => ui.topBar.resetZoomTitle },
  zoomIn: { icon: ZoomIn, name: (ui) => ui.topBar.zoomIn },
  showFlow: { icon: Waves, name: (ui) => ui.topBar.showFlow },
  fit: { icon: Maximize, name: (ui) => ui.topBar.fit },
  designs: { icon: FolderOpen, name: (ui) => ui.topBar.designs },
  examples: { icon: LayoutGrid, name: (ui) => ui.topBar.examples },
  share: { icon: Share2, name: (ui) => ui.topBar.share },
  console: { icon: SquareTerminal, name: (ui) => ui.topBar.console },
  assistant: { icon: Bot, name: (ui) => ui.topBar.assistant },
  tutorial: { icon: CircleQuestionMark, name: (ui) => ui.topBar.tutorial },
  theme: { icon: "theme", name: (ui) => ui.topBar.theme },
  language: { icon: Languages, name: (ui) => ui.topBar.language },
  export: { icon: Download, name: (ui) => ui.exportMenu.export },
  parts: { icon: PanelLeft, name: (ui) => ui.topBar.parts },
  more: { icon: Ellipsis, name: (ui) => ui.topBar.more },
};

function ToolIcon({ id }: { id: ToolId }) {
  const { choice } = useTheme();
  const icon = TOOLS[id].icon;
  if (icon === "zoom") return <span className="guide-tool-icon guide-tool-text" aria-hidden="true">100%</span>;
  const Icon = icon === "theme" ? THEME_ICON[choice] : icon;
  return (
    <span className="guide-tool-icon" aria-hidden="true">
      <Icon size={16} />
    </span>
  );
}

export function ToolbarReference() {
  const ui = useUi();
  const t = g().toolbar.tools;
  return (
    <Rows
      className="guide-ref"
      rows={TOOL_IDS.map((id) => ({
        key: id,
        term: (
          <>
            <ToolIcon id={id} />
            <span>{TOOLS[id].name(ui)}</span>
          </>
        ),
        text: t[id],
      }))}
    />
  );
}

// ---- Parts

/** A part's glyph on its kind's tint, as the parts library draws it. */
export function PartGlyph({ type }: { type: string }) {
  const look = partLook(type, paletteFor(useTheme().theme));
  return (
    <span className="item-icon" style={{ "--tint": look.tint } as React.CSSProperties} aria-hidden="true">
      <svg data-part-icon="" viewBox="0 0 24 24" width={20} height={20} stroke={look.color} {...ICON_STROKE}>
        <IconShapes icon={look.icon} />
      </svg>
    </span>
  );
}

export function PartsReference() {
  const { lang } = useLang();
  const t = g().parts;
  return (
    <>
      {CATEGORY_ORDER.map((category) => {
        const parts = CATALOG.filter((p) => p.category === category);
        if (!parts.length) return null;
        const id = `parts-${category.toLowerCase()}`;
        return (
          <div key={category} className="guide-category" data-category={category}>
            <h3 id={id}>
              {categoryLabel(lang, category)} <span className="guide-count">{t.count(parts.length)}</span>
            </h3>
            <ul className="guide-items" aria-labelledby={id}>
              {parts.map((p) => (
                <li key={p.id} data-part-type={p.id}>
                  <PartGlyph type={p.id} />
                  <div className="guide-item-text">
                    <span className="guide-item-name">{p.name}</span>
                    <span className="guide-item-desc">{partText(lang, p.id).description}</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </>
  );
}

// ---- Wires

const WIRE_TYPES: WireType[] = ["power", "ground", "signal"];

function WireSample({ type }: { type: WireType }) {
  const s = paletteFor(useTheme().theme).wire[type];
  return (
    <svg className="guide-wire" width="44" height="10" viewBox="0 0 44 10" aria-hidden="true" focusable="false">
      <line x1="2" y1="5" x2="42" y2="5" stroke={s.color} strokeWidth="2.5" strokeDasharray={s.dash} />
    </svg>
  );
}

export function WireLegend() {
  const ui = useUi();
  const t = g().wire.types;
  return (
    <Rows
      className="guide-ref"
      rows={WIRE_TYPES.map((type) => ({
        key: type,
        term: (
          <>
            <WireSample type={type} />
            <span>{ui.card.wireTitle[type]}</span>
          </>
        ),
        text: t[type],
      }))}
    />
  );
}

// ---- Warnings

/** The badge as the diagram shows it, in each of its three states. */
export function WarningKinds() {
  const ui = useUi();
  const w = g().warnings;
  const badge = (cls: string, text: string, mark = false) => (
    <span className={`warn-badge guide-badge ${cls}`}>
      {mark && <span aria-hidden="true">⚠ </span>}
      {text}
    </span>
  );
  return (
    <Rows
      className="guide-ref"
      rows={[
        { key: "problem", term: <>{badge("is-problem", ui.warnings.badge(1, 0), true)}</>, text: w.problemText },
        { key: "todo", term: <>{badge("is-todo", ui.warnings.badge(0, 1))}</>, text: w.todoText },
      ]}
    />
  );
}

export function RulesReference() {
  const w = g().warnings;
  return (
    <dl className="guide-rows guide-rules">
      {RULE_ORDER.map((id) => (
        <div key={id} data-rule={id}>
          <dt>
            <span>{w.rules[id].name}</span>
            <span className={`guide-tag is-${RULE_KIND[id]}`}>{w.kind[RULE_KIND[id]]}</span>
          </dt>
          <dd>{w.rules[id].what}</dd>
        </div>
      ))}
    </dl>
  );
}

// ---- Export and tutorials (the examples are in ./ExamplesList, loaded after the page)

const EXPORT_ITEMS: ExportItem[] = ["partsList", "pinTable", "diagramPng", "diagramSvg", "summary", "backup", "pinSetup"];

export function ExportReference() {
  const ui = useUi();
  const t = g().save.exportItems;
  return <Rows rows={EXPORT_ITEMS.map((item) => ({ key: item, term: ui.exportMenu[item], text: t[item] }))} />;
}

export function TutorialsList() {
  const { lang } = useLang();
  return (
    <ol className="guide-tutorials">
      {TUTORIALS.map((t) => {
        const text = tutorialListText(lang, t.id);
        return (
          <li key={t.id} data-tutorial={t.id}>
            <span className="guide-item-name">{text.title}</span>
            <span className="guide-item-desc">{text.oneLine}</span>
          </li>
        );
      })}
    </ol>
  );
}

// ---- Keys

export function Keys({ keys }: { keys: string[][] }) {
  return (
    <span className="guide-keys">
      {keys.map((combo, i) => (
        <span key={i} className="guide-combo">
          {combo.map((key, j) => (
            <kbd key={j}>{key}</kbd>
          ))}
        </span>
      ))}
    </span>
  );
}

export function ShortcutsReference({ shortcuts }: { shortcuts: GuideShortcut[] }) {
  return <Rows className="guide-shortcuts" rows={shortcuts.map((s) => ({ term: <Keys keys={s.keys} />, text: s.text }))} />;
}
