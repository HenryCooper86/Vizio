import { X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLang, useUi } from "../i18n/LangProvider";
import { categoryLabel, partText } from "../i18n/partText";
import { CATALOG, searchParts } from "../parts/catalog";
import type { Category, PartDef } from "../parts/types";
import { paletteFor } from "./palette";
import { ICON_STROKE, IconShapes, partLook } from "./partLook";
import { useTheme } from "./ThemeProvider";

export const CATEGORY_ORDER: Category[] = ["Boards", "Motors", "Drivers", "Sensors", "Power", "Helpers"];

type Props = {
  open: boolean;
  onClose(): void;
  onAdd(type: string): void;
  /** Why parts can't be added right now (a shared design); disables the add buttons. */
  disabledReason?: string;
};

export function Library({ open, onClose, onAdd, disabledReason }: Props) {
  const { lang } = useLang();
  const ui = useUi();
  const [query, setQuery] = useState("");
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

  return (
    <aside
      className={`library${open ? " is-open" : ""}`}
      aria-label={ui.library.region}
      onKeyDown={(e) => {
        if (!open || e.key !== "Escape") return;
        e.preventDefault(); // handled: the diagram leaves a waiting wire alone
        onClose();
      }}
    >
      <h2 ref={heading} className="sr-only" tabIndex={-1}>
        {ui.library.region}
      </h2>
      <div className="library-head">
        <input
          ref={search}
          type="search"
          className="library-search"
          aria-label={ui.library.search}
          placeholder={ui.library.search}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="button" className="icon-btn library-close" aria-label={ui.library.close} onClick={onClose}>
          <X aria-hidden size={18} />
        </button>
      </div>
      <div className="library-list">
        {groups.length === 0 && <p className="empty">{ui.library.noMatch(query)}</p>}
        {groups.map((g) => (
          <section key={g.category}>
            <h2>{categoryLabel(lang, g.category)}</h2>
            <ul>
              {g.parts.map((p) => (
                <li key={p.id}>
                  <LibraryTile part={p} disabledReason={disabledReason} onAdd={onAdd} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </aside>
  );
}

/** One part as a tile: its icon on its kind's tint, then its name. The description is the tooltip. */
function LibraryTile({ part, disabledReason, onAdd }: { part: PartDef; disabledReason?: string; onAdd(type: string): void }) {
  const { lang } = useLang();
  const look = partLook(part.id, paletteFor(useTheme().theme));
  return (
    <button
      type="button"
      className="library-item"
      data-part-type={part.id}
      disabled={!!disabledReason}
      title={disabledReason ?? partText(lang, part.id).description}
      style={{ "--tint": look.tint, "--ink": look.color } as React.CSSProperties}
      onClick={() => onAdd(part.id)}
    >
      <span className="item-icon">
        <svg data-part-icon="" aria-hidden="true" viewBox="0 0 24 24" width={20} height={20} stroke={look.color} {...ICON_STROKE}>
          <IconShapes icon={look.icon} />
        </svg>
      </span>
      <span className="item-name">{part.name}</span>
    </button>
  );
}
