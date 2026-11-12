// The 3D tab follows the console's visuals while the Console tab is hidden:
// the console keeps running (and sending visuals) while `live`, and stops
// when neither tab shows.

import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runChecks } from "../checks";
import { rdkX5Vision } from "../examples/rdkX5Vision";
import ConsolePanel from "../sim/ConsolePanel";
import type { SimVisual } from "../sim/types";

afterEach(cleanup);

describe("the console behind the 3D tab", () => {
  it("runs while live though its own tab is hidden, and stops when it isn't", async () => {
    // No Lab companion here: the socket never opens.
    vi.stubGlobal("WebSocket", undefined);
    const d = rdkX5Vision();
    const warnings = runChecks(d);
    const got: (ReadonlyMap<string, SimVisual> | null)[] = [];
    const onVisuals = (v: ReadonlyMap<string, SimVisual> | null) => got.push(v);
    const props = { design: d, warnings, lang: "en" as const, preferredBoard: null, onVisuals };
    const r = render(<ConsolePanel {...props} open={false} live />);
    const servo = d.parts.find((p) => p.type === "sts3215")!;
    await waitFor(() => expect(got.at(-1)?.get(servo.id)).toEqual({ kind: "busServo", angle: 180, id: 1 }));
    expect(document.querySelector(".console-dock")).not.toBeVisible();
    r.rerender(<ConsolePanel {...props} open={false} live={false} />);
    await waitFor(() => expect(got.at(-1)).toBeNull());
    vi.unstubAllGlobals();
  });
});
