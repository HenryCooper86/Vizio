// A native <dialog> shown as a modal while `open` is true. Shared by the
// Designs, Tutorials and Pin setup dialogs.

import { useEffect, useRef, type RefObject } from "react";

/**
 * Opens and closes the dialog with `open`; `onOpen` runs just before it shows
 * (reset the dialog's state there). Returns `close`: the dialog's own close
 * event then calls the dialog's onClose handler, so it runs once however the
 * dialog closes (a button, Escape, a click on the page behind it, or the app). Where there is no dialog
 * support (jsdom) no close event fires, so `onClosed` is called instead.
 */
export function useModalDialog(
  ref: RefObject<HTMLDialogElement | null>,
  open: boolean,
  onClosed: () => void,
  onOpen?: () => void,
): () => void {
  const opening = useRef(onOpen);
  opening.current = onOpen;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      opening.current?.();
      if (typeof el.showModal === "function") el.showModal();
      else el.setAttribute("open", "");
    } else if (!open && el.open) {
      if (typeof el.close === "function") el.close();
      else el.removeAttribute("open");
    }
  }, [open, ref]);

  // A click on the dimmed page behind the dialog closes it, as Escape does.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onClick = (e: MouseEvent) => {
      if (e.target !== el || !el.open) return; // inside the dialog's content
      const r = el.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!inside && typeof el.close === "function") el.close();
    };
    el.addEventListener("click", onClick);
    return () => el.removeEventListener("click", onClick);
  }, [ref]);

  return () => {
    const el = ref.current;
    if (el?.open && typeof el.close === "function") el.close(); // fires the close event
    else {
      el?.removeAttribute("open");
      onClosed();
    }
  };
}
