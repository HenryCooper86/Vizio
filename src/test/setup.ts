import "@testing-library/jest-dom/vitest";

// jsdom has no <dialog> modal support; mimic the parts the app uses.
if (typeof HTMLDialogElement !== "undefined" && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.hasAttribute("open")) return;
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
}

// The bottom panel remembers its tab; a test must not inherit the previous one's.
afterEach(() => {
  try {
    localStorage.removeItem("vizio-maker-v1:panel");
  } catch {
    /* no storage in this environment */
  }
});
