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

// The console runs the design's starter program by itself (R192). A test that
// isn't about that gets the quiet console it was written for; the player's own
// tests remove the key.
beforeEach(() => {
  try {
    localStorage.setItem("vizio-maker-v1:console-autoplay", "0");
  } catch {
    /* no storage in this environment */
  }
});

// The bottom panel remembers its tab; a test must not inherit the previous one's.
afterEach(() => {
  try {
    localStorage.removeItem("vizio-maker-v1:panel");
  } catch {
    /* no storage in this environment */
  }
});
