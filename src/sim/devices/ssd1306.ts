// SSD1306 OLED on I²C at 0x3C: "over I²C at address 0x3C (some units 0x3D)"
// (the part's description). Command bytes (control byte 0x00) and display
// data (0x40) are taken and ignored: no pixels are drawn. The shells show
// text through `showText`, at most 4 lines of 16 characters, as the console
// spec sets. The same device is the SH1106 1.3 inch, the SSD1306 0.91 inch
// 128x32 and the Waveshare 0.49 inch (SSD1315) module (R197): all answer at
// 0x3C and differ only in how much text their glass holds (`oledScreens.ts`).

import { busAddress } from "./busAddress";
import type { DeviceFactory, SceneKnob } from "../types";
import { oledScreen } from "../oledScreens";

export const SSD1306_ADDRESS = 0x3c;

export const ssd1306: DeviceFactory = (ctx) => {
  const at = busAddress(ctx);
  const screen = oledScreen(ctx.part.type);
  const MAX_LINES = screen.rows;
  const MAX_CHARS = screen.columns;
  let lines: string[] = [];
  return {
    type: ctx.part.type,
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [];
    },
    setScene() {},
    write() {},
    read: () => null,
    i2c: {
      get address() {
        return at.now();
      },
      write() {},
      read: (count) => new Array<number>(Math.min(4096, Math.max(0, count | 0))).fill(0),
    },
    showText(text) {
      // A caller passing one string (not the contract, but cheap to accept)
      // gets it split on newlines rather than a crash.
      const list: string[] = Array.isArray(text) ? text : String(text).split("\n");
      lines = list.slice(0, MAX_LINES).map((l) => [...String(l)].slice(0, MAX_CHARS).join(""));
    },
    tick() {},
    // The 128x64's 16 x 4 is the visual's default; a smaller glass says its own size.
    visual: () => ({ kind: "oled", lines: [...lines], ...(screen.columns === 16 && screen.rows === 4 ? {} : { columns: screen.columns, rows: screen.rows }) }),
  };
};
