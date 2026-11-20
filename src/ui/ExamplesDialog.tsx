// The Examples gallery: every ready-made project, each with its board, what
// it does and the parts it uses. Opening one saves a fresh copy and opens
// it, so the example itself is never changed. It has its own top-bar button
// (and its own row in More on a phone), apart from the maker's own designs.

import { Search, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import type { ErrorCode, ErrorParams } from "../design/errors";
import type { Design } from "../design/types";
import { EXAMPLES, type ExampleDef } from "../examples";
import { errorText } from "../i18n/errors";
import { exampleText } from "../i18n/examples";
import { useLang, useUi } from "../i18n/LangProvider";
import { getPart } from "../parts/catalog";
import { storeFor, type Store } from "../storage/store";
import { DialogHead } from "./DialogHead";
import { PartThumbnail } from "./PartThumbnail";
import { OPEN_ANYWAY, refusalCode, refusalMessage, type LoadResult } from "./useDesign";
import { useModalDialog } from "./useModalDialog";

type Props = {
  /** Where the copy is saved (this device's storage when left out). */
  store?: Store;
  open: boolean;
  /**
   * Opens a design in the editor. Refused while the open design's edits exist
   * nowhere else, unless `dropEdits` (the maker chose to drop them).
   */
  onOpenDesign(d: Design, discardPending?: boolean, dropEdits?: boolean): LoadResult;
  onClose(): void;
};

export function ExamplesDialog(p: Props) {
  const { lang } = useLang();
  const ui = useUi();
  const t = ui.designs;
  const store = useMemo(() => p.store ?? storeFor(), [p.store]);
  const ref = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<{ text: string; code?: ErrorCode; params?: ErrorParams } | null>(null);
  // An open the editor refused, waiting for the maker to drop the edits or not.
  const [refused, setRefused] = useState<{ d: Design; reason: "unsaved" | "conflict" } | null>(null);

  const close = useModalDialog(ref, p.open, p.onClose, () => {
    setQuery("");
    setError(null);
    setRefused(null);
  });

  // Build the part lists once per opening or language change, independent of typing.
  const gallery = useMemo(() => {
    if (!p.open) return [];
    return EXAMPLES.map((ex) => {
      const text = exampleText(lang, ex.id);
      const board = getPart(ex.board)?.name ?? ex.board;
      const types = [...new Set(ex.build(lang).parts.map((part) => part.type))];
      const parts = types.filter((type) => type !== ex.board).map((type) => ({ type, name: getPart(type)?.name ?? type }));
      const searchable = [text.title, text.blurb, board, ...parts.map((part) => part.name)].join(" ").normalize("NFKC").toLowerCase();
      return { ex, text, board, parts, searchable };
    });
  }, [p.open, lang]);
  const words = query.normalize("NFKC").toLowerCase().split(/\s+/).filter(Boolean);
  const matches = gallery.filter(({ searchable }) => words.every((word) => searchable.includes(word)));

  const changeSearch = (value: string) => {
    setQuery(value);
    setError(null);
    setRefused(null);
  };

  const openExample = (ex: ExampleDef) => {
    const d = ex.build(lang);
    const saved = store.saveDesign(d);
    if (!saved.ok) {
      setError({ text: saved.message, code: saved.code });
      return;
    }
    setError(null);
    const r = p.onOpenDesign(d, false);
    if (!r.ok) {
      // The dialog stays, with the reason; the copy made just for this open isn't left behind.
      store.deleteDesign(d.id);
      setRefused({ d, reason: r.reason });
      return;
    }
    setRefused(null);
    close();
  };

  /** The maker chose to drop the open design's edits and open the example. */
  const openAnyway = () => {
    if (!refused) return;
    const { d } = refused;
    setRefused(null);
    const saved = store.saveDesign(d);
    if (!saved.ok) {
      setError({ text: saved.message, code: saved.code });
      return;
    }
    if (p.onOpenDesign(d, false, true).ok) close();
  };

  return (
    <dialog ref={ref} className="designs-dialog examples-dialog" aria-labelledby="examples-title" onClose={p.onClose}>
      <DialogHead id="examples-title" title={t.examples} closeLabel={t.close} onClose={close} />
      <p className="example-hint">{t.examplesHint}</p>
      <div className="example-search">
        <Search aria-hidden size={16} />
        <input
          type="search"
          ref={search}
          aria-label={ui.examples.search}
          placeholder={ui.examples.search}
          value={query}
          onChange={(e) => changeSearch(e.target.value)}
        />
        {query && (
          <button
            type="button"
            className="icon-btn"
            aria-label={ui.examples.clear}
            title={ui.examples.clear}
            onClick={() => {
              changeSearch("");
              search.current?.focus();
            }}
          >
            <X aria-hidden size={16} />
          </button>
        )}
      </div>
      <p className="example-count" role="status">
        {matches.length ? ui.examples.count(matches.length, EXAMPLES.length) : ui.examples.noMatches}
      </p>
      {error && (
        <p role="alert" className="dialog-error">
          {errorText(lang, error.code, error.params, error.text)}
        </p>
      )}
      {refused && (
        <div role="alert" className="dialog-error">
          <p>{errorText(lang, refusalCode(refused.reason), undefined, refusalMessage(refused.reason))}</p>
          <button type="button" className="icon-btn" onClick={openAnyway}>
            {errorText(lang, "open-anyway", undefined, OPEN_ANYWAY)}
          </button>
        </div>
      )}
      <ul className="example-gallery">
        {matches.map(({ ex, text, board, parts }) => (
          <li key={ex.id} data-example={ex.id}>
            <div className="example-head">
              <PartThumbnail type={ex.board} />
              <div className="example-text">
                <span className="example-title">{text.title}</span>
                <small className="example-board">{board}</small>
              </div>
            </div>
            <p className="example-blurb">{text.blurb}</p>
            <div className="example-foot">
              {/* The parts it uses, by their glyphs; each one's name is its tooltip and its accessible name. */}
              <ul className="example-parts" aria-label={ui.examples.uses}>
                {parts.map(({ type, name }) => (
                  <li key={type} title={name}>
                    <PartThumbnail type={type} />
                    <span className="sr-only">{name}</span>
                  </li>
                ))}
              </ul>
              <button type="button" className="icon-btn" data-action="open-example" aria-label={t.openExample(text.title)} onClick={() => openExample(ex)}>
                {t.openBtn}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </dialog>
  );
}
