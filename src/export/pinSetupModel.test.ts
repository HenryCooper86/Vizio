import { describe, expect, it } from "vitest";
import { builder } from "../checks/testing";
import { CATALOG, getPart } from "../parts/catalog";
import { defaultSettings, resolvePins } from "../parts/types";
import type { PartDef, PinDef, SettingValues } from "../parts/types";
import {
  boardLanguage,
  NAME_CAP,
  pinNumber,
  pinSetupModel,
} from "./pinSetupModel";

const BOARDS = CATALOG.filter((p) => p.category === "Boards");

/** Every combination of a part's settings. */
function combos(part: PartDef): SettingValues[] {
  let out: SettingValues[] = [defaultSettings(part)];
  for (const s of part.settings ?? []) {
    const values: (boolean | number | string)[] =
      s.type === "boolean"
        ? [true, false]
        : s.type === "choice"
          ? s.options.map((o) => o.value)
          : [s.default];
    out = out.flatMap((o) => values.map((v) => ({ ...o, [s.id]: v })));
  }
  return out;
}
function ioPins(part: PartDef, settings: SettingValues): PinDef[] {
  return resolvePins(part, settings).filter((p) => p.kind === "io");
}
const pin = (type: string, id: string): PinDef => {
  const part = getPart(type)!;
  return resolvePins(part, defaultSettings(part)).find((p) => p.id === id)!;
};

describe("boardLanguage", () => {
  it("names a language for exactly the ten boards", () => {
    expect(BOARDS.map((b) => b.id).sort()).toEqual(
      [
        "arduino-nano",
        "arduino-uno-r3",
        "esp32-devkitc",
        "esp32-s3-devkitc-1",
        "pi-pico-2",
        "raspberry-pi-5",
        "rdk-s100",
        "rdk-x3",
        "rdk-x3-module",
        "rdk-x5",
      ],
    );
    for (const b of BOARDS) expect(boardLanguage(b.id)).not.toBeNull();
    expect(boardLanguage("hc-sr04")).toBeNull();
    expect(boardLanguage("toString")).toBeNull();
  });
  it("uses the language people use on each board", () => {
    expect(boardLanguage("arduino-uno-r3")).toBe("arduino");
    expect(boardLanguage("arduino-nano")).toBe("arduino");
    expect(boardLanguage("esp32-devkitc")).toBe("arduino");
    expect(boardLanguage("esp32-s3-devkitc-1")).toBe("arduino");
    expect(boardLanguage("pi-pico-2")).toBe("micropython");
    expect(boardLanguage("raspberry-pi-5")).toBe("gpiozero");
    for (const id of ["rdk-x3", "rdk-x3-module", "rdk-x5", "rdk-s100"])
      expect(boardLanguage(id)).toBe("hobot");
  });
});

describe("pinNumber over every io pin of every board", () => {
  for (const board of BOARDS) {
    it(`${board.id}: each pin has a number, unique, read from the right place`, () => {
      for (const settings of combos(board)) {
        const seen = new Map<string, string>();
        for (const p of ioPins(board, settings)) {
          const n = pinNumber(board.id, p);
          if (board.id === "rdk-s100" && p.id.startsWith("mcu")) {
            expect(n, p.id).toBeNull();
            continue;
          }
          expect(n, `${board.id} ${p.id}`).not.toBeNull();
          expect(seen.get(n!), `${n} twice on ${board.id}`).toBeUndefined();
          seen.set(n!, p.id);
          switch (board.id) {
            case "arduino-uno-r3":
            case "arduino-nano":
              expect(p.label.startsWith(n!.startsWith("A") ? n! : `D${n}`)).toBe(true);
              break;
            case "esp32-devkitc":
            case "esp32-s3-devkitc-1":
              expect(p.id).toBe(`gpio${n}`);
              expect(p.label).toMatch(new RegExp(`(IO|GPIO)${n}\\b`));
              break;
            case "pi-pico-2":
              expect(p.label.startsWith(`GP${n} (pin `)).toBe(true);
              break;
            case "raspberry-pi-5":
              expect(p.label.startsWith(`GPIO${n} (pin `)).toBe(true);
              break;
            default:
              expect(p.id).toBe(`pin${n}`);
              expect(p.label.endsWith(`(pin ${n})`)).toBe(true);
          }
        }
      }
    });
  }
  it("the S100 has mcu pins and they get no number", () => {
    const s100 = getPart("rdk-s100")!;
    const mcu = ioPins(s100, defaultSettings(s100)).filter((p) =>
      p.id.startsWith("mcu"),
    );
    expect(mcu.length).toBeGreaterThan(0);
  });
  it("pins the hand-checked spot values", () => {
    expect(pinNumber("arduino-uno-r3", pin("arduino-uno-r3", "d9"))).toBe("9");
    expect(pinNumber("arduino-uno-r3", pin("arduino-uno-r3", "a4"))).toBe("A4");
    expect(pinNumber("arduino-nano", pin("arduino-nano", "d0"))).toBe("0");
    expect(pinNumber("arduino-nano", pin("arduino-nano", "a7"))).toBe("A7");
    expect(pinNumber("esp32-devkitc", pin("esp32-devkitc", "gpio32"))).toBe("32");
    expect(pinNumber("pi-pico-2", pin("pi-pico-2", "pin20"))).toBe("15");
    expect(pinNumber("raspberry-pi-5", pin("raspberry-pi-5", "pin11"))).toBe("17");
    expect(pinNumber("rdk-x5", pin("rdk-x5", "pin11"))).toBe("11");
    expect(pinNumber("rdk-x5", pin("rdk-x5", "pin11"))).toBe("11");
  });
  it("gives non-io pins and unknown parts no number", () => {
    expect(pinNumber("arduino-uno-r3", pin("arduino-uno-r3", "5v"))).toBeNull();
    expect(pinNumber("hc-sr04", pin("arduino-uno-r3", "d9"))).toBeNull();
  });
});

// A design with the board and the parts, wired with the given list.
function uno() {
  const b = builder();
  const board = b.add("arduino-uno-r3");
  return { b, board };
}
const only = (d: ReturnType<typeof builder>["design"], board: string) => {
  const m = pinSetupModel(d, board)!;
  return m.pins;
};

describe("partner rules", () => {
  it("an input partner (the board drives it) is an output", () => {
    const { b, board } = uno();
    const s = b.add("hc-sr04");
    b.wire([board, "d9"], [s, "trig"]);
    const [p] = only(b.design, board);
    expect(p).toMatchObject({
      boardPin: "d9",
      number: "9",
      name: "HC_SR04_TRIG",
      mode: "output",
      note: null,
      bus: null,
      partners: [{ part: s, pin: "trig" }],
    });
  });
  it("an output partner is an input", () => {
    const { b, board } = uno();
    const s = b.add("hc-sr04");
    b.wire([board, "d10"], [s, "echo"]);
    expect(only(b.design, board)[0]).toMatchObject({
      number: "10",
      name: "HC_SR04_ECHO",
      mode: "input",
      note: null,
    });
  });
  it("a button alone is a pull-up", () => {
    const { b, board } = uno();
    const s = b.add("push-button-6mm");
    b.wire([board, "d2"], [s, "p1"]);
    expect(only(b.design, board)[0]).toMatchObject({
      mode: "pullup",
      note: null,
    });
  });
  it("inputs and outputs on one net: constant only, both-directions", () => {
    const { b, board } = uno();
    const s = b.add("hc-sr04");
    b.wire([board, "d9"], [s, "trig"]);
    const t = b.add("tcrt5000");
    b.wire([board, "d9"], [t, "do"]);
    expect(only(b.design, board)[0]).toMatchObject({
      mode: null,
      note: "both-directions",
      partners: [
        { part: s, pin: "trig" },
        { part: t, pin: "do" },
      ],
    });
  });
  it("a level-shifter channel: constant only, shifter", () => {
    const { b, board } = uno();
    const sh = b.add("level-shifter-bss138");
    b.wire([board, "d4"], [sh, "hv1"]);
    expect(only(b.design, board)[0]).toMatchObject({
      mode: null,
      note: "shifter",
      name: "LEVEL_SHIFTER_BSS138_HV1",
    });
  });
  it("another board's io pin: constant only, other-board with the pin", () => {
    const { b, board } = uno();
    const other = b.add("esp32-devkitc");
    b.wire([board, "d4"], [other, "gpio32"]);
    const p = only(b.design, board)[0];
    expect(p).toMatchObject({
      mode: null,
      note: "other-board",
      partners: [],
      otherBoard: { part: other, pin: "gpio32" },
    });
    expect(p.name).toMatch(/^[A-Z][A-Z0-9_]*$/);
  });
  it("a motor terminal on a board pin: note motor and no mode", () => {
    const { b, board } = uno();
    const m = b.add("tt-gear-motor");
    b.wire([board, "d5"], [m, "m1"]);
    expect(only(b.design, board)[0]).toMatchObject({
      mode: null,
      note: "motor",
    });
  });
  it("a Nano A6 gets analog-only and no mode", () => {
    const b = builder();
    const board = b.add("arduino-nano");
    const s = b.add("tcrt5000");
    b.wire([board, "a6"], [s, "ao"]);
    expect(only(b.design, board)[0]).toMatchObject({
      number: "A6",
      mode: null,
      note: "analog-only",
    });
  });
  it("ESP32 GPIO34 with a button: input, no internal pull-up", () => {
    const b = builder();
    const board = b.add("esp32-devkitc");
    const s = b.add("push-button-6mm");
    b.wire([board, "gpio34"], [s, "p1"]);
    expect(only(b.design, board)[0]).toMatchObject({
      number: "34",
      mode: "input",
      note: "no-internal-pullup",
    });
  });
  it("ESP32 GPIO34 never gets an output mode", () => {
    const b = builder();
    const board = b.add("esp32-devkitc");
    const s = b.add("hc-sr04");
    b.wire([board, "gpio34"], [s, "trig"]);
    expect(only(b.design, board)[0].mode).toBeNull();
  });
  it("an RDK button: input, no internal pull-up", () => {
    const b = builder();
    const board = b.add("rdk-x5");
    const s = b.add("push-button-6mm");
    b.wire([board, "pin11"], [s, "p1"]);
    expect(only(b.design, board)[0]).toMatchObject({
      number: "11",
      mode: "input",
      note: "no-internal-pullup",
    });
  });
  it("a Pico button is a pull-up", () => {
    const b = builder();
    const board = b.add("pi-pico-2");
    const s = b.add("push-button-6mm");
    b.wire([board, "pin20"], [s, "p1"]);
    expect(only(b.design, board)[0]).toMatchObject({
      number: "15",
      mode: "pullup",
    });
  });
  it("OLED SDA and SCL partners mark an I2C bus and no mode", () => {
    const { b, board } = uno();
    const o = b.add("ssd1306-oled-i2c");
    b.wire([board, "a4"], [o, "sda"]);
    b.wire([board, "a5"], [o, "scl"]);
    const [sda, scl] = only(b.design, board);
    expect(sda).toMatchObject({ number: "A4", bus: "i2c-sda", mode: null });
    expect(scl).toMatchObject({ number: "A5", bus: "i2c-scl", mode: null });
  });
  it("HC-05 RXD marks a serial bus", () => {
    const { b, board } = uno();
    const h = b.add("hc05-bluetooth");
    b.wire([board, "d1"], [h, "rxd"]);
    expect(only(b.design, board)[0]).toMatchObject({
      bus: "uart",
      mode: null,
    });
  });
  it("only the partners decide: a relay on an RDK I2C-capable pin is an output", () => {
    const b = builder();
    const board = b.add("rdk-x5");
    const r = b.add("relay-module-5v-1ch");
    b.rename(r, "Relay");
    b.wire([board, "pin3"], [r, "in"]);
    expect(only(b.design, board)[0]).toMatchObject({
      mode: "output",
      bus: null,
      name: "RELAY_IN",
    });
  });
});

describe("exclusions", () => {
  it("leaves out power, ground and unwired pins", () => {
    const { b, board } = uno();
    const s = b.add("hc-sr04");
    b.wire([board, "5v"], [s, "vcc"]);
    b.wire([board, "gnd1"], [s, "gnd"]);
    b.wire([board, "d9"], [s, "trig"]);
    const m = pinSetupModel(b.design, board)!;
    expect(m.pins.map((p) => p.boardPin)).toEqual(["d9"]);
    expect(m.unnumbered).toEqual([]);
  });
  it("lists a wired io pin with no number as unnumbered and gives it no constant", () => {
    const b = builder();
    const board = b.add("rdk-s100");
    const s = b.add("relay-module-5v-1ch");
    b.wire([board, "mcu5"], [s, "in"]);
    const m = pinSetupModel(b.design, board)!;
    expect(m.pins).toEqual([]);
    expect(m.unnumbered).toEqual(["mcu5"]);
  });
  it("returns null for a missing part or a part that is not a board", () => {
    const { b, board } = uno();
    const s = b.add("hc-sr04");
    expect(pinSetupModel(b.design, "nope")).toBeNull();
    expect(pinSetupModel(b.design, s)).toBeNull();
    expect(pinSetupModel(b.design, board)).toEqual({
      language: "arduino",
      pins: [],
      unnumbered: [],
    });
  });
  it("does not change the design", () => {
    const { b, board } = uno();
    const s = b.add("hc-sr04");
    b.wire([board, "d9"], [s, "trig"]);
    const before = JSON.stringify(b.design);
    pinSetupModel(b.design, board);
    expect(JSON.stringify(b.design)).toBe(before);
  });
});

describe("names", () => {
  it("falls back to the catalog id when the display name is Chinese", () => {
    const { b, board } = uno();
    const s = b.add("hc-sr04");
    b.rename(s, "超声波");
    b.wire([board, "d9"], [s, "trig"]);
    expect(only(b.design, board)[0].name).toBe("HC_SR04_TRIG");
  });
  it("uses the catalog id for an unrenamed part", () => {
    const { b, board } = uno();
    const s = b.add("push-button-6mm");
    b.wire([board, "d2"], [s, "p1"]);
    expect(only(b.design, board)[0].name).toBe("PUSH_BUTTON_6MM_1");
  });
  it("uses the maker's ASCII name", () => {
    const { b, board } = uno();
    const s = b.add("hc-sr04");
    b.rename(s, "Front eye");
    b.wire([board, "d9"], [s, "trig"]);
    expect(only(b.design, board)[0].name).toBe("FRONT_EYE_TRIG");
  });
  it("gives duplicates a _2 suffix and stays unique", () => {
    const { b, board } = uno();
    const s = b.add("push-button-6mm");
    b.rename(s, "Btn");
    b.wire([board, "d2"], [s, "p1"]);
    const t = b.add("push-button-6mm");
    b.rename(t, "Btn");
    b.wire([board, "d3"], [t, "p1"]);
    const names = only(b.design, board).map((p) => p.name);
    expect(names).toEqual(["BTN_1", "BTN_1_2"]);
  });
  it("caps names at 32 characters, keeping the suffix", () => {
    const { b, board } = uno();
    const long = "A very long robot sensor name that goes on";
    for (const [i, pinId] of ["d2", "d3"].entries()) {
      const s = b.add("hc-sr04");
      b.rename(s, long);
      b.wire([board, pinId], [s, "trig"]);
      void i;
    }
    const names = only(b.design, board).map((p) => p.name);
    expect(names.every((n) => n.length <= NAME_CAP)).toBe(true);
    expect(new Set(names).size).toBe(2);
    expect(names[1].endsWith("_2")).toBe(true);
  });
  it("is a valid identifier even when the name starts with a digit", () => {
    const { b, board } = uno();
    const s = b.add("hc-sr04");
    b.rename(s, "3D eye");
    b.wire([board, "d9"], [s, "trig"]);
    expect(only(b.design, board)[0].name).toMatch(/^[A-Z][A-Z0-9_]*$/);
  });
});
