import { ChevronDown, Download, Layers, PanelLeftClose, Search, Pencil, Plus, Upload, Users, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { CUSTOM_PARTS } from "../i18n/customParts";
import { PART_CARD } from "../i18n/partCard";
import { COMMUNITY } from "../i18n/community";
import { STAGE } from "../i18n/stage";
import { COMMUNITY_PARTS } from "../parts/community";
import { CommunityPartsDialog } from "./CommunityPartsDialog";
import { useLang, useUi } from "../i18n/LangProvider";
import { categoryLabel, partText } from "../i18n/partText";
import { CATALOG, searchParts } from "../parts/catalog";
import { customPartDef, type CustomPartSpec } from "../parts/custom";
import { customPartsVersion, libraryCustomParts, subscribeCustomParts } from "../parts/customRegistry";
import type { Category, PartDef } from "../parts/types";
import { useCustomPartActions } from "./customPartsContext";
import { paletteFor } from "./palette";
import { ICON_STROKE, IconShapes, partLook } from "./partLook";
import { partPreview } from "./partPreview";
import { useTheme } from "./ThemeProvider";

export const CATEGORY_ORDER: Category[] = ["Boards", "Motors", "Drivers", "Sensors", "Displays", "Power", "Helpers"];

type Props = {
  open: boolean;
  onClose(): void;
  onAdd(type: string): void;
  /** Why parts can't be added right now (a shared design); disables the add buttons. */
  disabledReason?: string;
  /** The open design's own parts: those not in this device's library are listed too. */
  designParts?: readonly CustomPartSpec[];
  /** A wide window's sidebar is hidden (R174): out of view, the tab order and the accessibility tree. */
  collapsed?: boolean;
  /** Hides the sidebar; the title row's button for it shows only in a wide window. */
  onCollapse?(): void;
};

/** The maker's own parts to list: the library's, then the open design's that the library lacks. */
function ownParts(library: readonly CustomPartSpec[], design: readonly CustomPartSpec[]): { spec: CustomPartSpec; inLibrary: boolean }[] {
  const ids = new Set(library.map((s) => s.id));
  // The design's copy is the one its parts use, so it is the one shown and edited.
  const byId = new Map(design.map((s) => [s.id, s]));
  return [
    ...library.map((s) => ({ spec: byId.get(s.id) ?? s, inLibrary: true })),
    ...design.filter((s) => !ids.has(s.id)).map((spec) => ({ spec, inLibrary: false })),
  ];
}

export function Library({ open, onClose, onAdd, disabledReason, designParts, collapsed, onCollapse }: Props) {
  const { lang } = useLang();
  const ui = useUi();
  const own = CUSTOM_PARTS[lang].library;
  const file = PART_CARD[lang].file;
  const palette = paletteFor(useTheme().theme);
  const actions = useCustomPartActions();
  const listId = useId();
  const picker = useRef<HTMLInputElement>(null);
  // The community parts dialog, and the button focus returns to when it closes.
  const [community, setCommunity] = useState(false);
  const communityBtn = useRef<HTMLButtonElement>(null);
  useSyncExternalStore(subscribeCustomParts, customPartsVersion);
  const library = libraryCustomParts();
  const [folded, setFolded] = useState<Partial<Record<Category, boolean>>>({});
  const [query, setQuery] = useState("");
  const searching = !!query.trim();
  const search = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // Opening the drawer puts the maker in its search box, with a mouse. On a
  // touch screen that would raise the keyboard over the parts list, so focus
  // goes to the drawer's heading instead (backlog ruling R15).
  useEffect(() => {
    if (!open) return;
    if (window.matchMedia?.("(pointer: fine)").matches) search.current?.focus();
    else heading.current?.focus();
  }, [open]);
  const groups = useMemo(() => {
    const parts: PartDef[] = query.trim() ? searchParts(query, lang) : CATALOG;
    return CATEGORY_ORDER.map((c) => ({ category: c, parts: parts.filter((p) => p.category === c) })).filter(
      (g) => g.parts.length,
    );
  }, [query, lang]);
  // Searched by name and description, every word, as the catalog is.
  const mine = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return ownParts(library, designParts ?? []).filter(({ spec }) => {
      const hay = `${spec.name} ${spec.description ?? ""}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [query, library, designParts]);

  return (
    <aside
      className={`library${open ? " is-open" : ""}`}
      aria-label={ui.library.region}
      inert={collapsed || undefined}
      onKeyDown={(e) => {
        if (!open || e.key !== "Escape") return;
        e.preventDefault(); // handled: the diagram leaves a waiting wire alone
        onClose();
      }}
    >
      <div className="library-title">
        <Layers aria-hidden size={19} />
        <h2 ref={heading} tabIndex={-1}>{ui.library.region}</h2>
        {onCollapse && (
          <button
            type="button"
            className="icon-btn library-collapse"
            aria-label={STAGE[lang].library.hide}
            title={STAGE[lang].library.hide}
            data-library-collapse=""
            onClick={onCollapse}
          >
            <PanelLeftClose aria-hidden size={18} />
          </button>
        )}
        <button type="button" className="icon-btn library-close" aria-label={ui.library.close} onClick={onClose}>
          <X aria-hidden size={18} />
        </button>
      </div>
      <div className="library-head">
        <Search className="library-search-icon" aria-hidden size={16} />
        <input
          ref={search}
          type="search"
          className="library-search"
          aria-label={ui.library.search}
          placeholder={ui.library.search}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="library-list">
        {groups.length === 0 && mine.length === 0 && (
          <div className="library-nomatch">
            <p className="empty">{ui.library.noMatch(query)}</p>
            {/* Nothing matches: the module may be one Vizio doesn't have, so offer to describe it. */}
            {actions && query.trim() && (
              <button type="button" className="icon-btn library-make" data-make-named="" onClick={() => actions.make(query)}>
                <Plus aria-hidden size={16} />
                {file.makeNamed(query.trim())}
              </button>
            )}
          </div>
        )}
        {groups.map((g) => (
          <section key={g.category} data-category={g.category} style={{ "--cat": palette.kind[g.category].color } as React.CSSProperties}>
            <h2>
              <button
                type="button"
                className="category-toggle"
                aria-controls={`${listId}-${g.category}`}
                aria-expanded={searching || !folded[g.category]}
                disabled={searching}
                onClick={() => setFolded((prev) => ({ ...prev, [g.category]: !prev[g.category] }))}
              >
                {categoryLabel(lang, g.category)}
                <span className="category-count" aria-hidden>{g.parts.length}</span>
                <ChevronDown size={14} aria-hidden />
              </button>
            </h2>
            <ul id={`${listId}-${g.category}`} hidden={!searching && folded[g.category]}>
              {g.parts.map((p) => (
                <li key={p.id}>
                  <LibraryTile part={p} disabledReason={disabledReason} onAdd={onAdd} />
                </li>
              ))}
            </ul>
          </section>
        ))}
        {/* After the catalog: the maker's own parts, and the way to make one (not for a shared design). */}
        {(mine.length > 0 || actions) && (
          <section className="library-own" data-own-parts="">
            <h2>{own.group}</h2>
            {mine.length === 0 && !query.trim() && <p className="library-own-hint">{own.hint}</p>}
            {mine.length > 0 && (
              <ul>
                {mine.map(({ spec, inLibrary }) => (
                  <li key={spec.id} className="library-own-row">
                    <LibraryTile part={customPartDef(spec)} disabledReason={disabledReason} onAdd={onAdd} note={inLibrary ? undefined : own.inDesignOnly} />
                    {actions && (
                      <button
                        type="button"
                        className="icon-btn library-edit"
                        aria-label={own.edit(spec.name)}
                        title={own.edit(spec.name)}
                        data-edit-part={spec.id}
                        onClick={() => actions.edit(spec.id)}
                      >
                        <Pencil aria-hidden size={16} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {actions && (
              <div className="library-own-actions">
                <button type="button" className="icon-btn library-make" data-make-part="" onClick={() => actions.make()}>
                  <Plus aria-hidden size={16} />
                  {own.make}
                </button>
                <button type="button" className="icon-btn" data-import-parts="" onClick={() => picker.current?.click()}>
                  <Upload aria-hidden size={16} />
                  {file.import}
                </button>
                <button type="button" className="icon-btn" data-community-parts="" ref={communityBtn} onClick={() => setCommunity(true)}>
                  <Users aria-hidden size={16} />
                  {COMMUNITY[lang].title}
                </button>
                {library.length > 0 && (
                  <button type="button" className="icon-btn" data-export-parts="" onClick={actions.exportParts}>
                    <Download aria-hidden size={16} />
                    {file.export}
                  </button>
                )}
                <input
                  ref={picker}
                  type="file"
                  accept=".json,application/json"
                  hidden
                  data-parts-file=""
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = ""; // the same file can be picked again
                    if (f) actions.importParts(f);
                  }}
                />
              </div>
            )}
          </section>
        )}
      </div>
      {actions && (
        <CommunityPartsDialog
          open={community}
          parts={COMMUNITY_PARTS}
          have={new Set(library.map((spec) => spec.id))}
          onAdd={actions.addShared}
          onClose={() => {
            setCommunity(false);
            communityBtn.current?.focus();
          }}
        />
      )}
    </aside>
  );
}

/** Built-in parts have catalog illustrations. Custom parts use their maker’s chosen glyph. */
function LibraryTile({ part, disabledReason, onAdd, note }: { part: PartDef; disabledReason?: string; onAdd(type: string): void; note?: string }) {
  const { lang } = useLang();
  const look = partLook(part.id, paletteFor(useTheme().theme));
  const preview = partPreview(part.id);
  return (
    <button
      type="button"
      className="library-item"
      data-part-type={part.id}
      disabled={!!disabledReason}
      title={disabledReason ?? (partText(lang, part.id).description || undefined)}
      style={{ "--tint": look.tint, "--ink": look.color } as React.CSSProperties}
      onClick={() => onAdd(part.id)}
    >
      {preview ? (
        <img className="library-preview" src={preview} loading="lazy" alt="" draggable={false} />
      ) : (
        <span className="item-icon">
          <svg data-part-icon="" aria-hidden="true" viewBox="0 0 24 24" width={20} height={20} stroke={look.color} {...ICON_STROKE}>
            <IconShapes icon={look.icon} />
          </svg>
        </span>
      )}
      <span className="item-name">
        {part.name}
        {note && <small className="item-note">{note}</small>}
      </span>
    </button>
  );
}
