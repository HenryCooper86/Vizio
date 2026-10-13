import { useState, useRef } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { Editor } from "../editor/useEditor";
import type { ComponentItem } from "../model/types";
import { robotAssembly } from "../robotics/registry";
export function RobotPartTree({
  editor,
  item,
}: {
  editor: Editor;
  item: ComponentItem;
}) {
  const rig = robotAssembly(item.asset),
    [open, setOpen] = useState(false),
    [collapsed, setCollapsed] = useState<Set<string>>(new Set()),
    [focus, setFocus] = useState<string | null>(null),
    root = useRef<HTMLDivElement>(null);
  if (!rig) return null;
  const rows: {
    id: string;
    label: string;
    depth: number;
    parentId: string | null;
    children: boolean;
  }[] = [];
  const visit = (parentId: string | null, depth: number) => {
    for (const p of rig.parts.filter((p) => p.parentId === parentId)) {
      const children = rig.parts.some((c) => c.parentId === p.id);
      rows.push({ ...p, depth, children });
      if (!collapsed.has(p.id)) visit(p.id, depth + 1);
    }
  };
  visit(null, 0);
  const toggle = (id: string) =>
    setCollapsed((old) => {
      const n = new Set(old);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const focusRow = (id: string) => {
    setFocus(id);
    root.current?.querySelector<HTMLElement>(`[data-part="${id}"]`)?.focus();
  };
  return (
    <div className="robot-parts" ref={root}>
      <button
        className="robot-parts-toggle"
        aria-label={`${open ? "Collapse" : "Expand"} ${item.label} parts`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}Parts{" "}
        <span>{rig.parts.length}</span>
      </button>
      {open && (
        <div role="tree" aria-label={`${item.label} parts`}>
          {rows.map((p, index) => (
            <div
              key={p.id}
              role="treeitem"
              aria-label={p.label}
              aria-level={p.depth + 1}
              aria-selected={
                editor.partSelection?.itemId === item.id &&
                editor.partSelection.partId === p.id
              }
              aria-expanded={p.children ? !collapsed.has(p.id) : undefined}
              tabIndex={(focus ?? rows[0]?.id) === p.id ? 0 : -1}
              data-part={p.id}
              className="robot-part-row"
              style={{ paddingInlineStart: 8 + p.depth * 12 }}
              onFocus={() => setFocus(p.id)}
              onClick={() => editor.selectRobotPart(item.id, p.id)}
              onKeyDown={(e) => {
                let next: string | undefined;
                if (e.key === "ArrowDown")
                  next = rows[Math.min(index + 1, rows.length - 1)].id;
                else if (e.key === "ArrowUp")
                  next = rows[Math.max(index - 1, 0)].id;
                else if (e.key === "Home") next = rows[0].id;
                else if (e.key === "End") next = rows[rows.length - 1].id;
                else if (e.key === "ArrowLeft") {
                  if (p.children && !collapsed.has(p.id)) toggle(p.id);
                  else next = p.parentId ?? undefined;
                } else if (e.key === "ArrowRight") {
                  if (p.children && collapsed.has(p.id)) toggle(p.id);
                  else if (p.children) next = rows[index + 1]?.id;
                } else if (e.key === "Enter" || e.key === " ")
                  editor.selectRobotPart(item.id, p.id);
                else return;
                e.preventDefault();
                e.stopPropagation();
                if (next) focusRow(next);
              }}
            >
              {p.children ? (
                <span
                  aria-hidden
                  onClick={(e) => {
                    e.stopPropagation();
                    toggle(p.id);
                  }}
                >
                  {collapsed.has(p.id) ? (
                    <ChevronRight size={13} />
                  ) : (
                    <ChevronDown size={13} />
                  )}
                </span>
              ) : (
                <span className="robot-tree-leaf" />
              )}
              <span>{p.label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
