// @vitest-environment node
// The worker's message handler, driven directly: init, a line, a scene knob,
// a program and the visuals it posts, all over the real MicroPython.

import { describe, expect, it } from "vitest";
import { simModel } from "../model";
import { picoDesign, simWarnings, WASM_URL } from "./testing";
import { createHandler, type WorkerOut } from "./worker";

describe("the MicroPython worker's handler", () => {
  it("answers init, lines, scene changes and programs in order", async () => {
    const { design, pico, btn, sonar } = picoDesign();
    const warnings = simWarnings(design);
    const posted: WorkerOut[] = [];
    const h = createHandler((m) => posted.push(m), { wait: () => {}, idleClock: false });
    const of = <T extends WorkerOut["type"]>(t: T) => posted.filter((m) => m.type === t) as Extract<WorkerOut, { type: T }>[];
    const outText = () => of("out").map((m) => m.text).join("\n");

    // Messages sent before init finishes wait for it.
    void h.handle({ type: "init", design, warnings, boardId: pico, lang: "en", wasmUrl: WASM_URL });
    await h.handle({ type: "line", text: "print(1+1)" });
    const ready = of("ready")[0];
    expect(ready.banner[0]).toMatch(/^MicroPython v1\./);
    expect(ready.banner.join("\n")).toContain("Real MicroPython, running in your browser.");
    expect(ready.banner.at(-1)).toMatch(/^Ran .*\.py first/);
    expect(ready.prompt).toBe(">>> ");
    expect(posted.findIndex((m) => m.type === "ready")).toBeLessThan(posted.findIndex((m) => m.type === "out"));
    expect(outText()).toBe("2");
    expect(of("prompt").at(-1)).toEqual({ type: "prompt", prompt: ">>> " });
    // The first visuals: every simulated device, the sonar not pinging yet.
    const first = new Map(of("visuals")[0].entries);
    expect(first.get(btn)).toEqual({ kind: "button", pressed: false });
    expect(first.has(sonar)).toBe(true);

    posted.length = 0;
    await h.handle({ type: "scene", partId: btn, id: "pressed", value: true });
    expect(new Map(of("visuals").at(-1)!.entries).get(btn)).toEqual({ kind: "button", pressed: true });
    await h.handle({ type: "line", text: "push_button_6mm_1.value()" });
    expect(outText()).toBe("0");

    posted.length = 0;
    await h.handle({ type: "line", text: "for i in range(2):" });
    expect(of("prompt")).toEqual([{ type: "prompt", prompt: "... " }]);
    await h.handle({ type: "line", text: "    print(i)" });
    await h.handle({ type: "line", text: "" });
    expect(outText()).toBe("0\n1");
    expect(of("prompt").at(-1)!.prompt).toBe(">>> ");

    posted.length = 0;
    await h.handle({ type: "program", code: "import time\nfrom vizio import distance_cm\nfor i in range(3):\n    print(i, distance_cm(16, 17))\n    time.sleep(0.05)\nraise OSError(5)\n" });
    expect(outText()).toBe("0 42.0\n1 42.0\n2 42.0");
    expect(of("err").map((m) => m.text).join("\n")).toMatch(/^Traceback \(most recent call last\):\n[\s\S]*OSError: \[Errno 5\] EIO$/);
    expect(posted.filter((m) => m.type === "done" || m.type === "prompt").map((m) => m.type)).toEqual(["done"]);
    // The sonar pinged during the program.
    expect(of("visuals").some((v) => new Map(v.entries).get(sonar)?.kind === "sonar")).toBe(true);
    h.dispose();
  }, 30_000);

  it("a design whose board is gone fails with a message instead of hanging", async () => {
    const { design } = picoDesign();
    const posted: WorkerOut[] = [];
    const h = createHandler((m) => posted.push(m), { idleClock: false });
    await h.handle({ type: "init", design, warnings: [], boardId: "nope", lang: "en", wasmUrl: WASM_URL });
    expect(posted).toEqual([{ type: "failed", message: expect.stringContaining("not a board") }]);
    // Lines after a failed init do nothing.
    await h.handle({ type: "line", text: "1" });
    expect(posted).toHaveLength(1);
    expect(() => simModel(design, [], "nope")).toThrow();
  });
});
