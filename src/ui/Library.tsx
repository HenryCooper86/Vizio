import { X } from "lucide-react";
import { useMemo, useState } from "react";
import { CATALOG, searchParts } from "../parts/catalog";
import type { Category, PartDef } from "../parts/types";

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
  const groups = useMemo(() => {
    const parts: PartDef[] = query.trim() ? searchParts(query) : CATALOG;
    return CATEGORY_ORDER.map((c) => ({ category: c, parts: parts.filter((p) => p.category === c) })).filter(
      (g) => g.parts.length,
    );
  }, [query]);

  return (
    <aside className={`library${open ? " is-open" : ""}`} aria-label="Parts library">
      <div className="library-head">
        <input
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
            <h3>{g.category}</h3>
            <ul>
              {g.parts.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className="library-item"
                    disabled={!!disabledReason}
                    title={disabledReason}
                    onClick={() => onAdd(p.id)}
                  >
                    <span className="item-name">{p.name}</span>
                    <span className="item-sub">{p.description}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </aside>
  );
}
