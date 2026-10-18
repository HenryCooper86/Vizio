import { useCallback, useEffect, useRef } from "react";
import type { Editor } from "../editor/useEditor";
import { robotAssembly } from "./registry";
export function useJointGesture(editor: Editor) {
  const latest = useRef(editor);
  latest.current = editor;
  const active = useRef<{
    itemId: string;
    controlId: string;
    projectId: string;
  } | null>(null);
  const cancel = useCallback(() => {
    if (active.current) {
      active.current = null;
      latest.current.cancelGesture();
    }
  }, []);
  const begin = useCallback((itemId: string, controlId: string) => {
    const e = latest.current,
      item = e.project.items.find((i) => i.id === itemId);
    if (
      active.current ||
      e.isGesturing ||
      item?.kind !== "component" ||
      item.locked ||
      !robotAssembly(item.asset)?.controls.some((c) => c.id === controlId)
    )
      return false;
    if (!e.beginGesture()) return false;
    active.current = { itemId, controlId, projectId: e.project.id };
    return true;
  }, []);
  const preview = useCallback(
    (value: number) => {
      const a = active.current,
        e = latest.current;
      if (!a || a.projectId !== e.project.id) {
        cancel();
        return;
      }
      e.previewGesture({
        type: "setRobotJoint",
        id: a.itemId,
        controlId: a.controlId,
        value,
      });
    },
    [cancel],
  );
  const commit = useCallback(() => {
    const a = active.current;
    if (!a) return;
    active.current = null;
    if (a.projectId === latest.current.project.id)
      latest.current.commitGesture();
    else latest.current.cancelGesture();
  }, []);
  useEffect(() => {
    if (active.current && active.current.projectId !== editor.project.id)
      cancel();
  }, [editor.project.id, cancel]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && active.current) {
        e.preventDefault();
        cancel();
      }
    };
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      cancel();
    };
  }, [cancel]);
  return { begin, preview, commit, cancel };
}
