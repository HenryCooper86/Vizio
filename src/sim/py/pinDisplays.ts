// The displays a Python shell drives with plain pins (R199): the TM1637 4-digit
// display (CLK, DIO), the MAX7219 8-digit module (DIN, CS, CLK) and the 2.13
// inch e-paper (DIN, CLK, CS, DC, RST, BUSY). Each shell says how its own
// objects take a level; the helper source is the same Python for all of them
// (displayPython.ts) and the scripted helper does the same to the device
// without clocking every bit.

import { digits8Python, epaperPython, tm1637Python, type PinWrite } from "../devices/displayPython";
import type { SetupPin } from "../../export/pinSetupModel";
import type { SimBoard } from "../types";
import { epaperShowNative, segmentTextNative } from "./displayHelpers";
import type { PyValue } from "./eval";
import { setupPinOf, wiredOfType } from "./common";

/** One of the display's pins: the role the helper names it by, and the board pin it reaches. */
export type DisplayPin = { role: string; pin: SetupPin; input: boolean };

/** How a shell makes a display's pins ready and writes and reads them. */
export type PinStyle = {
  /** The helper's setup lines at the function's indent (one level), the indent the display's own lines take, and how they write a level and read BUSY. */
  open(pins: DisplayPin[]): { head: string[]; indent: string; write: PinWrite; read: (role: string) => string };
};

export function addPinDisplays(board: SimBoard, natives: Record<string, PyValue>, src: string[], style: PinStyle): void {
  const find = (type: string, roles: readonly (readonly [string, boolean])[]) => {
    const dev = wiredOfType(board, type)[0];
    const pins = dev ? roles.map(([role, input]) => ({ role, input, pin: setupPinOf(dev, role) })) : [];
    return dev && pins.length && pins.every((p) => p.pin) ? { dev, pins: pins as DisplayPin[] } : null;
  };

  const tm = find("tm1637-display", [["clk", false], ["dio", false]]);
  if (tm) {
    natives.tm1637_text = segmentTextNative("tm1637_text", tm.dev);
    const o = style.open(tm.pins);
    src.push("def tm1637_text(text):", "    # TM1637 4-digit display on two pins: up to 4 characters, a . lights the point of the one before it", ...o.head, ...tm1637Python(o.indent, o.write), "");
  }
  const digits = find("max7219-digits", [["din", false], ["cs", false], ["clk", false]]);
  if (digits) {
    natives.digits_text = segmentTextNative("digits_text", digits.dev);
    const o = style.open(digits.pins);
    src.push("def digits_text(text):", "    # MAX7219 8-digit module: up to 8 characters from 0-9 - E H L P and a space, a . lights the point of the one before it", ...o.head, ...digits8Python(o.indent, o.write), "");
  }
  const paper = find("epaper-2in13-v4", [["din", false], ["clk", false], ["cs", false], ["dc", false], ["rst", false], ["busy", true]]);
  if (paper) {
    natives.epaper_show = epaperShowNative(paper.dev);
    const o = style.open(paper.pins);
    src.push(
      "def epaper_show(pattern='stripes'):",
      "    # 2.13 inch e-paper: 'white', 'black', 'stripes' or 'box'; the picture changes only when the refresh ends, about 2 seconds, BUSY high meanwhile",
      ...o.head,
      ...epaperPython(o.indent, o.write, o.read("busy")),
      "",
    );
  }
}
