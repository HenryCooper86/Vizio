// An HDMI display (R201): the micro OLED HUD kit on a board's HDMI port.
// A real one shows whatever the board's graphics draw (its desktop, its text
// console, a program's window), which a browser simulation doesn't have. So
// the console draws a test picture of colour bars at the panel's size, and
// over it the lines the code sent through the shells' `vizio.hdmi.show()`,
// and says in words that this stands in for the board's own picture. It has
// no pins and no scene knobs; it is simulated once it is ready, cabled to the
// board and powered on its USB-C socket.

import { MICRO_OLED_PICTURE } from "../../parts/defs/micro-oled-hdmi-kit";
import type { DeviceFactory } from "../types";

/** The part types this device models: the console names their status as a stand-in picture. */
export const HDMI_DISPLAYS: ReadonlySet<string> = new Set(["micro-oled-hdmi-kit"]);

/** The most lines `show` keeps, and the most characters a line. */
export const HDMI_ROWS = 6;
export const HDMI_COLUMNS = 40;

const PICTURE: Record<string, { width: number; height: number }> = {
  "micro-oled-hdmi-kit": { width: MICRO_OLED_PICTURE.width.value, height: MICRO_OLED_PICTURE.height.value },
};

export const hdmiDisplay: DeviceFactory = (ctx) => {
  const size = PICTURE[ctx.def.id];
  if (!size) throw new Error(`${ctx.def.id} is not an HDMI display`);
  let lines: string[] = [];
  return {
    type: ctx.def.id,
    partId: ctx.partId,
    scene: [],
    setScene() {},
    write() {},
    read: () => null,
    showText(text) {
      lines = text
        .flatMap((l) => String(l).split("\n"))
        .slice(0, HDMI_ROWS)
        .map((l) => l.slice(0, HDMI_COLUMNS));
      while (lines.length && lines[lines.length - 1] === "") lines.pop();
    },
    tick() {},
    visual: () => ({ kind: "hdmi", width: size.width, height: size.height, lines: [...lines] }),
  };
};
