// The community parts dialog, opened from the library's "Your parts" group:
// the parts in the repository's registry (src/parts/community.ts), each with
// who shared it and the documents its figures were read from. "Add to your
// parts" copies a part's spec into the maker's own parts; nothing here places
// a part or changes the open design.

import { useRef } from "react";
import { COMMUNITY } from "../i18n/community";
import { useLang } from "../i18n/LangProvider";
import { categoryLabel } from "../i18n/partText";
import type { CommunityPart } from "../parts/community";
import type { CustomPartSpec } from "../parts/custom";
import { DialogHead } from "./DialogHead";
import { useModalDialog } from "./useModalDialog";

/** Where the instructions for sharing a part are. */
export const CONTRIBUTE_HREF = "https://github.com/HenryCooper86/Vizio/blob/main/CONTRIBUTING.md#contributing-a-part";

type Props = {
  open: boolean;
  parts: readonly CommunityPart[];
  /** Ids of the parts already in the maker's own parts. */
  have: ReadonlySet<string>;
  onAdd(spec: CustomPartSpec): void;
  onClose(): void;
};

export function CommunityPartsDialog({ open, parts, have, onAdd, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const { lang } = useLang();
  const t = COMMUNITY[lang];
  const close = useModalDialog(ref, open, onClose);
  return (
    <dialog ref={ref} className="designs-dialog community-dialog" aria-labelledby="community-title" onClose={onClose}>
      <DialogHead id="community-title" title={t.title} closeLabel={t.close} onClose={close} />
      <p className="community-intro">{t.intro}</p>
      {parts.length === 0 ? (
        <p className="community-empty" data-community-empty="">
          {t.empty}
        </p>
      ) : (
        <ul className="community-list">
          {parts.map(({ part, by, sources }) => (
            <li key={part.id} data-community-part={part.id}>
              <div className="community-text">
                <h3>{part.name}</h3>
                <p className="community-meta">
                  {categoryLabel(lang, part.category)}
                  <span aria-hidden> / </span>
                  {t.by(by)}
                </p>
                {part.description && <p>{part.description}</p>}
                <p className="community-pins">{t.pins(part.pins.map((pin) => pin.label))}</p>
                <p className="community-sources">
                  {t.sources}{" "}
                  {sources.map((href, i) => (
                    <a key={href} href={href} target="_blank" rel="noopener noreferrer" aria-label={t.source(i + 1, part.name)}>
                      [{i + 1}]
                    </a>
                  ))}
                </p>
              </div>
              {have.has(part.id) ? (
                <span className="community-have">{t.have}</span>
              ) : (
                <button type="button" className="icon-btn" data-add-community={part.id} onClick={() => onAdd(part)}>
                  {t.add}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="community-contribute">
        <a href={CONTRIBUTE_HREF} target="_blank" rel="noopener noreferrer">
          {t.contribute}
        </a>
      </p>
    </dialog>
  );
}
