import { robotAssembly } from "../robotics/registry";
import type { RobotPartSelection } from "../robotics/types";
import {
  useCallback,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { Project, Tool, Viewport } from "../model/types";
import { allItems, applyCommand, type Command } from "./commands";
import {
  createHistory,
  record,
  undo as undoHistory,
  redo as redoHistory,
  type History,
} from "./history";

/**
 * What one removal attempt reports, so every surface (keyboard, toolbar,
 * Inspector, MultiInspector) words blocked actions the same way: locked
 * objects are kept with an explicit count, and a robot body part explains
 * how to select the whole asset instead of silently deleting a posed robot.
 */
export type RemovalFeedback = {
  removed: number;
  keptLocked: number;
  partBlocked: {
    itemId: string;
    itemLabel: string;
    partLabel: string;
  } | null;
  message: string;
};

function removalMessage(removed: number, keptLocked: number): string {
  const parts: string[] = [];
  if (removed === 1) parts.push("Removed 1 object.");
  else if (removed > 1) parts.push(`Removed ${removed} objects.`);
  if (keptLocked === 1)
    parts.push("1 locked object was kept — unlock it to delete it.");
  else if (keptLocked > 1)
    parts.push(
      `${keptLocked} locked objects were kept — unlock them to delete them.`,
    );
  return parts.join(" ");
}

/** Every id a selection may legitimately hold in this document. */
function selectableIds(p: Project): Set<string> {
  const ids = new Set<string>();
  for (const item of allItems(p)) ids.add(item.id);
  for (const edge of p.connections) ids.add(edge.id);
  return ids;
}

export function useEditor(initial: Project): Editor {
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
  const [removalFeedback, setRemovalFeedback] =
    useState<RemovalFeedback | null>(null);
  const [generation, setGeneration] = useState(0);
  const generationRef = useRef(0);
  const partCandidateRef = useRef<RobotPartSelection | null>(null);
  const selectionRef = useRef<string[]>([]);
  const primaryRef = useRef<string | null>(null);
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
  const applyPartCandidate = useCallback((value: RobotPartSelection | null) => {
    partCandidateRef.current = value;
    setPartCandidate(value);
  }, []);
  const applySelection = useCallback((ids: string[], primary: string | null) => {
    selectionRef.current = ids;
    primaryRef.current = primary;
    setSelectedIds(ids);
    setPrimarySelection(primary);
  }, []);
  /**
   * Selection must never dangle: every committed transition re-prunes the
   * primary/selected ids and the part candidate against the document history
   * now holds, so no caller can forget the cleanup. Selection survives only
   * while it stays valid — undo never "restores" it by guesswork.
   */
  const reconcileSelection = useCallback(
    (project: Project) => {
      const candidate = partCandidateRef.current;
      if (candidate) {
        const item = project.items.find((i) => i.id === candidate.itemId);
        const part =
          item?.kind === "component"
            ? robotAssembly(item.asset)?.parts.find(
                (p) => p.id === candidate.partId,
              )
            : undefined;
        if (!part) {
          applyPartCandidate(null);
          setActiveRobotControlId(null);
        }
      }
      const valid = selectableIds(project);
      const ids = selectionRef.current.filter((id) => valid.has(id));
      if (ids.length === selectionRef.current.length) return;
      applySelection(
        ids,
        primaryRef.current && ids.includes(primaryRef.current)
          ? primaryRef.current
          : (ids.at(-1) ?? null),
      );
    },
    [applyPartCandidate, applySelection],
  );
  const clearRobotPart = useCallback(() => {
    applyPartCandidate(null);
    setActiveRobotControlId(null);
  }, [applyPartCandidate]);
  const setSelection = useCallback(
    (id: string | null, additive = false) => {
      applyPartCandidate(null);
      setActiveRobotControlId(null);
      setRemovalFeedback(null);
      const p = hRef.current.present;
      const groupId = p.items.find((i) => i.id === id)?.groupId;
      const ids = id
        ? groupId
          ? p.items.filter((i) => i.groupId === groupId).map((i) => i.id)
          : [id]
        : [];
      const valid = selectableIds(p);
      const previous = selectionRef.current;
      const next = (
        additive
          ? ids.every((i) => previous.includes(i))
            ? previous.filter((i) => !ids.includes(i))
            : [...new Set([...previous, ...ids])]
          : ids
      ).filter((key) => valid.has(key));
      applySelection(next, id && next.includes(id) ? id : (next.at(-1) ?? null));
    },
    [applyPartCandidate, applySelection],
  );
  /** Rectangle selection adds whole items; unlike Shift-click it never toggles them off. */
  const selectItems = useCallback(
    (requested: readonly string[], additive = false) => {
      if (gesture.current) return;
      const project = hRef.current.present;
      const items = allItems(project);
      const requestedIds = new Set(requested);
      const groups = new Set(
        project.items
          .filter((item) => requestedIds.has(item.id) && item.groupId)
          .map((item) => item.groupId!),
      );
      const ids = items
        .filter(
          (item) =>
            requestedIds.has(item.id) ||
            (item.kind !== "vehicle" && !!item.groupId && groups.has(item.groupId)),
        )
        .map((item) => item.id);
      const next = additive
        ? [...new Set([...selectionRef.current, ...ids])]
        : ids;
      applyPartCandidate(null);
      setActiveRobotControlId(null);
      setRemovalFeedback(null);
      applySelection(next, next.at(-1) ?? null);
    },
    [applyPartCandidate, applySelection],
  );
  const selectRobotPart = useCallback(
    (itemId: string, partId: string) => {
      if (gesture.current) return;
      const item = hRef.current.present.items.find((i) => i.id === itemId);
      const part =
        item?.kind === "component"
          ? robotAssembly(item.asset)?.parts.find((p) => p.id === partId)
          : undefined;
      if (!part) return;
      setRemovalFeedback(null);
      applySelection([itemId], itemId);
      applyPartCandidate({ itemId, partId });
      setActiveRobotControlId(part.drives[0]?.controlId ?? null);
    },
    [applyPartCandidate, applySelection],
  );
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
  const update = useCallback(
    (h: History) => {
      hRef.current = h;
      setHistory(h);
      reconcileSelection(h.present);
    },
    [reconcileSelection],
  );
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
      // The restored snapshot is a different document for every transient
      // editor: pending prompts and part pickers start over.
      setMountPrompt(null);
      return true;
    },
    [update, setSelection],
  );
  const beginGesture = useCallback(() => {
    if (gesture.current) return false;
    gesture.current = {
      base: hRef.current.present,
      preview: hRef.current.present,
    };
    setPreview(hRef.current.present);
    return true;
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
  /**
   * The single removal path. Locked objects are kept back and counted, wires
   * attached to kept objects survive (only deleted endpoints cascade), a
   * robot body part explains whole-asset selection instead of deleting the
   * posed robot, and every deletion lands in one undo entry.
   */
  const removeSelection = useCallback((): RemovalFeedback | null => {
    if (gesture.current) return null;
    const present = hRef.current.present;
    const candidate = partCandidateRef.current;
    if (candidate) {
      const item = present.items.find((i) => i.id === candidate.itemId);
      const part =
        item?.kind === "component"
          ? robotAssembly(item.asset)?.parts.find(
              (p) => p.id === candidate.partId,
            )
          : undefined;
      if (item && part) {
        const itemLabel = item.label || "the robot";
        const feedback: RemovalFeedback = {
          removed: 0,
          keptLocked: 0,
          partBlocked: {
            itemId: item.id,
            itemLabel,
            partLabel: part.label,
          },
          message: `“${part.label}” is a body part of ${itemLabel}. Deleting would remove the whole robot and its posed joints — select the whole robot to delete it.`,
        };
        setRemovalFeedback(feedback);
        return feedback;
      }
    }
    const items = new Map(allItems(present).map((i) => [i.id, i]));
    const edges = new Set(present.connections.map((e) => e.id));
    const removable: string[] = [];
    let keptLocked = 0;
    for (const id of selectionRef.current) {
      const item = items.get(id);
      if (item) {
        if (item.locked) keptLocked += 1;
        else removable.push(id);
      } else if (edges.has(id)) removable.push(id);
    }
    if (!removable.length && !keptLocked) return null;
    if (removable.length) dispatch({ type: "deleteMany", ids: removable });
    const feedback: RemovalFeedback = {
      removed: removable.length,
      keptLocked,
      partBlocked: null,
      message: removalMessage(removable.length, keptLocked),
    };
    setRemovalFeedback(feedback);
    return feedback;
  }, [dispatch]);
  const clearRemovalFeedback = useCallback(() => setRemovalFeedback(null), []);
  const undo = useCallback(() => {
    cancelGesture();
    setRemovalFeedback(null);
    update(undoHistory(hRef.current));
  }, [cancelGesture, update]);
  const redo = useCallback(() => {
    cancelGesture();
    setRemovalFeedback(null);
    update(redoHistory(hRef.current));
  }, [cancelGesture, update]);
  const replaceProject = useCallback(
    (p: Project, expected: Project): boolean => {
      // Async navigation cannot discard a newer commit or take over a preview.
      if (hRef.current.present !== expected || gesture.current) return false;
      // The new document is a new generation: transient editors, pending
      // prompts and delayed callbacks captured against the old document must
      // not commit into it.
      generationRef.current += 1;
      setGeneration(generationRef.current);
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
    selectItems,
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
    removeSelection,
    removalFeedback,
    clearRemovalFeedback,
    generation,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    isGesturing: preview !== null,
    replaceProject,
    restoreRevision,
  };
}
export interface Editor {
  /** Live document: the committed project, or the in-flight gesture preview. */
  project: Project;
  committedProject: Project;
  selection: string | null;
  partSelection: RobotPartSelection | null;
  activeRobotControlId: string | null;
  selectRobotPart: (itemId: string, partId: string) => void;
  clearRobotPart: () => void;
  setRobotControl: (controlId: string) => void;
  selectedIds: string[];
  setSelection: (id: string | null, additive?: boolean) => void;
  selectItems: (ids: readonly string[], additive?: boolean) => void;
  tool: Tool;
  setTool: Dispatch<SetStateAction<Tool>>;
  viewport: Viewport;
  setViewport: Dispatch<SetStateAction<Viewport>>;
  mountPrompt: { itemId: string; hostId: string } | null;
  setMountPrompt: Dispatch<
    SetStateAction<{ itemId: string; hostId: string } | null>
  >;
  dispatch: (command: Command) => Project | undefined;
  /** Atomically acquires preview ownership; false leaves the existing gesture untouched. */
  beginGesture: () => boolean;
  previewGesture: (command: Command) => void;
  commitGesture: () => void;
  cancelGesture: () => void;
  undo: () => void;
  redo: () => void;
  /** Single removal path for every surface; see {@link RemovalFeedback}. */
  removeSelection: () => RemovalFeedback | null;
  removalFeedback: RemovalFeedback | null;
  clearRemovalFeedback: () => void;
  /** Increments whenever the document instance is replaced wholesale. */
  generation: number;
  canUndo: boolean;
  canRedo: boolean;
  isGesturing: boolean;
  replaceProject: (p: Project, expected: Project) => boolean;
  restoreRevision: (project: Project, expected: Project) => boolean;
}
export function isTypingTarget(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.matches("input,textarea,select") || target.isContentEditable)
  );
}
