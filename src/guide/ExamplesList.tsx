// The example projects, from the app's own list (src/examples), each with its
// board's glyph. Loaded after the rest of the guide: the examples' builders
// bring the design code and its schema with them, which the guide's first
// paint doesn't need.

import { useEffect } from "react";
import { EXAMPLES } from "../examples";
import { exampleText } from "../i18n/examples";
import { useLang } from "../i18n/LangProvider";
import { getPart } from "../parts/catalog";
import { PartThumbnail } from "../ui/PartThumbnail";

/** `onShown` runs once the list is on the page. */
export default function ExamplesList({ onShown }: { onShown?(): void }) {
  const { lang } = useLang();
  useEffect(() => onShown?.(), [onShown]);
  return (
    <ul className="guide-items" data-examples="">
      {EXAMPLES.map((ex) => {
        const text = exampleText(lang, ex.id);
        return (
          <li key={ex.id} data-example={ex.id}>
            <PartThumbnail type={ex.board} />
            <div className="guide-item-text">
              <span className="guide-item-name">
                {text.title} <span className="guide-item-board">{getPart(ex.board)?.name}</span>
              </span>
              <span className="guide-item-desc">{text.blurb}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
