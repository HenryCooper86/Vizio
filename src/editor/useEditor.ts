import { robotAssembly } from "../robotics/registry";
import type { RobotPartSelection } from "../robotics/types";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Project, Tool, Viewport } from "../model/types";
import { applyCommand, type Command } from "./commands";
import {
  createHistory,
  record,
  undo as undoHistory,
  redo as redoHistory,
  type History,
} from "./history";
export function useEditor(initial: Project) {
  const [history, setHistory] = useState(() => createHistory(initial));
  const hRef = useRef(history);
  const [preview, setPreview] = useState<Project | null>(null);
  const gesture = useRef<{ base: Project; preview: Project } | null>(null);
  const [selection, setPrimarySelection] = useState<string | null>(null),
    [selectedIds, setSelectedIds] = useState<string[]>([]),
    [tool, setTool] = useState<Tool>("select"),
    [viewport, setViewport] = useState<Viewport>({ x: 0, y: 0, zoom: 1 }),
    [mountPrompt, setMountPrompt] = useState<{
      itemId: string;
      hostId: string;
    } | null>(null);
  const [partCandidate, setPartCandidate] = useState<RobotPartSelection | null>(
    null,
  );
  const [activeRobotControlId, setActiveRobotControlId] = useState<
    string | null
  >(null);
  const currentProject = preview ?? history.present;
  const partItem = currentProject.items.find(
    (i) => i.id === partCandidate?.itemId,
  );
  const partSelection =
    partItem?.kind === "component" &&
    robotAssembly(partItem.asset)?.parts.some(
      (p) => p.id === partCandidate?.partId,
    )
      ? partCandidate
      : null;
  useEffect(() => {
    if (partCandidate && !partSelection) {
      setPartCandidate(null);
      setActiveRobotControlId(null);
    }
  }, [partCandidate, partSelection]);
  const clearRobotPart = useCallback(() => {
    setPartCandidate(null);
    setActiveRobotControlId(null);
  }, []);
  const selectionRef = useRef<string[]>([]);
  const setSelection = useCallback((id: string | null, additive = false) => {
    setPartCandidate(null);
    setActiveRobotControlId(null);
    const p = hRef.current.present;
    const groupId = p.items.find((i) => i.id === id)?.groupId;
    const ids = id
      ? groupId
        ? p.items.filter((i) => i.groupId === groupId).map((i) => i.id)
        : [id]
      : [];
    const previous = selectionRef.current;
    const next = additive
      ? ids.every((i) => previous.includes(i))
        ? previous.filter((i) => !ids.includes(i))
        : [...new Set([...previous, ...ids])]
      : ids;
    selectionRef.current = next;
    setSelectedIds(next);
    setPrimarySelection(next.includes(id ?? "") ? id : (next.at(-1) ?? null));
  }, []);
  const selectRobotPart = useCallback((itemId: string, partId: string) => {
    if (gesture.current) return;
    const item = hRef.current.present.items.find((i) => i.id === itemId);
    const part =
      item?.kind === "component"
        ? robotAssembly(item.asset)?.parts.find((p) => p.id === partId)
        : undefined;
    if (!part) return;
    selectionRef.current = [itemId];
    setSelectedIds([itemId]);
    setPrimarySelection(itemId);
    setPartCandidate({ itemId, partId });
    setActiveRobotControlId(part.drives[0]?.controlId ?? null);
  }, []);
  const setRobotControl = useCallback(
    (controlId: string) => {
      if (gesture.current || !partSelection || partItem?.kind !== "component")
        return;
      const part = robotAssembly(partItem.asset)?.parts.find(
        (p) => p.id === partSelection.partId,
      );
      if (part?.drives.some((d) => d.controlId === controlId))
        setActiveRobotControlId(controlId);
    },
    [partSelection, partItem],
  );
  const update = useCallback((h: History) => {
    hRef.current = h;
    setHistory(h);
  }, []);
  const cancelGesture = useCallback(() => {
    gesture.current = null;
    setPreview(null);
  }, []);
  const dispatch = useCallback(
    (command: Command) => {
      if (gesture.current) return;
      const next = applyCommand(hRef.current.present, command);
      update(record(hRef.current, next));
      return next;
    },
    [update],
  );
  const restoreRevision = useCallback(
    (project: Project, expected: Project) => {
      if (
        gesture.current ||
        hRef.current.present !== expected ||
        project.id !== expected.id
      )
        return false;
      const next = applyCommand(expected, { type: "restoreRevision", project });
      if (next === expected) return false;
      update(record(hRef.current, next));
      setSelection(null);
      setTool("select");
      return true;
    },
    [update, setSelection],
  );
  const beginGesture = useCallback(() => {
    if (!gesture.current) {
      gesture.current = {
        base: hRef.current.present,
        preview: hRef.current.present,
      };
      setPreview(hRef.current.present);
    }
  }, []);
  const previewGesture = useCallback((command: Command) => {
    if (gesture.current) {
      const p = applyCommand(gesture.current.base, command);
      gesture.current.preview = p;
      setPreview(p);
    }
  }, []);
  const commitGesture = useCallback(() => {
    if (gesture.current) {
      const { base, preview: p } = gesture.current;
      gesture.current = null;
      setPreview(null);
      if (p !== base) update(record(hRef.current, p));
    }
  }, [update]);
  const undo = useCallback(() => {
    cancelGesture();
    update(undoHistory(hRef.current));
  }, [cancelGesture, update]);
  const redo = useCallback(() => {
    cancelGesture();
    update(redoHistory(hRef.current));
  }, [cancelGesture, update]);
  const replaceProject = useCallback(
    (p: Project, expected: Project): boolean => {
      // Async navigation cannot discard a newer commit or take over a preview.
      if (hRef.current.present !== expected || gesture.current) return false;
      update(createHistory(p));
      setSelection(null);
      setTool("select");
      setMountPrompt(null);
      return true;
    },
    [update, setSelection],
  );
  return {
    project: preview ?? history.present,
    committedProject: history.present,
    selection,
    partSelection,
    activeRobotControlId,
    selectRobotPart,
    clearRobotPart,
    setRobotControl,
    selectedIds,
    setSelection,
    tool,
    setTool,
    viewport,
    setViewport,
    mountPrompt,
    setMountPrompt,
    dispatch,
    beginGesture,
    previewGesture,
    commitGesture,
    cancelGesture,
    undo,
    redo,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    isGesturing: preview !== null,
    replaceProject,
    restoreRevision,
  };
}
export type Editor = ReturnType<typeof useEditor>;
export function isTypingTarget(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.matches("input,textarea,select") || target.isContentEditable)
  );
}
