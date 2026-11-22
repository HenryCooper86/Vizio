import { describe, expect, it } from "vitest";
import { builder } from "../checks/testing";
import { CATALOG, getPart } from "../parts/catalog";
import { defaultSettings, resolvePins } from "../parts/types";
import type { PartDef, PinDef, SettingValues } from "../parts/types";
import {
  boardLanguage,
  i2cBus,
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
/** The first pin of a part whose label is `text` or starts with "`text` (". */
const label = (type: string, text: string): string => {
  const part = getPart(type)!;
  const found = resolvePins(part, defaultSettings(part)).find(
    (p) => p.label === text || p.label.startsWith(`${text} (`),
  );
  if (!found) throw new Error(`${type} has no ${text}`);
  return found.id;
};
const pin = (type: string, id: string): PinDef => {
  const part = getPart(type)!;
  return resolvePins(part, defaultSettings(part)).find((p) => p.id === id)!;
};

describe("boardLanguage", () => {
  it("names a language for exactly the fourteen boards", () => {
    expect(BOARDS.map((b) => b.id).sort()).toEqual(
      [
        "arduino-mega-2560-r3",
        "arduino-nano",
        "arduino-uno-r3",
        "esp32-c3-devkitm-1",
        "esp32-devkitc",
        "esp32-s3-devkitc-1",
        "pi-pico-2",
        "pi-pico-w",
        "raspberry-pi-4",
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
    expect(boardLanguage("arduino-mega-2560-r3")).toBe("arduino");
    expect(boardLanguage("esp32-c3-devkitm-1")).toBe("arduino");
    expect(boardLanguage("pi-pico-w")).toBe("micropython");
    expect(boardLanguage("raspberry-pi-4")).toBe("gpiozero");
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
            case "arduino-mega-2560-r3":
              // Exact: D1 must not pass on D10's label ("D1/TX" is the Nano's D1).
              expect(p.label).toMatch(new RegExp(`^${n!.startsWith("A") ? n! : `D${n}`}(?![0-9])`));
              break;
            case "esp32-devkitc":
            case "esp32-s3-devkitc-1":
            case "esp32-c3-devkitm-1":
              expect(p.id).toBe(`gpio${n}`);
              expect(p.label).toMatch(new RegExp(`(IO|GPIO)${n}\\b`));
              break;
            case "pi-pico-2":
            case "pi-pico-w":
              expect(p.label.startsWith(`GP${n} (pin `)).toBe(true);
              break;
            case "raspberry-pi-5":
            case "raspberry-pi-4":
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
    expect(pinNumber("raspberry-pi-5", pin("raspberry-pi-5", "pin3"))).toBe("2");
    expect(pinNumber("pi-pico-2", pin("pi-pico-2", "pin1"))).toBe("0");
    expect(pinNumber("esp32-s3-devkitc-1", pin("esp32-s3-devkitc-1", "gpio8"))).toBe("8");
    expect(pinNumber("rdk-s100", pin("rdk-s100", "pin11"))).toBe("11");
    expect(pinNumber("rdk-x3", pin("rdk-x3", "pin11"))).toBe("11");
    expect(pinNumber("rdk-x3-module", pin("rdk-x3-module", "pin11"))).toBe("11");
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
  it("a button with its other side on GND is a pull-up", () => {
    const { b, board } = uno();
    const s = b.add("push-button-6mm");
    b.wire([board, "d2"], [s, "p1"]);
    b.wire([board, label("arduino-uno-r3", "GND")], [s, "p3"]);
    expect(only(b.design, board)[0]).toMatchObject({
      mode: "pullup",
      note: null,
    });
  });
  it("a button with its other side on 5V is an input with a pull-down note", () => {
    const { b, board } = uno();
    const s = b.add("push-button-6mm");
    b.wire([board, "d2"], [s, "p1"]);
    b.wire([board, label("arduino-uno-r3", "5V")], [s, "p3"]);
    expect(only(b.design, board)[0]).toMatchObject({
      mode: "input",
      note: "pull-down",
    });
  });
  it("a button whose other side is unwired: input and the far-side note", () => {
    const { b, board } = uno();
    const s = b.add("push-button-6mm");
    b.wire([board, "d2"], [s, "p1"]);
    expect(only(b.design, board)[0]).toMatchObject({
      mode: "input",
      note: "switch-far-side",
    });
  });
  it("a button between two board pins: the far side is unknown", () => {
    const { b, board } = uno();
    const s = b.add("push-button-6mm");
    b.wire([board, "d2"], [s, "p1"]);
    b.wire([board, "d3"], [s, "p3"]);
    const pins = only(b.design, board);
    expect(pins.map((p) => [p.boardPin, p.mode, p.note])).toEqual([
      ["d3", "input", "switch-far-side"],
      ["d2", "input", "switch-far-side"],
    ]);
  });
  it("a button across GND on one leg and 5V on the other leg of the far side: mixed", () => {
    const { b, board } = uno();
    const s = b.add("push-button-6mm");
    b.wire([board, "d2"], [s, "p1"]);
    b.wire([board, label("arduino-uno-r3", "GND")], [s, "p3"]);
    b.wire([board, label("arduino-uno-r3", "5V")], [s, "p4"]);
    expect(only(b.design, board)[0]).toMatchObject({
      mode: "input",
      note: "switch-far-side",
    });
  });
  it("relay contacts: COM's far side is NO and NC, NO's is COM", () => {
    const { b, board } = uno();
    const r = b.add("relay-module-5v-1ch");
    b.wire([board, "d2"], [r, "com"]);
    b.wire([board, label("arduino-uno-r3", "GND")], [r, "no"]);
    expect(only(b.design, board)[0]).toMatchObject({ mode: "pullup", note: null });

    const u = uno();
    const r2 = u.b.add("relay-module-5v-1ch");
    u.b.wire([u.board, "d2"], [r2, "no"]);
    u.b.wire([u.board, label("arduino-uno-r3", "5V")], [r2, "com"]);
    // NC on GND is never joined to NO: it doesn't count.
    u.b.wire([u.board, label("arduino-uno-r3", "GND")], [r2, "nc"]);
    expect(only(u.b.design, u.board)[0]).toMatchObject({ mode: "input", note: "pull-down" });

    const m = uno();
    const r3 = m.b.add("relay-module-5v-1ch");
    m.b.wire([m.board, "d2"], [r3, "com"]);
    m.b.wire([m.board, label("arduino-uno-r3", "GND")], [r3, "no"]);
    m.b.wire([m.board, label("arduino-uno-r3", "5V")], [r3, "nc"]);
    expect(only(m.b.design, m.board)[0]).toMatchObject({ mode: "input", note: "switch-far-side" });
  });
  it("a button and another part on one net: no mode, mixed-switch note", () => {
    const { b, board } = uno();
    const s = b.add("push-button-6mm");
    b.wire([board, "d2"], [s, "p1"]);
    b.wire([board, label("arduino-uno-r3", "GND")], [s, "p3"]);
    const t = b.add("hc-sr04");
    b.wire([board, "d2"], [t, "echo"]);
    expect(only(b.design, board)[0]).toMatchObject({ mode: null, note: "mixed-switch" });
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
  it("ESP32 GPIO34 with a button to GND: input, no internal pull-up", () => {
    const b = builder();
    const board = b.add("esp32-devkitc");
    const s = b.add("push-button-6mm");
    b.wire([board, "gpio34"], [s, "p1"]);
    b.wire([board, label("esp32-devkitc", "GND")], [s, "p3"]);
    expect(only(b.design, board)[0]).toMatchObject({
      number: "34",
      mode: "input",
      note: "no-internal-pullup",
    });
  });
  it("ESP32 GPIO34 with a button to 3V3: input and the pull-down note, no pull-up advice", () => {
    const b = builder();
    const board = b.add("esp32-devkitc");
    const s = b.add("push-button-6mm");
    b.wire([board, "gpio34"], [s, "p1"]);
    b.wire([board, label("esp32-devkitc", "3V3")], [s, "p3"]);
    expect(only(b.design, board)[0]).toMatchObject({
      number: "34",
      mode: "input",
      note: "pull-down",
    });
  });
  it("ESP32 GPIO34 never gets an output mode, and says why", () => {
    const b = builder();
    const board = b.add("esp32-devkitc");
    const s = b.add("hc-sr04");
    b.wire([board, "gpio34"], [s, "trig"]);
    expect(only(b.design, board)[0]).toMatchObject({
      mode: null,
      note: "input-only",
      noteAbout: { part: s, pin: "trig" },
    });
  });
  it("an RDK button to GND: input, no internal pull-up", () => {
    const b = builder();
    const board = b.add("rdk-x5");
    const s = b.add("push-button-6mm");
    b.wire([board, "pin11"], [s, "p1"]);
    b.wire([board, label("rdk-x5", "GND")], [s, "p3"]);
    expect(only(b.design, board)[0]).toMatchObject({
      number: "11",
      mode: "input",
      note: "no-internal-pullup",
    });
  });
  it("a Pico button to GND is a pull-up", () => {
    const b = builder();
    const board = b.add("pi-pico-2");
    const s = b.add("push-button-6mm");
    b.wire([board, "pin20"], [s, "p1"]);
    b.wire([board, label("pi-pico-2", "GND")], [s, "p3"]);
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
    for (const pinId of ["d2", "d3"]) {
      const s = b.add("hc-sr04");
      b.rename(s, long);
      b.wire([board, pinId], [s, "trig"]);
    }
    const names = only(b.design, board).map((p) => p.name);
    expect(names.every((n) => n.length <= NAME_CAP)).toBe(true);
    expect(new Set(names).size).toBe(2);
    expect(names[0].endsWith("_TRIG")).toBe(true);
    expect(names[1].endsWith("_TRIG_2")).toBe(true);
  });
  it("names an app-numbered second copy from the catalog id and its number", () => {
    const { b, board } = uno();
    const s1 = b.add("hc-sr04");
    const s2 = b.add("hc-sr04");
    expect(b.design.parts.find((p) => p.id === s2)!.name).toBe(
      `${getPart("hc-sr04")!.name} 2`,
    );
    b.wire([board, "d9"], [s1, "trig"]);
    b.wire([board, "d10"], [s2, "trig"]);
    expect(only(b.design, board).map((p) => [p.boardPin, p.name])).toEqual([
      ["d10", "HC_SR04_2_TRIG"],
      ["d9", "HC_SR04_TRIG"],
    ]);
  });
  it("cuts the part, never the pin label, to fit 32 characters", () => {
    const b = builder();
    const board = b.add("esp32-devkitc");
    b.add("ssd1306-oled-i2c");
    const o = b.add("ssd1306-oled-i2c");
    b.wire([board, "gpio21"], [o, "sda"]);
    expect(only(b.design, board)[0].name).toBe("SSD1306_OLED_I2C_2_SDA");
    const { b: u, board: ub } = uno();
    const s = u.add("hc-sr04");
    u.rename(s, "A very long robot sensor name that goes on");
    u.wire([ub, "d9"], [s, "trig"]);
    const name = only(u.design, ub)[0].name;
    expect(name.length).toBeLessThanOrEqual(NAME_CAP);
    expect(name).toMatch(/^A_VERY_LONG_ROBOT_[A-Z_]*[A-Z]_TRIG$/);
    expect(name).not.toContain("__");
  });
  it("is a valid identifier even when the name starts with a digit", () => {
    const { b, board } = uno();
    const s = b.add("hc-sr04");
    b.rename(s, "3D eye");
    b.wire([board, "d9"], [s, "trig"]);
    expect(only(b.design, board)[0].name).toMatch(/^[A-Z][A-Z0-9_]*$/);
  });
});

describe("i2cBus", () => {
  const table: [string, string, ReturnType<typeof i2cBus>][] = [
    ["pi-pico-2", "4", { controller: "I2C0", line: "sda", bus: 0 }],
    ["pi-pico-2", "5", { controller: "I2C0", line: "scl", bus: 0 }],
    ["pi-pico-2", "6", null],
    ["raspberry-pi-5", "2", { controller: "I2C1", line: "sda", bus: 1 }],
    ["raspberry-pi-5", "3", { controller: "I2C1", line: "scl", bus: 1 }],
    ["raspberry-pi-5", "4", null],
    ["rdk-x3", "3", { controller: "I2C0", line: "sda" }],
    ["rdk-x3", "5", { controller: "I2C0", line: "scl" }],
    ["rdk-x3", "27", null],
    ["rdk-x3-module", "3", { controller: "I2C0", line: "sda" }],
    ["rdk-x3-module", "5", { controller: "I2C0", line: "scl" }],
    ["rdk-x3-module", "27", null],
    ["rdk-x5", "3", { controller: "I2C5", line: "sda" }],
    ["rdk-x5", "5", { controller: "I2C5", line: "scl" }],
    ["rdk-x5", "27", { controller: "I2C0", line: "sda" }],
    ["rdk-x5", "28", { controller: "I2C0", line: "scl" }],
    ["rdk-s100", "3", { controller: "I2C5", line: "sda" }],
    ["rdk-s100", "5", { controller: "I2C5", line: "scl" }],
    ["rdk-s100", "27", { controller: "I2C4", line: "sda" }],
    ["rdk-s100", "28", { controller: "I2C4", line: "scl" }],
    ["arduino-uno-r3", "18", null],
  ];
  for (const [type, n, want] of table)
    it(`${type} ${n}`, () => expect(i2cBus(type, n)).toEqual(want));

  // The map covers exactly the board pins the catalog marks with I2C caps
  // (spec §4 Scope), in every settings combination.
  for (const board of BOARDS)
    it(`matches the catalog's I2C caps (${board.id})`, () => {
      for (const settings of combos(board))
        for (const pin of resolvePins(board, settings)) {
          const n = pinNumber(board.id, pin);
          if (n === null) continue;
          const line = i2cBus(board.id, n);
          const cap = (pin.caps ?? []).find((c) => c === "i2c-sda" || c === "i2c-scl");
          const mapped = boardLanguage(board.id) !== "arduino";
          if (!cap || !mapped) expect(line, `${pin.id}`).toBeNull();
          else expect(line?.line, `${pin.id}`).toBe(cap === "i2c-sda" ? "sda" : "scl");
        }
    });
});
