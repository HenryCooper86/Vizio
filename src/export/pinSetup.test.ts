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
function pi5() {
  const b = builder();
  const board = b.add("raspberry-pi-5");
  const s = b.add("hc-sr04");
  b.wire([board, "pin11"], [s, "trig"]);
  b.wire([board, "pin13"], [s, "echo"]);
  b.wire([board, "pin2"], [s, "vcc"]);
  b.wire([board, "pin6"], [s, "gnd"]);
  return { d: b.design, board };
}
function rdk() {
  const b = builder();
  const board = b.add("rdk-x5");
  const r = b.add("relay-module-5v-1ch");
  b.wire([board, "pin11"], [r, "in"]);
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
  ["pi5-en", pi5, "en"],
  ["rdk-x5-en", rdk, "en"],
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
    expect(code).toContain("pull-down resistor to GND");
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
  it("Pico: check which bus", () => {
    const { d, board } = pico();
    expect(pinSetup(d, board, "en")!.code).toContain("check which I2C bus (0 or 1)");
  });
  it("Pi 5 and RDK: ls /dev/i2c*", () => {
    const b = builder();
    const board = b.add("raspberry-pi-5");
    const o = b.add("ssd1306-oled-i2c");
    b.wire([board, "pin3"], [o, "sda"]);
    b.wire([board, "pin5"], [o, "scl"]);
    expect(pinSetup(b.design, board, "en")!.code).toContain("ls /dev/i2c*");
    const r = builder();
    const x5 = r.add("rdk-x5");
    const o2 = r.add("ssd1306-oled-i2c");
    r.wire([x5, "pin3"], [o2, "sda"]);
    r.wire([x5, "pin5"], [o2, "scl"]);
    expect(pinSetup(r.design, x5, "en")!.code).toContain("ls /dev/i2c*");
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
