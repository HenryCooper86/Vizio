import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

/**
 * A field's text while it's being edited (null shows the stored value).
 * commit() hands the text to `onCommit` once. A draft still pending when the
 * field unmounts (the selection moved on before blur) is committed then too;
 * a reverted one isn't. The ref keeps that cleanup off stale state.
 */
export function useDraft(onCommit: (text: string) => void) {
  const [draft, setDraftState] = useState<string | null>(null);
  const ref = useRef<string | null>(null);
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;
  const set = (v: string | null) => {
    ref.current = v;
    setDraftState(v);
  };
  const commit = () => {
    const v = ref.current;
    set(null);
    if (v !== null) onCommitRef.current(v);
  };
  useEffect(
    () => () => {
      const v = ref.current;
      ref.current = null;
      if (v !== null) onCommitRef.current(v);
    },
    [],
  );
  return { draft, set, commit, revert: () => set(null) };
}

/** Enter commits, Escape reverts; both keep focus in the field. */
export function fieldKeys(commit: () => void, revert: () => void) {
  return (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      revert();
    }
  };
}
