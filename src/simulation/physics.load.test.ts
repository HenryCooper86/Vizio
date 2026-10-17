import { describe, expect, it, vi } from "vitest";

/**
 * Engine-loading recovery, tested at the real failure boundary: the dynamic
 * import of the Rapier WASM module. The first init attempt fails; the module
 * under test must not cache that rejection forever. The `await import` is
 * deliberate: a fresh module registry per attempt is the only way to reset
 * the load cache a static import would freeze.
 */
const mockRapier = { attempts: 0, fails: true };

vi.mock("@dimforge/rapier3d-compat", () => ({
  default: {
    init: async () => {
      mockRapier.attempts++;
      if (mockRapier.fails) throw Error("WASM compilation failed");
    },
  },
}));

describe("loadRapier", () => {
  it("clears a failed engine load so a later retry really re-initializes", async () => {
    vi.resetModules();
    mockRapier.attempts = 0;
    mockRapier.fails = true;
    const { loadRapier } = await import("./physics");

    await expect(loadRapier()).rejects.toThrow(
      /rigid-body engine.*failed to load.*WASM compilation failed/is,
    );
    expect(mockRapier.attempts).toBe(1);

    // The underlying problem is gone: the retry must reach init again and
    // resolve, not replay the cached rejection.
    mockRapier.fails = false;
    const rapier = await loadRapier();
    expect(mockRapier.attempts).toBe(2);
    expect(typeof rapier.init).toBe("function");

    // A healthy load stays cached: no repeated WASM initialization.
    expect(await loadRapier()).toBe(rapier);
    expect(mockRapier.attempts).toBe(2);
  });
});
