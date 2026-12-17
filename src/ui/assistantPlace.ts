// The floating assistant panel tells the cards that keep off it (the
// tutorial's and the challenge's) when it has moved, folded or opened, so they
// measure again: it moves with no render of the app.

export const ASSISTANT_MOVED = "vizio-assistant-moved";

export function assistantMoved(): void {
  window.dispatchEvent(new Event(ASSISTANT_MOVED));
}
