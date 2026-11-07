import { X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { CATALOG, searchParts } from "../parts/catalog";
import type { Category, PartDef } from "../parts/types";
import { ICON_STROKE, IconShapes, partLook } from "./partLook";

export const CATEGORY_ORDER: Category[] = ["Boards", "Motors", "Drivers", "Sensors", "Power", "Helpers"];

type Props = {
  open: boolean;
  onClose(): void;
  onAdd(type: string): void;
  /** Why parts can't be added right now (a shared design); disables the add buttons. */
  disabledReason?: string;
};

export function Library({ open, onClose, onAdd, disabledReason }: Props) {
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
    const parts: PartDef[] = query.trim() ? searchParts(query) : CATALOG;
    return CATEGORY_ORDER.map((c) => ({ category: c, parts: parts.filter((p) => p.category === c) })).filter(
      (g) => g.parts.length,
    );
  }, [query]);

  return (
    <aside
      className={`library${open ? " is-open" : ""}`}
      aria-label="Parts library"
      onKeyDown={(e) => {
        if (!open || e.key !== "Escape") return;
        e.preventDefault(); // handled: the diagram leaves a waiting wire alone
        onClose();
      }}
    >
      <h2 ref={heading} className="sr-only" tabIndex={-1}>
        Parts library
      </h2>
      <div className="library-head">
        <input
          ref={search}
          type="search"
          className="library-search"
          aria-label="Search parts"
          placeholder="Search parts"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="button" className="icon-btn library-close" aria-label="Close parts" onClick={onClose}>
          <X aria-hidden size={18} />
        </button>
      </div>
      <div className="library-list">
        {groups.length === 0 && <p className="empty">No parts match “{query}”.</p>}
        {groups.map((g) => (
          <section key={g.category}>
            <h2>{g.category}</h2>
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
  const look = partLook(part.id);
  return (
    <button
      type="button"
      className="library-item"
      data-part-type={part.id}
      disabled={!!disabledReason}
      title={disabledReason ?? part.description}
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
