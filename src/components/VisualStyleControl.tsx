import { ChevronDown } from "lucide-react";
import type { Editor } from "../editor/useEditor";
import type { VisualStyle } from "../model/types";

export function VisualStyleControl({ editor }: { editor: Editor }) {
  return (
    <label className="visual-style-control">
      <span>Style</span>
      <select
        aria-label="Visual style"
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
