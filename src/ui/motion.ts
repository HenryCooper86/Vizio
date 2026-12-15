// When the diagram's wires may move (R195). The tempo itself is `--beat` in
// styles.css (and BEAT_S in glow.ts); this file says when to stand still.
// Below FAR_ZOOM the diagram is "far" and above BUSY_WIRES moving wires it is
// "busy": either way nothing marches (Show flow's beads give way to its still
// arrowheads, a wave's dashes stand), and the ready glow stops breathing, so a
// large design seen whole doesn't shimmer.

import type { Flow } from "../checks/flow";
import type { LiveWire } from "../sim/liveWires";
import { liveLook } from "./WireView";

/** Below this zoom the diagram is seen whole: nothing moves. The canvas's dot grid changes here too. */
export const FAR_ZOOM = 0.5;

/** More wires than this would move at once: none does. */
export const BUSY_WIRES = 24;

/** How many wires would move: Show flow's beads, or (while the console runs) the live waves and motor currents with a known way. */
export function movingWires(flows: ReadonlyMap<string, Flow> | null, live: ReadonlyMap<string, LiveWire> | null): number {
  let n = flows?.size ?? 0;
  if (live)
    for (const l of live.values()) {
      const look = liveLook(l);
      if (l.flow && (look === "pwm" || look === "drive")) n++;
    }
  return n;
}
