import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { builder } from "../checks/testing";
import { obstacleCar } from "../examples/obstacleCar";
import { pinSetupMessages } from "../i18n/export";
import { strayEnglish } from "../i18n/testing";
import type { Lang } from "../i18n/lang";
import { pinSetup } from "./pinSetup";

const hasPython = spawnSync("python3", ["--version"]).status === 0;

// Code the maker types and library names: allowed inside Chinese comments.
const CODE_WORDS = [
  "Wire", "begin", "Serial", "SoftwareSerial", "Serial1", "Serial2", "SERIAL_8N1", "analogRead",
  "machine", "UART", "ls", "dev", "tty", "Pin", "Hobot", "gpiozero", "INPUT_PULLUP",
  "rxPin", "txPin", "sda", "scl", "bus", "baud", "tx", "rx",
  "raspi-config", "i2c_arm", "smbus2", "SMBus",
];

function carBoard(lang: Lang = "en") {
  const d = obstacleCar(lang);
  return { d, board: d.parts.find((p) => p.type === "arduino-uno-r3")!.id };
}
const NAME: Record<Lang, string> = { en: "Test robot", zh: "测试机器人" };
function pico(lang: Lang = "en") {
  const b = builder();
  const board = b.add("pi-pico-2");
  const btn = b.add("push-button-6mm");
  const oled = b.add("ssd1306-oled-i2c");
  b.wire([board, "pin20"], [btn, "p1"]);
  b.wire([board, "pin3"], [btn, "p3"]);
  b.wire([board, "pin6"], [oled, "sda"]);
  b.wire([board, "pin7"], [oled, "scl"]);
  b.wire([board, "pin36"], [oled, "vcc"]);
  b.wire([board, "pin38"], [oled, "gnd"]);
  return { d: { ...b.design, name: NAME[lang] }, board };
}
function pi5(lang: Lang = "en") {
  const b = builder();
  const board = b.add("raspberry-pi-5");
  const s = b.add("hc-sr04");
  const oled = b.add("ssd1306-oled-i2c");
  b.wire([board, "pin11"], [s, "trig"]);
  b.wire([board, "pin13"], [s, "echo"]);
  b.wire([board, "pin2"], [s, "vcc"]);
  b.wire([board, "pin6"], [s, "gnd"]);
  b.wire([board, "pin3"], [oled, "sda"]);
  b.wire([board, "pin5"], [oled, "scl"]);
  b.wire([board, "pin1"], [oled, "vcc"]);
  b.wire([board, "pin9"], [oled, "gnd"]);
  return { d: { ...b.design, name: NAME[lang] }, board };
}
function rdk(lang: Lang = "en") {
  const b = builder();
  const board = b.add("rdk-x5");
  const r = b.add("relay-module-5v-1ch");
  const oled = b.add("ssd1306-oled-i2c");
  b.wire([board, "pin11"], [r, "in"]);
  b.wire([board, "pin3"], [oled, "sda"]);
  b.wire([board, "pin5"], [oled, "scl"]);
  b.wire([board, "pin1"], [oled, "vcc"]);
  b.wire([board, "pin9"], [oled, "gnd"]);
  return { d: { ...b.design, name: NAME[lang] }, board };
}
/** A board with an OLED's SDA and SCL on the given pin ids (null: not wired). */
function oledOn(type: string, sda: string | null, scl: string | null, settings?: Record<string, string>) {
  const b = builder();
  const board = b.add(type, settings);
  const o = b.add("ssd1306-oled-i2c");
  if (sda) b.wire([board, sda], [o, "sda"]);
  if (scl) b.wire([board, scl], [o, "scl"]);
  return { d: b.design, board };
}
function esp(lang: Lang = "en") {
  const b = builder();
  const board = b.add("esp32-devkitc");
  const btn = b.add("push-button-6mm");
  b.wire([board, "gpio34"], [btn, "p1"]);
  b.wire([board, "gnd1"], [btn, "p3"]);
  return { d: { ...b.design, name: NAME[lang] }, board };
}

const CASES: [string, () => { d: ReturnType<typeof builder>["design"]; board: string }, Lang][] = [
  ["car-en", () => carBoard("en"), "en"],
  ["car-zh", () => carBoard("zh"), "zh"],
  ["pico-en", () => pico("en"), "en"],
  ["pico-zh", () => pico("zh"), "zh"],
  ["pi5-en", () => pi5("en"), "en"],
  ["pi5-zh", () => pi5("zh"), "zh"],
  ["rdk-x5-en", () => rdk("en"), "en"],
  ["rdk-x5-zh", () => rdk("zh"), "zh"],
  ["esp32-en", () => esp("en"), "en"],
  ["esp32-zh", () => esp("zh"), "zh"],
];

describe("golden outputs", () => {
  for (const [name, make, lang] of CASES) {
    it(name, async () => {
      const { d, board } = make();
      const out = pinSetup(d, board, lang)!;
      await expect(out.code).toMatchFileSnapshot(`./__fixtures__/pinSetup/${name}.txt`);
    });
  }
});

describe("result", () => {
  it("names the language and a safe filename", () => {
    const { d, board } = carBoard();
    const out = pinSetup(d, board, "en")!;
    expect(out.language).toBe("arduino");
    expect(out.filename).toMatch(/^[a-z0-9-]+-arduino-uno-r3\.ino$/);
    const p = pico();
    const o = pinSetup(p.d, p.board, "en")!;
    expect(o.language).toBe("micropython");
    expect(o.filename).toMatch(/\.py$/);
  });
  it("is null for a part that is not a board", () => {
    const { d } = carBoard();
    const sensor = d.parts.find((p) => p.type === "hc-sr04")!.id;
    expect(pinSetup(d, sensor, "en")).toBeNull();
    expect(pinSetup(d, "nope", "en")).toBeNull();
  });
});

describe("header", () => {
  it("shows the count line only when the checks return warnings", () => {
    const b = builder();
    const board = b.add("arduino-uno-r3");
    const s = b.add("hc-sr04");
    b.wire([board, "d9"], [s, "trig"]);
    expect(runChecks(b.design, "en").length).toBeGreaterThan(0);
    expect(pinSetup(b.design, board, "en")!.code).toMatch(/to finish|problem/);
    expect(pinSetup(b.design, board, "zh")!.code).toMatch(/待完成|问题/);
    const e = builder();
    const eb = e.add("arduino-uno-r3");
    expect(runChecks(e.design, "en")).toEqual([]);
    const code = pinSetup(e.design, eb, "en")!.code;
    expect(code).not.toMatch(/to finish|problem/);
    expect(code).toContain("Made by Vizio from your wiring. Check each pin against your board before running.");
  });
  for (const [what, br] of [
    ["\\n", "\n"],
    ["\\r", "\r"],
    ["\\r\\n", "\r\n"],
    ["U+2028", "\u2028"],
    ["U+2029", "\u2029"],
    ["U+0085", "\u0085"],
  ] as const)
    for (const board of ["arduino-uno-r3", "raspberry-pi-5"] as const)
      it(`cannot be broken out of by a name with ${what} (${board})`, () => {
        // "ev-il" can only come from the names: identifiers turn the dash into "_".
        const b = builder();
        const bd = b.add(board);
        const s = b.add("hc-sr04");
        b.rename(s, `x${br}int ev-il;`);
        b.rename(bd, `y${br}int ev-il;`);
        b.wire([bd, board === "raspberry-pi-5" ? "pin11" : "d9"], [s, "trig"]);
        const d = { ...b.design, name: `z${br}int ev-il;` };
        const code = pinSetup(d, bd, "en")!.code;
        expect(code).not.toMatch(/[\r\u2028\u2029\u0085]/);
        const c = board === "raspberry-pi-5" ? "#" : "//";
        const lines = code.split("\n");
        expect(lines.slice(0, 2).every((l) => l.startsWith(c) && l.includes("ev-il"))).toBe(true);
        const hits = lines.filter((x) => x.includes("ev-il"));
        expect(hits.length).toBe(3);
        // Every line with the name is a comment line, or code with the name in its trailing comment.
        for (const l of hits) {
          const mark = l.indexOf(c);
          expect(mark >= 0 && mark < l.indexOf("ev-il"), l).toBe(true);
          expect(l.startsWith(c) || /^[A-Za-z_][^#/]*;?  (#|\/\/) /.test(l), l).toBe(true);
        }
      });
  it("drops a trailing backslash, which would join the next line to a // comment", () => {
    const b = builder();
    const board = b.add("arduino-uno-r3");
    b.rename(board, "Motor\\");
    const s = b.add("hc-sr04");
    b.rename(s, "Motor\\");
    b.wire([board, "d9"], [s, "trig"]);
    const t = b.add("tcrt5000");
    b.rename(t, "Eye??/");
    b.wire([board, "d10"], [t, "do"]);
    const code = pinSetup({ ...b.design, name: "Motor\\" }, board, "en")!.code;
    const lines = code.split("\n");
    expect(lines.filter((l) => /\\\s*$|\?\?\/\s*$/.test(l))).toEqual([]);
    expect(lines).toContain("// Design: Motor");
    expect(lines).toContain("// Board: Motor");
    // Every line outside a comment is code that stands on its own.
    const codeLines = lines.map((l) => l.split("//")[0].trim()).filter(Boolean);
    expect(codeLines).toEqual([
      "const int EYE_DO = 10;",
      "const int MOTOR_TRIG = 9;",
      "void setup() {",
      "pinMode(EYE_DO, INPUT);",
      "pinMode(MOTOR_TRIG, OUTPUT);",
      "}",
      "void loop() {",
      "}",
    ]);
  });
});

describe("count line", () => {
  it("says Finish for to-finish notes and Fix for problems", () => {
    const en = pinSetupMessages.en;
    expect(en.countLine(0, 1)).toBe("This design still has 1 to finish. Finish it first.");
    expect(en.countLine(0, 3)).toBe("This design still has 3 to finish. Finish them first.");
    expect(en.countLine(1, 0)).toBe("This design still has 1 problem. Fix it first.");
    expect(en.countLine(2, 0)).toBe("This design still has 2 problems. Fix them first.");
    expect(en.countLine(2, 1)).toBe("This design still has 2 problems and 1 to finish. Fix them first.");
  });
  it("spaces the numbers the same way in Chinese", () => {
    const zh = pinSetupMessages.zh;
    expect(zh.countLine(2, 1)).toBe("这个设计还有 2 个问题和 1 项待完成，请先解决。");
    expect(zh.countLine(1, 0)).toBe("这个设计还有 1 个问题，请先解决。");
    expect(zh.countLine(0, 2)).toBe("这个设计还有 2 项待完成，请先完成。");
  });
});

describe("switch modes follow the far side", () => {
  const uno = (far: "GND" | "5V" | null) => {
    const b = builder();
    const board = b.add("arduino-uno-r3");
    const s = b.add("push-button-6mm");
    b.wire([board, "d2"], [s, "p1"]);
    if (far) b.wire([board, far === "GND" ? "gnd1" : "5v"], [s, "p3"]);
    return pinSetup(b.design, board, "en")!.code;
  };
  it("Uno D2 with a button to GND: INPUT_PULLUP", () => {
    expect(uno("GND")).toContain("pinMode(PUSH_BUTTON_6MM_1, INPUT_PULLUP);");
  });
  it("Uno D2 with a button to 5V: INPUT and a pull-down note, never INPUT_PULLDOWN", () => {
    const code = uno("5V");
    expect(code).toContain("pinMode(PUSH_BUTTON_6MM_1, INPUT);");
    expect(code).toContain("// add a 10 kΩ pull-down resistor to GND");
    expect(code).not.toMatch(/PULLUP|PULLDOWN|PULL_DOWN/);
    const b = builder();
    const board = b.add("arduino-uno-r3");
    const s = b.add("push-button-6mm");
    b.wire([board, "d2"], [s, "p1"]);
    b.wire([board, "5v"], [s, "p3"]);
    expect(pinSetup(b.design, board, "zh")!.code).toContain("// 请外接 10 kΩ 下拉电阻到 GND");
  });
  it("Uno D2 with the far side unwired: INPUT and the far-side note", () => {
    const code = uno(null);
    expect(code).toContain("pinMode(PUSH_BUTTON_6MM_1, INPUT);");
    expect(code).toContain(
      "// wire the button's other side to GND (then use a pull-up) or to a supply (then add a pull-down)",
    );
    expect(code).not.toContain("INPUT_PULLUP");
  });
  it("ESP32 GPIO34 with a button to 3V3: INPUT and the pull-down note, no pull-up advice", () => {
    const b = builder();
    const board = b.add("esp32-devkitc");
    const s = b.add("push-button-6mm");
    b.wire([board, "gpio34"], [s, "p1"]);
    b.wire([board, "3v3"], [s, "p3"]);
    const code = pinSetup(b.design, board, "en")!.code;
    expect(code).toContain("pinMode(PUSH_BUTTON_6MM_1, INPUT);");
    expect(code).toContain("pull-down resistor to GND");
    expect(code).not.toMatch(/pull-up|PULLUP|PULLDOWN/);
  });
  it("RDK with a button to GND: GPIO.IN and the pull-up note", () => {
    const b = builder();
    const board = b.add("rdk-x5");
    const s = b.add("push-button-6mm");
    b.wire([board, "pin11"], [s, "p1"]);
    b.wire([board, "pin9"], [s, "p3"]);
    const code = pinSetup(b.design, board, "en")!.code;
    expect(code).toContain("GPIO.setup(PUSH_BUTTON_6MM_1, GPIO.IN)");
    expect(code).toContain("add a 10 kΩ pull-up resistor");
  });
  it("Pico with a button to 3V3: Pin.IN, never PULL_DOWN (RP2350 erratum E9)", () => {
    const b = builder();
    const board = b.add("pi-pico-2");
    const s = b.add("push-button-6mm");
    b.wire([board, "pin20"], [s, "p1"]);
    b.wire([board, "pin36"], [s, "p3"]);
    const code = pinSetup(b.design, board, "en")!.code;
    expect(code).toContain("push_button_6mm_1 = Pin(PUSH_BUTTON_6MM_1, Pin.IN)");
    expect(code).not.toMatch(/PULL_DOWN|PULL_UP/);
    // E9: only a pull-down of "8.2 kΩ or less" holds the pin low, so no 10 kΩ.
    expect(code).toContain(
      "# add a pull-down resistor of 8.2 kΩ or less to GND (RP2350 erratum E9)",
    );
    expect(code).not.toContain("10 kΩ");
    expect(pinSetup(b.design, board, "zh")!.code).toContain(
      "# 请外接不大于 8.2 kΩ 的下拉电阻到 GND（RP2350 勘误 E9）",
    );
  });
});

describe("a switch that puts a supply above the pin's limit", () => {
  function picoVbus() {
    const b = builder();
    const board = b.add("pi-pico-2");
    const s = b.add("push-button-6mm");
    b.wire([board, "pin20"], [s, "p1"]);
    b.wire([board, "pin40"], [s, "p3"]);
    return { b, board };
  }
  it("Pico GP15 to VBUS: Pin.IN with the switch-over note, no pull-down advice", () => {
    const { b, board } = picoVbus();
    const en = pinSetup(b.design, board, "en")!.code;
    expect(en).toContain("push_button_6mm_1 = Pin(PUSH_BUTTON_6MM_1, Pin.IN)");
    expect(en).toContain(
      "# wire the switch's other side to GND instead (then use a pull-up): that supply is more than this pin can take",
    );
    expect(en).not.toMatch(/pull-down|PULL_DOWN|PULL_UP|10 kΩ/);
    const zh = pinSetup(b.design, board, "zh")!.code;
    expect(zh).toContain("push_button_6mm_1 = Pin(PUSH_BUTTON_6MM_1, Pin.IN)");
    expect(zh).toContain("# 请改把开关的另一侧接到 GND（然后使用上拉）：那个电源超出了这个引脚能承受的电压");
    expect(zh).not.toContain("下拉");
  });
  it("a relay with NO on VBUS and NC on GND is over too", () => {
    const b = builder();
    const board = b.add("pi-pico-2");
    const r = b.add("relay-module-5v-1ch");
    b.wire([board, "pin20"], [r, "com"]);
    b.wire([board, "pin40"], [r, "no"]);
    b.wire([board, "pin38"], [r, "nc"]);
    expect(pinSetup(b.design, board, "en")!.code).toContain("more than this pin can take");
  });
});

describe("why a pin has no mode", () => {
  it("an input on an input-only ESP32 pin", () => {
    const b = builder();
    const board = b.add("esp32-devkitc");
    const s = b.add("hc-sr04");
    b.wire([board, "gpio34"], [s, "trig"]);
    const code = pinSetup(b.design, board, "en")!.code;
    expect(code).toContain("// input-only pin: it can't drive HC-SR04 ultrasonic sensor · Trig");
    expect(code).not.toContain("pinMode(");
    expect(pinSetup(b.design, board, "zh")!.code).toContain("HC-SR04 ultrasonic sensor · Trig");
  });
  it("a button and another part on one net", () => {
    const b = builder();
    const board = b.add("arduino-uno-r3");
    const s = b.add("push-button-6mm");
    b.wire([board, "d2"], [s, "p1"]);
    b.wire([board, "gnd1"], [s, "p3"]);
    const t = b.add("hc-sr04");
    b.wire([board, "d2"], [t, "echo"]);
    const code = pinSetup(b.design, board, "en")!.code;
    expect(code).toContain("// this pin's net mixes a button and other parts: set the mode yourself");
    expect(code).not.toContain("pinMode(");
  });
});

describe("filename", () => {
  it("names each board's file after the placed board, so two of a type differ", () => {
    const b = builder();
    const one = b.add("arduino-uno-r3");
    const two = b.add("arduino-uno-r3");
    const d = { ...b.design, name: "Rover" };
    expect(pinSetup(d, one, "en")!.filename).toBe("rover-arduino-uno-r3.ino");
    expect(pinSetup(d, two, "en")!.filename).toBe("rover-arduino-uno-r3-2.ino");
  });
  it("keeps them apart when the boards' names have no ASCII", () => {
    const b = builder();
    const one = b.add("arduino-uno-r3");
    const two = b.add("arduino-uno-r3");
    b.rename(one, "主板");
    b.rename(two, "主板");
    const d = { ...b.design, name: "Rover" };
    const names = [pinSetup(d, one, "en")!.filename, pinSetup(d, two, "en")!.filename];
    expect(names[0]).toBe("rover-arduino-uno-r3.ino");
    expect(new Set(names).size).toBe(2);
  });
});

describe("python", () => {
  const py: [string, () => { d: ReturnType<typeof builder>["design"]; board: string }][] = [
    ["pico", pico],
    ["pi5", pi5],
    ["rdk", rdk],
  ];
  for (const lang of ["en", "zh"] as Lang[])
    for (const [name, make] of py)
      it.skipIf(!hasPython)(`parses ${name} ${lang} (needs python3 on PATH; install it to run this check)`, () => {
        const { d, board } = make();
        const r = spawnSync("python3", ["-c", "import ast,sys; ast.parse(sys.stdin.read())"], {
          input: pinSetup(d, board, lang)!.code,
          encoding: "utf8",
        });
        expect(r.stderr).toBe("");
        expect(r.status).toBe(0);
      });
});

describe("arduino structure", () => {
  const cases = [() => carBoard(), () => esp()];
  it("leaves nothing but comments and code: every line closes", () => {
    const { d, board } = carBoard();
    for (const l of pinSetup(d, board, "en")!.code.split("\n")) expect(l.endsWith("\\")).toBe(false);
  });
  for (const make of cases)
    it(`is well formed (${make().board})`, () => {
      const { d, board } = make();
      const code = pinSetup(d, board, "en")!.code;
      const open = (code.match(/{/g) ?? []).length;
      expect(open).toBe((code.match(/}/g) ?? []).length);
      expect(code).toContain("void setup()");
      expect(code).toContain("void loop()");
      const consts = [...code.matchAll(/^const int ([A-Z0-9_]+) = /gm)].map((m) => m[1]);
      expect(consts.length).toBeGreaterThan(0);
    });
  it("has a pinMode line for every constant that has a mode", () => {
    const { d, board } = carBoard();
    const code = pinSetup(d, board, "en")!.code;
    for (const n of ["L298N_IN1", "L298N_IN2", "L298N_IN3", "L298N_IN4", "HC_SR04_TRIG", "HC_SR04_ECHO"])
      expect(code).toMatch(new RegExp(`pinMode\\(${n}, (OUTPUT|INPUT)\\);`));
  });
  it("gives the input-only ESP32 pin plain INPUT and the pull-up note", () => {
    const { d, board } = esp();
    const code = pinSetup(d, board, "en")!.code;
    expect(code).toContain("pinMode(PUSH_BUTTON_6MM_1, INPUT);");
    expect(code).not.toContain("INPUT_PULLUP");
    expect(code).toContain("10 kΩ");
  });
});

describe("bus comments", () => {
  const code = (x: { d: ReturnType<typeof builder>["design"]; board: string }, lang: Lang = "en") =>
    pinSetup(x.d, x.board, lang)!.code;
  it("Pico GP4/GP5: a real I2C(0, ...) line, I2C imported", () => {
    for (const lang of ["en", "zh"] as Lang[]) {
      const c = code(pico(lang), lang);
      expect(c).toContain("from machine import I2C, Pin\n");
      expect(c).toContain("\ni2c = I2C(0, sda=Pin(SSD1306_OLED_I2C_SDA), scl=Pin(SSD1306_OLED_I2C_SCL))\n");
      expect(c).not.toContain("machine.I2C(bus");
    }
  });
  it("Pico on pins outside the map: today's check-which-bus comment, no I2C line", () => {
    const c = code(oledOn("pi-pico-2", "pin9", "pin10"));
    expect(c).toContain("check which I2C bus (0 or 1)");
    expect(c).toContain("from machine import Pin\n");
    expect(c).not.toContain("i2c = I2C(");
  });
  it("Pi 5 GPIO2/GPIO3: I2C bus 1, /dev/i2c-1 and SMBus(1)", () => {
    const en = code(oledOn("raspberry-pi-5", "pin3", "pin5"));
    expect(en).toContain(
      "# I2C: SDA and SCL are on I2C bus 1 (i2c_arm). Turn on I2C in raspi-config; the device is /dev/i2c-1. gpiozero has no I2C: use smbus2, e.g. SMBus(1)",
    );
    expect(en).not.toContain("ls /dev/i2c*");
    const zh = code(oledOn("raspberry-pi-5", "pin3", "pin5"), "zh");
    expect(zh).toContain(
      "# I2C：SDA 和 SCL 在 I2C 总线 1（i2c_arm）上。请在 raspi-config 里打开 I2C；设备是 /dev/i2c-1。gpiozero 没有 I2C 功能：请使用 smbus2，例如 SMBus(1)",
    );
  });
  it("Pi 5 with SDA and SCL crossed: no bus line, the lookup comment instead", () => {
    const x = oledOn("raspberry-pi-5", "pin5", "pin3");
    const en = code(x);
    expect(en).toContain("# I2C: run `ls /dev/i2c*` to find the bus\n");
    expect(en).not.toContain("bus 1");
    expect(en).not.toContain("SMBus");
    const zh = code(x, "zh");
    expect(zh).toContain("# I2C：运行 `ls /dev/i2c*` 查找总线");
    expect(zh).not.toContain("总线 1");
    expect(zh).not.toContain("SMBus");
  });
  it("RDK X5 with two OLEDs on 3/5 and 27/28: no controller is named for either pair", () => {
    const b = builder();
    const board = b.add("rdk-x5");
    const o1 = b.add("ssd1306-oled-i2c");
    const o2 = b.add("ssd1306-oled-i2c");
    b.wire([board, "pin3"], [o1, "sda"]);
    b.wire([board, "pin5"], [o1, "scl"]);
    b.wire([board, "pin27"], [o2, "sda"]);
    b.wire([board, "pin28"], [o2, "scl"]);
    const c = pinSetup(b.design, board, "en")!.code;
    // Two SDA lines and two SCL lines: no single pair to name, so the generic lookup comment.
    expect(c).toContain("# I2C: run `ls /dev/i2c*` to find the bus\n");
    expect(c).not.toMatch(/I2C[0-9]/);
    expect(c).not.toContain("controller");
  });
  it("RDK: names the controller and keeps ls /dev/i2c*", () => {
    const cases: [string, string, string, string][] = [
      ["rdk-x3", "pin3", "pin5", "I2C0"],
      ["rdk-x3-module", "pin3", "pin5", "I2C0"],
      ["rdk-x5", "pin3", "pin5", "I2C5"],
      ["rdk-x5", "pin27", "pin28", "I2C0"],
      ["rdk-s100", "pin3", "pin5", "I2C5"],
      ["rdk-s100", "pin27", "pin28", "I2C4"],
    ];
    for (const [type, sda, scl, ctl] of cases) {
      expect(code(oledOn(type, sda, scl)), `${type} ${sda}`).toContain(
        `# I2C: SDA and SCL are on the board's ${ctl} controller; run \`ls /dev/i2c*\` to find its bus number`,
      );
      expect(code(oledOn(type, sda, scl), "zh"), `${type} ${sda}`).toContain(
        `# I2C：SDA 和 SCL 在主板的 ${ctl} 控制器上；运行 \`ls /dev/i2c*\` 查找它的总线编号`,
      );
    }
  });
  it("RDK pins outside the map: today's lookup comment", () => {
    const c = code(oledOn("rdk-x3", "pin27", "pin28"));
    expect(c).toContain("# I2C: run `ls /dev/i2c*` to find the bus\n");
    expect(c).not.toContain("controller");
  });
  it("X5 SDA on pin 3 and SCL on pin 28: different buses, no bus line", () => {
    const en = code(oledOn("rdk-x5", "pin3", "pin28"));
    expect(en).toContain("# SDA is on I2C5 and SCL is on I2C0: both lines must be on the same bus.\n");
    expect(en).not.toContain("ls /dev/i2c*");
    const zh = code(oledOn("rdk-x5", "pin3", "pin28"), "zh");
    expect(zh).toContain("# SDA 在 I2C5 上，SCL 在 I2C0 上：两条信号线必须在同一条总线上。\n");
  });
  it("only one line wired: names the missing line, no bus line", () => {
    const x5 = code(oledOn("rdk-x5", "pin3", null));
    expect(x5).toContain("# I2C: SCL is not wired yet: an I2C bus needs both SDA and SCL\n");
    expect(x5).not.toContain("ls /dev/i2c*");
    const pi = code(oledOn("pi-pico-2", null, "pin7"));
    expect(pi).toContain("# I2C: SDA is not wired yet: an I2C bus needs both SDA and SCL\n");
    expect(pi).not.toContain("i2c = I2C(");
    expect(code(oledOn("rdk-x5", "pin3", null), "zh")).toContain(
      "# I2C：SCL 还没有连接：I2C 总线需要 SDA 和 SCL 两条信号线\n",
    );
  });
  it("has no stray English in the Chinese bus comments", () => {
    for (const x of [
      oledOn("raspberry-pi-5", "pin3", "pin5"),
      oledOn("rdk-x5", "pin3", "pin28"),
      oledOn("rdk-x5", "pin27", "pin28"),
      oledOn("rdk-x5", "pin3", null),
      oledOn("pi-pico-2", "pin9", "pin10"),
    ]) {
      const comments = code(x, "zh")
        .split("\n")
        .filter((l) => l.startsWith("# I2C") || l.startsWith("# SDA"))
        .join("\n")
        .replace(/\b[A-Z0-9]+(?:_[A-Z0-9]+)+\b/g, " ");
      expect(comments).not.toBe("");
      expect(strayEnglish(comments, [...CODE_WORDS, "Pico"])).toEqual([]);
    }
  });
  it("Uno: Wire.begin uses A4/A5; ESP32 passes the wired pins", () => {
    const u = builder();
    const board = u.add("arduino-uno-r3");
    const o = u.add("ssd1306-oled-i2c");
    u.wire([board, "a4"], [o, "sda"]);
    u.wire([board, "a5"], [o, "scl"]);
    expect(pinSetup(u.design, board, "en")!.code).toContain("Wire.begin() uses A4");
    const e = builder();
    const eb = e.add("esp32-devkitc");
    const o2 = e.add("ssd1306-oled-i2c");
    e.wire([eb, "gpio21"], [o2, "sda"]);
    e.wire([eb, "gpio22"], [o2, "scl"]);
    const code = pinSetup(e.design, eb, "en")!.code;
    expect(code).toMatch(/Wire\.begin\(SSD1306_OLED_I2C_SDA, SSD1306_OLED_I2C_SCL\)/);
    expect(code).not.toContain("pinMode(SSD1306");
  });
  it("ESP32 with a second OLED: Wire.begin names the second copy", () => {
    const b = builder();
    const board = b.add("esp32-devkitc");
    b.add("ssd1306-oled-i2c");
    const o = b.add("ssd1306-oled-i2c");
    b.wire([board, "gpio21"], [o, "sda"]);
    b.wire([board, "gpio22"], [o, "scl"]);
    const code = pinSetup(b.design, board, "en")!.code;
    expect(code).toContain("const int SSD1306_OLED_I2C_2_SDA = 21;");
    expect(code).toContain("// I2C: Wire.begin(SSD1306_OLED_I2C_2_SDA, SSD1306_OLED_I2C_2_SCL);");
  });
});

describe("chinese", () => {
  for (const [name, make] of CASES.filter(([, , l]) => l === "zh").map(([n, m]) => [n, m] as const))
    it(`has no stray English in ${name}`, () => {
      const { d, board } = make();
      const code = pinSetup(d, board, "zh")!.code;
      const comments = code
        .split("\n")
        .map((l) => {
          const i = l.search(/\/\/|#/);
          return i < 0 ? "" : l.slice(i + (l[i] === "#" ? 1 : 2));
        })
        .join("\n");
      // Constant names are identifiers, not words.
      const words = comments.replace(/\b[A-Z0-9]+(?:_[A-Z0-9]+)+\b/g, " ");
      expect(strayEnglish(words, [...CODE_WORDS, "Pico"])).toEqual([]);
    });
  it("keeps code ASCII", () => {
    const { d, board } = carBoard("zh");
    const code = pinSetup(d, board, "zh")!.code;
    for (const l of code.split("\n")) {
      const i = l.search(/\/\//);
      const codePart = i < 0 ? l : l.slice(0, i);
      expect(/^[\x00-\x7f]*$/.test(codePart)).toBe(true);
    }
  });
});

// SPI (rulings R150): the radio's SPI lines are a bus, set up by the
// board's SPI library, so they get no mode; CE and CSN are plain outputs.
describe("SPI", () => {
  const WIRING: Record<string, string[]> = {
    "arduino-uno-r3": ["gnd1", "3v3", "d9", "d8", "d13", "d11", "d12"],
    "esp32-devkitc": ["gnd1", "3v3", "gpio4", "gpio5", "gpio18", "gpio23", "gpio19"],
    "raspberry-pi-5": ["pin6", "pin1", "pin22", "pin24", "pin23", "pin19", "pin21"],
    "pi-pico-2": ["pin23", "pin36", "pin20", "pin22", "pin24", "pin25", "pin21"],
    "rdk-x5": ["pin6", "pin1", "pin22", "pin24", "pin23", "pin19", "pin21"],
  };
  const radioCode = (board: string, lang: Lang = "en") => {
    const b = builder();
    const bo = b.add(board);
    const r = b.add("nrf24l01");
    ["gnd", "vcc", "ce", "csn", "sck", "mosi", "miso"].forEach((id, i) => b.wire([r, id], [bo, WIRING[board][i]]));
    expect(runChecks(b.design)).toEqual([]);
    return pinSetup(b.design, bo, lang)!.code;
  };

  it("Uno: SPI.begin's fixed pins; CE and CSN outputs, the SPI lines no mode", () => {
    const code = radioCode("arduino-uno-r3");
    expect(code).toContain("const int NRF24L01_MOSI = 11;");
    expect(code).toContain("// SPI: SPI.begin() uses D11 (MOSI), D12 (MISO) and D13 (SCK); chip select can be any pin set as an output\n");
    expect(code).toContain("pinMode(NRF24L01_CE, OUTPUT);");
    expect(code).toContain("pinMode(NRF24L01_CSN, OUTPUT);");
    for (const n of ["SCK", "MOSI", "MISO"]) expect(code).not.toContain(`pinMode(NRF24L01_${n}`);
  });
  it("ESP32: SPI.begin names the wired pins, SCK, MISO, MOSI", () => {
    expect(radioCode("esp32-devkitc")).toContain("// SPI: SPI.begin(NRF24L01_SCK, NRF24L01_MISO, NRF24L01_MOSI);\n");
  });
  it("Pi 5: SPI0 must be turned on", () => {
    expect(radioCode("raspberry-pi-5")).toContain("# SPI: SPI0 is off by default: turn on SPI in raspi-config");
  });
  it("Pico 2: machine.SPI with the wired pins", () => {
    expect(radioCode("pi-pico-2")).toContain(
      "# SPI: machine.SPI(bus, sck=Pin(NRF24L01_SCK), mosi=Pin(NRF24L01_MOSI), miso=Pin(NRF24L01_MISO)):",
    );
  });
  it("RDK X5: the spidev device", () => {
    expect(radioCode("rdk-x5")).toContain("# SPI: run `ls /dev/spidev*` to find the device");
  });
  it("has no stray English in the Chinese SPI comments", () => {
    for (const board of Object.keys(WIRING)) {
      const line = radioCode(board, "zh")
        .split("\n")
        .filter((l) => /^(\/\/|#) SPI/.test(l))
        .join("\n")
        .replace(/\b[A-Z0-9]+(?:_[A-Z0-9]+)+\b/g, " ");
      expect(line, board).not.toBe("");
      expect(strayEnglish(line, [...CODE_WORDS, "Pico", "spidev", "MOSI", "MISO", "SCK", "sck", "mosi", "miso"]), board).toEqual([]);
    }
  });
});

describe("the Pi 5's serial ports (R163)", () => {
  /** An adapter with its TX on `tx` and its RX on `rx` of a Pi 5. */
  const piBus = (tx: string, rx: string, lang: Lang = "en") => {
    const b = builder();
    const board = b.add("raspberry-pi-5");
    const bus = b.add("bus-servo-adapter");
    b.wire([board, tx], [bus, "tx"]);
    b.wire([board, rx], [bus, "rx"]);
    b.wire([board, "pin6"], [bus, "gnd"]);
    return pinSetup(b.design, board, lang)!.code;
  };

  it("names the port's device and the overlay that turns it on", () => {
    const code = piBus("pin7", "pin29");
    expect(code).toContain("are on the port /dev/ttyAMA2");
    expect(code).toContain("dtoverlay=uart2-pi5 to /boot/firmware/config.txt");
    expect(code).not.toContain("ls /dev/tty*");
    expect(piBus("pin8", "pin10")).toContain("dtoverlay=uart0-pi5");
    expect(piBus("pin7", "pin29", "zh")).toContain("在端口 /dev/ttyAMA2 上");
  });

  it("says when a part's TX and RX are on two different ports", () => {
    const code = piBus("pin7", "pin21");
    expect(code).toContain("has serial pins on UART2 and UART3: its TX and RX must be on the same port.");
    expect(piBus("pin7", "pin21", "zh")).toContain("它的 TX 和 RX 必须在同一个端口上");
    expect(piBus("pin7", "pin29")).not.toContain("same port");
  });
});
