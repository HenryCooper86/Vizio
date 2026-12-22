import { renderHook } from "@testing-library/react";
import { addWire, setPartNote } from "../design/commands";
import { runChecks } from "../checks";
import { builder } from "../checks/testing";
import type { Design } from "../design/types";
import { useSimInputs } from "./inputs";

function rig() {
  const b = builder();
  const uno = b.add("arduino-uno-r3"), led = b.add("led-5mm");
  b.wire([led, "anode"], [uno, "d8"]);
  const hook = renderHook(({ d }: { d: Design }) => useSimInputs(d, runChecks(d), true), { initialProps: { d: b.design } });
  return { d: b.design, uno, led, hook };
}

it("moving, noting, colouring, laying out or pricing a part keeps the running board's design", () => {
  const { d, led, hook } = rig();
  const first = hook.result.current.design;
  const edits: Design[] = [
    { ...d, parts: d.parts.map((p) => ({ ...p, x: p.x + 40, y: p.y + 20 })) },
    setPartNote(d, led, "the front light"),
    { ...d, parts: d.parts.map((p) => ({ ...p, color: "teal" as never, picture: { x: 1, y: 2, turn: 1 } as never })) },
    { ...d, prices: { "led-5mm": 3 }, updatedAt: "2026-12-22T00:00:00.000Z" },
  ];
  for (const e of edits) {
    hook.rerender({ d: e });
    expect(hook.result.current.design).toBe(first);
  }
});

it("a wire or a setting is another circuit", () => {
  const { d, uno, led, hook } = rig();
  const first = hook.result.current.design;
  hook.rerender({ d: addWire(d, { part: led, pin: "cathode" }, { part: uno, pin: "gnd1" }).design });
  const wired = hook.result.current.design;
  expect(wired).not.toBe(first);
  hook.rerender({ d: { ...wired, parts: wired.parts.map((p) => (p.id === uno ? { ...p, settings: { ...p.settings, usb: false } } : p)) } });
  expect(hook.result.current.design).not.toBe(wired);
});
