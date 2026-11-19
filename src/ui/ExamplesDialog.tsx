// The Examples gallery: every ready-made project, each with its board, what
// it does and the parts it uses. Opening one saves a fresh copy and opens
// it, so the example itself is never changed. It has its own top-bar button
// (and its own row in More on a phone), apart from the maker's own designs.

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
  const [error, setError] = useState<{ text: string; code?: ErrorCode; params?: ErrorParams } | null>(null);
  // An open the editor refused, waiting for the maker to drop the edits or not.
  const [refused, setRefused] = useState<{ d: Design; reason: "unsaved" | "conflict" } | null>(null);

  const close = useModalDialog(ref, p.open, p.onClose, () => {
    setError(null);
    setRefused(null);
  });

  // What each example is made of, besides its board: one glyph per part type, in the design's order.
  const others = useMemo(() => {
    const out = new Map<string, string[]>();
    if (!p.open) return out;
    for (const ex of EXAMPLES) {
      const types = [...new Set(ex.build(lang).parts.map((x) => x.type))].filter((x) => x !== ex.board);
      out.set(ex.id, types);
    }
    return out;
  }, [p.open, lang]);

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
        {EXAMPLES.map((ex) => {
          const text = exampleText(lang, ex.id);
          const parts = others.get(ex.id) ?? [];
          return (
            <li key={ex.id} data-example={ex.id}>
              <div className="example-head">
                <PartThumbnail type={ex.board} />
                <div className="example-text">
                  <span className="example-title">{text.title}</span>
                  <small className="example-board">{getPart(ex.board)?.name ?? ex.board}</small>
                </div>
              </div>
              <p className="example-blurb">{text.blurb}</p>
              <div className="example-foot">
                {/* The parts it uses, by their glyphs; each one's name is its tooltip and its accessible name. */}
                <ul className="example-parts" aria-label={ui.examples.uses}>
                  {parts.map((type) => (
                    <li key={type} title={getPart(type)?.name ?? type}>
                      <PartThumbnail type={type} />
                      <span className="sr-only">{getPart(type)?.name ?? type}</span>
                    </li>
                  ))}
                </ul>
                <button type="button" className="icon-btn" data-action="open-example" aria-label={t.openExample(text.title)} onClick={() => openExample(ex)}>
                  {t.openBtn}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </dialog>
  );
}
