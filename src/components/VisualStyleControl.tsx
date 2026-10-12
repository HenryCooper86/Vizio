import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { Editor } from "../editor/useEditor";
import type { VisualStyle } from "../model/types";

export function VisualStyleControl({ editor }: { editor: Editor }) {
  // Native selects can match :focus-visible after a mouse/touch selection.
  const [pointerFocus, setPointerFocus] = useState(false);
  useEffect(() => {
    const restoreKeyboardFocus = () => setPointerFocus(false);
    // Tab can arrive from another control after an unfocused pointer gesture.
    window.addEventListener("keydown", restoreKeyboardFocus, true);
    return () => window.removeEventListener("keydown", restoreKeyboardFocus, true);
  }, []);
  return (
    <label
      className="visual-style-control"
      onPointerDownCapture={() => setPointerFocus(true)}
    >
      <span>Style</span>
      <select
        aria-label="Visual style"
        style={pointerFocus ? { outline: "none" } : undefined}
        onBlur={() => setPointerFocus(false)}
        value={editor.project.visualStyle ?? "realistic"}
        onChange={(event) =>
          editor.dispatch({
            type: "setStyle",
            style: event.target.value as VisualStyle,
          })
        }
      >
        <option value="realistic">Realistic</option>
        <option value="cad">CAD</option>
        <option value="stylized">Stylized</option>
      </select>
      <ChevronDown size={12} aria-hidden="true" />
    </label>
  );
}
