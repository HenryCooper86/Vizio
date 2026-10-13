import { useEffect } from "react";

/** Native selects may retain :focus-visible after pointer selection. */
export function useInputModality() {
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.getAttribute("data-input-modality");
    const pointer = () => {
      root.dataset.inputModality = "pointer";
    };
    const keyboard = () => {
      root.dataset.inputModality = "keyboard";
    };
    // Capture before dialog/panel handlers stop propagation, including Tab
    // arriving from another control after a cancelled pointer gesture.
    window.addEventListener("pointerdown", pointer, true);
    window.addEventListener("keydown", keyboard, true);
    return () => {
      window.removeEventListener("pointerdown", pointer, true);
      window.removeEventListener("keydown", keyboard, true);
      if (previous === null) root.removeAttribute("data-input-modality");
      else root.setAttribute("data-input-modality", previous);
    };
  }, []);
}
