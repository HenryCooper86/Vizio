// The five SPI colour screens (R198), one model with each controller's
// geometry and command set from screenMath.ts. What the code sends is
// decoded, not assumed: bytes reach it bit by bit (SCK's rising edges while CS
// is low, MOSI the bit, MSB first, as SPI mode 0 clocks them), a whole buffer
// at a time (`spiWrite`, the board's SPI port), or a command at a time from a
// scripted shell (`screenCommand`). DC low makes a byte a command, high its
// data or a pixel's.
//
// After a reset the chip is asleep and its display off: "The display remains
// the blank state in Sleep In –mode" (ST7789VW datasheet), and the SSD1351
// starts in "Sleep mode On (Display OFF)". So the glass shows nothing until
// the code wakes it: SLPOUT and DISPON, or AFh. Pixels before a pixel format
// is set are 3 bytes on the DCS chips (COLMOD's power-on default is 18
// bits/pixel: "Power On Sequence 18bit/pixel", ST7789VW; "3'b110", GC9A01A;
// taken the same for the ST7735R and the ILI9341, an estimate) and 2 on the
// SSD1351 ("65k color [reset]").
//
// Not modelled, and said so: the orientation and colour-order bits (MADCTL,
// the SSD1351's remap), so the glass shows column 0 at the left and row 0 at
// the top in RGB565 as the code sends it (which way up a module's glass reads
// its RAM is its maker's choice, as for the MAX7219, R176); inversion
// (INVON); the vertical address mode; reading back; and the touch panel and
// the SD card on the boards that have them.

import type { DeviceFactory, Drive, SceneKnob, SimVisual } from "../types";
import { valueOf } from "./drive";
import { DCS, SCREEN_SPECS, SSD1351, rgb565, type ScreenType } from "./screenMath";

export const spiScreen = (type: ScreenType): DeviceFactory => (ctx) => {
  const spec = SCREEN_SPECS[type];
  const dcs = spec.protocol === "dcs";
  const pixels = new Uint16Array(spec.width * spec.height);
  let version = 0;
  let dirty = false; // a pixel changed since `version` last moved

  // The interface: CS and DC as the code last set them, the reset line, the bit shifter.
  let cs = 1;
  let dc = 0;
  let held = false; // RST low
  let sck = 0;
  let mosi = 0;
  let shift = 0;
  let bits = 0;
  let backlight: Drive = { kind: "float" };

  // The controller.
  let asleep = true;
  let on = false;
  let bytesPerPixel: number = spec.resetBytes;
  let locked = false;
  let cur: number | null = null;
  let params: number[] = [];
  let writing = false;
  let partial: number[] = [];
  let c0 = 0;
  let c1 = 0;
  let r0 = 0;
  let r1 = 0;
  let col = 0;
  let row = 0;

  const fullWindow = () => {
    c0 = spec.colStart;
    c1 = spec.colStart + spec.width - 1;
    r0 = spec.rowStart;
    r1 = spec.rowStart + spec.height - 1;
  };
  const reset = () => {
    asleep = true;
    on = false;
    bytesPerPixel = spec.resetBytes;
    locked = false;
    cur = null;
    params = [];
    writing = false;
    partial = [];
    fullWindow();
  };
  reset();

  const startWrite = () => {
    writing = true;
    partial = [];
    col = c0;
    row = r0;
  };
  const putPixel = (colour: number) => {
    const x = col - spec.colStart;
    const y = row - spec.rowStart;
    if (x >= 0 && x < spec.width && y >= 0 && y < spec.height && pixels[y * spec.width + x] !== colour) {
      pixels[y * spec.width + x] = colour;
      dirty = true;
    }
    if (++col > c1) {
      col = c0;
      if (++row > r1) row = r0;
    }
  };

  const command = (c: number) => {
    // "The locked OLED driver IC MCU interface prohibits all commands and memory access except the FDh command."
    if (!dcs && locked && c !== SSD1351.LOCK) {
      cur = null;
      writing = false;
      return;
    }
    cur = c;
    params = [];
    writing = false;
    partial = [];
    if (dcs) {
      if (c === DCS.SWRESET) reset();
      else if (c === DCS.SLPIN) asleep = true;
      else if (c === DCS.SLPOUT) asleep = false;
      else if (c === DCS.DISPOFF) on = false;
      else if (c === DCS.DISPON) on = true;
      else if (c === DCS.RAMWR) startWrite();
    } else {
      if (c === SSD1351.SLEEP_ON) on = false;
      else if (c === SSD1351.SLEEP_OFF) {
        on = true;
        asleep = false;
      } else if (c === SSD1351.WRITE) startWrite();
    }
  };

  const data = (b: number) => {
    if (cur === null) return;
    if (writing) {
      partial.push(b);
      if (partial.length < bytesPerPixel) return;
      const [p0, p1, p2] = partial;
      partial = [];
      // 2 bytes: R4..R0 G5..G3, then G2..G0 B4..B0; 3 bytes: a byte a colour, its top six bits (ILI9341 datasheet, "RGB 6-6-6").
      putPixel(bytesPerPixel === 2 ? ((p0 << 8) | p1) & 0xffff : rgb565(p0, p1, p2));
      return;
    }
    params.push(b);
    if (dcs) {
      if ((cur === DCS.CASET || cur === DCS.RASET) && params.length === 4) {
        const start = (params[0] << 8) | params[1];
        const end = (params[2] << 8) | params[3];
        if (cur === DCS.CASET) [c0, c1] = [start, end];
        else [r0, r1] = [start, end];
      } else if (cur === DCS.COLMOD && params.length === 1) {
        // The low three bits: 101 is 16 bits a pixel, 110 is 18.
        if ((b & 0x07) === 0x05) bytesPerPixel = 2;
        else if ((b & 0x07) === 0x06) bytesPerPixel = 3;
      }
      return;
    }
    if ((cur === SSD1351.COLUMN || cur === SSD1351.ROW) && params.length === 2) {
      if (cur === SSD1351.COLUMN) [c0, c1] = [params[0] & 0x7f, params[1] & 0x7f];
      else [r0, r1] = [params[0] & 0x7f, params[1] & 0x7f];
    } else if (cur === SSD1351.REMAP && params.length === 1) {
      // "A[7:6] Set Color Depth, 00b / 01b: 65k color [reset], 10b: 262k color"; the third, 16-bit format 2, isn't modelled.
      const depth = (b >> 6) & 0x03;
      bytesPerPixel = depth === 2 ? 3 : 2;
    } else if (cur === SSD1351.LOCK && params.length === 1) {
      if (b === SSD1351.LOCK_ALL) locked = true;
      else if (b === SSD1351.UNLOCK) locked = false;
    }
  };

  const feed = (b: number, isData: boolean) => {
    if (isData) data(b & 0xff);
    else command(b & 0xff);
  };
  const touched = () => {
    if (!dirty) return;
    dirty = false;
    version++;
  };

  const level = (d: Drive) => (valueOf(d) ?? 0) >= 0.5;
  const light = (): number => {
    if (!on || asleep || held) return 0;
    if (!spec.backlight) return 1;
    if (backlight.kind === "float") return spec.backlight.open === "on" ? 1 : 0;
    return valueOf(backlight) ?? 0;
  };

  return {
    type,
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [];
    },
    setScene() {},
    write(pin, drive) {
      if (spec.backlight && pin === spec.backlight.pin) {
        backlight = drive;
        return;
      }
      // A released (floating) CS is taken as not selected, and a released RST as not resetting.
      const high = drive.kind === "float" ? pin === "cs" || pin === "rst" : level(drive);
      if (pin === "cs") {
        cs = high ? 1 : 0;
        if (high) bits = 0; // CS high ends the byte in progress
      } else if (pin === "dc") dc = high ? 1 : 0;
      else if (pin === "mosi") mosi = high ? 1 : 0;
      else if (pin === "rst") {
        if (!high) {
          if (!held) reset();
          held = true;
        } else held = false;
      } else if (pin === "sck") {
        const rising = high && !sck;
        sck = high ? 1 : 0;
        if (rising && !cs && !held) {
          shift = ((shift << 1) | mosi) & 0xff;
          if (++bits === 8) {
            bits = 0;
            feed(shift, dc === 1);
            touched();
          }
        }
      }
    },
    read: () => null,
    spiWrite(bytes) {
      if (cs || held) return;
      for (let i = 0; i < bytes.length; i++) feed(bytes[i], dc === 1);
      touched();
    },
    screenCommand(c, bytes) {
      if (held) return;
      feed(c, false);
      for (let i = 0; i < bytes.length; i++) feed(bytes[i], true);
      touched();
    },
    tick() {},
    visual: (): SimVisual => ({ kind: "screen", width: spec.width, height: spec.height, round: spec.round, light: light(), pixels, version }),
  };
};
