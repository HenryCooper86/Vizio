// MuJoCo's wasm (about 11 MB), fetched with low priority so it is in the HTTP
// cache (and the service worker's) when the worker asks for the same hashed
// file. Its own module, so the file's name is not in the main bundle.

import wasmUrl from "@mujoco/mujoco/mujoco.wasm?url";

export function warmEngine(): void {
  if (typeof fetch !== "function") return;
  fetch(wasmUrl, { priority: "low" } as RequestInit).catch(() => {});
}
