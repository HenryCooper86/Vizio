// A part's glyph on its kind's tint, as the parts library draws it. Shared by
// the guide's parts list and the parts reference.

import { paletteFor } from "../ui/palette";
import { ICON_STROKE, IconShapes, partLook } from "../ui/partLook";
import { useTheme } from "../ui/ThemeProvider";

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
