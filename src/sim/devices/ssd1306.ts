// SSD1306 OLED on I²C at 0x3C: "over I²C at address 0x3C (some units 0x3D)"
// (the part's description). Command bytes (control byte 0x00) and display
// data (0x40) are taken and ignored: no pixels are drawn. The shells show
// text through `showText`, at most 4 lines of 16 characters, as the console
// spec sets.

import type { DeviceFactory, SceneKnob } from "../types";

export const SSD1306_ADDRESS = 0x3c;
const MAX_LINES = 4;
const MAX_CHARS = 16;

export const ssd1306: DeviceFactory = (ctx) => {
  let lines: string[] = [];
  return {
    type: "ssd1306-oled-i2c",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [];
    },
    setScene() {},
    write() {},
    read: () => null,
    i2c: {
      address: SSD1306_ADDRESS,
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
    visual: () => ({ kind: "oled", lines: [...lines] }),
  };
};
