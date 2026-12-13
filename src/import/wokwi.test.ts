// Opening a Wokwi project (R184): hand-written diagram.json fixtures in
// Wokwi's own format, with the designs, warnings and reports they must give;
// bad and oversized input; placement; the cap on what a design holds.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { MAX_PARTS, MAX_WIRES } from "../design/types";
import { parseDesign } from "../design/schema";
import { partBox } from "../ui/layout";
import { MAX_RAW_CONNECTIONS, MAX_RAW_PARTS, MAX_TEXT, importWokwi, type WokwiResult } from "./wokwi";

const fixture = (name: string) => readFileSync(`src/import/__fixtures__/${name}.json`, "utf8");
const ok = (r: WokwiResult) => {
  if (!r.ok) throw new Error(`not ok: ${r.code}`);
  return r;
};
const diagram = (parts: unknown[], connections: unknown[] = []) => JSON.stringify({ version: 1, parts, connections });
const part = (type: string, id: string, extra: Record<string, unknown> = {}) => ({ type, id, top: 0, left: 0, attrs: {}, ...extra });

/** A wire's two ends in alphabetical order: which end Wokwi wrote first does not matter. */
const norm = (xs: string[]) => xs.map((x) => x.split(" -- ").sort().join(" -- "));
/** A wire of the design as "Part name:pin id -- Part name:pin id". */
const wireNames = (r: ReturnType<typeof ok>) =>
  norm(r.design.wires.map((w) => {
    const end = (e: { part: string; pin: string }) => {
      const p = r.design.parts.find((x) => x.id === e.part)!;
      return `${p.name}:${e.pin}`;
    };
    return `${end(w.a)} -- ${end(w.b)}`;
  }));

describe("an Uno with an HC-SR04 and a servo", () => {
  const r = ok(importWokwi(fixture("uno-sonar-servo"), { name: "Sonar" }));

  it("brings in all three parts and all seven wires, named in the design", () => {
    expect(r.design.name).toBe("Sonar");
    expect(r.design.parts.map((p) => p.type)).toEqual(["arduino-uno-r3", "hc-sr04", "sg90"]);
    expect(r.report.parts.map((p) => [p.id, p.part])).toEqual([["uno", "arduino-uno-r3"], ["ultrasonic1", "hc-sr04"], ["servo1", "sg90"]]);
    expect(wireNames(r)).toEqual(norm([
      "HC-SR04 ultrasonic sensor:vcc -- Arduino Uno R3:5v",
      "HC-SR04 ultrasonic sensor:gnd -- Arduino Uno R3:gnd3",
      "HC-SR04 ultrasonic sensor:trig -- Arduino Uno R3:d9",
      "HC-SR04 ultrasonic sensor:echo -- Arduino Uno R3:d10",
      "SG90 micro servo:vplus -- Arduino Uno R3:5v",
      "SG90 micro servo:gnd -- Arduino Uno R3:gnd1",
      "SG90 micro servo:signal -- Arduino Uno R3:d6",
    ]));
    expect(r.report).toMatchObject({ folded: [], leftOut: [], wiresLeftOut: [], wires: 7, notes: [{ code: "servo-sg90", id: "servo1" }] });
  });

  it("raises the current check: the sensor and a servo's stall are more than the Uno's 5 V gives", () => {
    const warnings = runChecks(r.design);
    expect(warnings.map((w) => [w.rule, w.severity])).toEqual([["too-much-current", "problem"]]);
  });
});

describe("a Pico 2 with an HC-SR04", () => {
  // Wokwi's ESP32 boards have no pin list in its documentation, so they are not
  // opened; the Pico 2 is 3.3 V logic as the ESP32 is, and the same mistake shows.
  const r = ok(importWokwi(fixture("pico2-sonar")));
  it("raises the voltage check on Echo", () => {
    expect(wireNames(r)).toContain(norm(["HC-SR04 ultrasonic sensor:echo -- Raspberry Pi Pico 2:pin20"])[0]);
    const warnings = runChecks(r.design);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({ rule: "voltage-mismatch", severity: "problem" });
    expect(warnings[0].what).toContain("Echo sends 5 V into Raspberry Pi Pico 2's GP15");
  });
  it("reads the Pico's ground and supply pins by Wokwi's names", () => {
    expect(wireNames(r)).toContain(norm(["HC-SR04 ultrasonic sensor:vcc -- Raspberry Pi Pico 2:pin40"])[0]); // VBUS
    expect(wireNames(r)).toContain(norm(["HC-SR04 ultrasonic sensor:gnd -- Raspberry Pi Pico 2:pin38"])[0]); // GND.8
  });
});

describe("an ESP32 board", () => {
  it("is left out with its wires, and the rest still opens", () => {
    const text = diagram(
      [part("board-esp32-devkit-c-v4", "esp"), part("wokwi-hc-sr04", "s")],
      [["s:ECHO", "esp:D18", "blue", []]],
    );
    const r = importWokwi(text);
    expect(r.ok).toBe(true);
    const done = ok(r);
    expect(done.report.leftOut).toEqual([{ id: "esp", wokwiType: "board-esp32-devkit-c-v4", reason: "esp32" }]);
    expect(done.report.wiresLeftOut).toEqual([{ a: "s:ECHO", b: "esp:D18", reason: "part-left-out", part: "esp" }]);
    expect(done.design.wires).toEqual([]);
  });
});

describe("an LED with its resistor", () => {
  const r = ok(importWokwi(fixture("uno-led-resistor")));
  it("folds the resistor into the LED: the wire continues through it", () => {
    expect(r.design.parts.map((p) => p.type)).toEqual(["arduino-uno-r3", "led-5mm"]);
    expect(wireNames(r)).toEqual(norm(["LED with resistor:anode -- Arduino Uno R3:d13", "LED with resistor:cathode -- Arduino Uno R3:gnd3"]));
    expect(r.report.folded).toEqual([{ resistor: "r1", led: "led1", ohms: "220" }]);
    expect(r.report.leftOut).toEqual([]);
    expect(r.report.wiresLeftOut).toEqual([]);
    expect(r.report.notes).toEqual([]);
    expect(runChecks(r.design)).toEqual([]);
  });

  it("folds a resistor on the cathode side too, in either order of its ends", () => {
    const text = diagram(
      [part("wokwi-arduino-uno", "uno"), part("wokwi-led", "led1"), part("wokwi-resistor", "r1")],
      [["uno:13", "led1:A", "green", []], ["r1:2", "led1:C", "black", []], ["uno:GND.2", "r1:1", "black", []]],
    );
    const d = ok(importWokwi(text));
    expect(wireNames(d)).toEqual(norm(["LED with resistor:anode -- Arduino Uno R3:d13", "LED with resistor:cathode -- Arduino Uno R3:gnd1"]));
    expect(d.report.folded).toHaveLength(1);
  });

  it("says when an LED has no resistor in series", () => {
    const text = diagram([part("wokwi-arduino-uno", "uno"), part("wokwi-led", "led1")], [["uno:13", "led1:A", "green", []], ["led1:C", "uno:GND.1", "black", []]]);
    expect(ok(importWokwi(text)).report.notes).toEqual([{ code: "led-bare", id: "led1" }]);
  });

  it("says so in a breadboard project too, when the LED's legs both go straight to the board", () => {
    const parts = [part("wokwi-arduino-uno", "uno"), part("wokwi-led", "led1"), part("wokwi-led", "led2"), part("wokwi-breadboard-mini", "bb1")];
    const text = diagram(parts, [
      ["uno:13", "led1:A", "green", []],
      ["led1:C", "uno:GND.1", "black", []],
      // The second LED goes through the breadboard, where a resistor may sit: nothing can be said of it.
      ["uno:12", "led2:A", "green", []],
      ["led2:C", "bb1:1t.a", "black", []],
    ]);
    expect(ok(importWokwi(text)).report.notes).toEqual([{ code: "led-bare", id: "led1" }]);
  });

  it("leaves a resistor out when it is not in series with an LED, never joining its ends", () => {
    const text = diagram(
      [part("wokwi-arduino-uno", "uno"), part("wokwi-led", "led1"), part("wokwi-resistor", "r1"), part("wokwi-resistor", "r2")],
      [
        ["uno:13", "led1:A", "green", []],
        ["led1:C", "uno:GND.1", "black", []],
        ["r1:1", "uno:5V", "red", []],
        ["r1:2", "uno:2", "green", []],
        // a resistor from one LED leg to another LED leg is ambiguous too
        ["r2:1", "led1:A", "green", []],
        ["r2:2", "uno:3", "green", []],
      ],
    );
    const d = ok(importWokwi(text));
    expect(d.report.folded).toEqual([]);
    expect(d.report.leftOut.map((x) => [x.id, x.reason])).toEqual([["r1", "resistor"], ["r2", "resistor"]]);
    expect(d.design.wires).toHaveLength(2);
    const pins = d.design.wires.flatMap((w) => [w.a.pin, w.b.pin]);
    expect(pins).not.toContain("5v");
    expect(d.report.wiresLeftOut.map((w) => w.reason)).toEqual(Array(4).fill("part-left-out"));
  });
});

describe("a breadboard and a pull-up resistor", () => {
  const r = ok(importWokwi(fixture("uno-breadboard-pullup")));
  it("brings in the Uno and the button and lists the rest by name", () => {
    expect(r.design.parts.map((p) => p.type)).toEqual(["arduino-uno-r3", "push-button-6mm"]);
    expect(r.report.leftOut).toEqual([
      { id: "bb1", wokwiType: "wokwi-breadboard-half", reason: "breadboard" },
      { id: "rpull", wokwiType: "wokwi-resistor", reason: "resistor" },
      { id: "logic1", wokwiType: "wokwi-logic-analyzer", reason: "no-counterpart" },
    ]);
    expect(r.report.wiresLeftOut.map((w) => [w.a, w.b, w.part])).toEqual([
      ["rpull:1", "uno:5V", "rpull"],
      ["rpull:2", "uno:2", "rpull"],
      ["bb1:1t.a", "uno:3", "bb1"],
      ["logic1:D0", "uno:3", "logic1"],
    ]);
    expect(r.report.notes).toEqual([{ code: "button-12mm", id: "btn1" }]);
  });
  it("wires the button's two sides, and does not join the pull-up's supply to pin 2", () => {
    expect(wireNames(r)).toEqual(norm(["Push button (6x6 mm):p1 -- Arduino Uno R3:d2", "Push button (6x6 mm):p3 -- Arduino Uno R3:gnd3"]));
    expect(runChecks(r.design).filter((w) => w.severity === "problem")).toEqual([]);
  });
});

describe("what is left out of a part", () => {
  const withUno = (p: unknown, conn: unknown[] = []) => importWokwi(diagram([part("wokwi-arduino-uno", "uno"), p], conn));
  it("a wire to a pin Vizio's part does not have", () => {
    const d = ok(importWokwi(diagram([part("wokwi-arduino-uno", "uno"), part("wokwi-dht22", "dht")], [["dht:SDA", "uno:4", "g", []], ["dht:NC", "uno:5", "g", []], ["dht:VCC", "uno:Z9", "g", []]])));
    expect(d.design.wires).toHaveLength(1);
    expect(d.report.wiresLeftOut.map((w) => [w.a, w.reason, w.part])).toEqual([["dht:NC", "no-such-pin", "dht"], ["dht:VCC", "no-such-pin", "uno"]]);
  });
  it("a wire to a part the project does not have, an unreadable end, and a wire from a pin to itself", () => {
    const d = ok(withUno(part("wokwi-hc-sr04", "s"), [["s:VCC", "ghost:5V", "r", []], ["s:GND", "nocolon", "r", []], ["uno:GND.1", "uno:GND.1", "k", []]]));
    expect(d.report.wiresLeftOut.map((w) => w.reason)).toEqual(["no-such-part", "unreadable", "same-pin"]);
    expect(d.design.wires).toEqual([]);
  });
  it("a repeated wire is made once", () => {
    const d = ok(importWokwi(diagram([part("wokwi-arduino-uno", "uno"), part("wokwi-hc-sr04", "s")], [["s:VCC", "uno:5V", "r", []], ["uno:5V", "s:VCC", "r", []]])));
    expect(d.design.wires).toHaveLength(1);
  });
  it("the parallel LCD 1602, but the I2C one comes in", () => {
    expect(ok(withUno(part("wokwi-lcd1602", "lcd"))).report.leftOut[0]).toMatchObject({ id: "lcd", reason: "lcd-parallel" });
    const i2c = ok(withUno(part("wokwi-lcd1602", "lcd", { attrs: { pins: "i2c" } }), [["lcd:SDA", "uno:A4", "b", []], ["lcd:SCL", "uno:A5", "b", []]]));
    expect(i2c.design.parts.map((p) => p.type)).toContain("lcd-1602-i2c");
    expect(i2c.design.wires).toHaveLength(2);
  });
  it("a stepper that is not a NEMA 17", () => {
    expect(ok(withUno(part("wokwi-stepper-motor", "m"))).report.leftOut[0]).toEqual({ id: "m", wokwiType: "wokwi-stepper-motor", reason: "stepper-size", size: "23" });
    expect(ok(withUno(part("wokwi-stepper-motor", "m", { attrs: { size: "17" } }))).design.parts.map((p) => p.type)).toContain("nema17-stepper");
  });
  it("a chain of matrices, and a strip's length goes to the part's setting", () => {
    expect(ok(withUno(part("wokwi-max7219-matrix", "mx", { attrs: { chain: "4" } }))).report.leftOut[0].reason).toBe("matrix-chain");
    const strip = ok(withUno(part("wokwi-led-strip", "st", { attrs: { pixels: "16" } })));
    expect(strip.design.parts.find((p) => p.type === "ws2812b-strip")!.settings).toEqual({ leds: 16 });
    expect(ok(withUno(part("wokwi-led-strip", "st", { attrs: { pixels: "100" } }))).report.leftOut[0].reason).toBe("strip-length");
  });
  it("a project with nothing Vizio has fails and still says what was left out", () => {
    const r = importWokwi(diagram([part("wokwi-logic-analyzer", "la")]));
    expect(r).toMatchObject({ ok: false, code: "wokwi-nothing" });
    expect(!r.ok && r.report?.leftOut).toHaveLength(1);
  });
});

describe("placement", () => {
  const MARGIN = 60;
  const apart = (d: ReturnType<typeof ok>["design"]) => {
    for (const a of d.parts) for (const b of d.parts) {
      if (a.id >= b.id) continue;
      const sa = partBox(a);
      const sb = partBox(b);
      const clear = a.x + sa.width + MARGIN <= b.x || b.x + sb.width + MARGIN <= a.x || a.y + sa.height + MARGIN <= b.y || b.y + sb.height + MARGIN <= a.y;
      expect(clear, `${a.name} vs ${b.name}`).toBe(true);
    }
  };
  it("never overlaps, even with every part at one spot", () => {
    const parts = [part("wokwi-arduino-uno", "uno"), ...Array.from({ length: 12 }, (_, i) => part(i % 2 ? "wokwi-hc-sr04" : "wokwi-servo", `p${i}`))];
    apart(ok(importWokwi(diagram(parts))).design);
  });
  it("keeps Wokwi's arrangement where there is room, and is deterministic", () => {
    const text = fixture("uno-sonar-servo");
    const a = ok(importWokwi(text)).design;
    const b = ok(importWokwi(text)).design;
    expect(a.id).not.toBe(b.id);
    expect(a.parts.map((p) => [p.x, p.y])).toEqual(b.parts.map((p) => [p.x, p.y]));
    apart(a);
    const [uno, sonar, servo] = a.parts;
    expect(sonar.x).toBeGreaterThan(uno.x);
    expect(servo.x).toBeGreaterThan(sonar.x);
    for (const p of a.parts) expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
  });
  it("copes with missing, negative and huge positions", () => {
    const d = ok(importWokwi(diagram([{ type: "wokwi-arduino-uno", id: "u" }, part("wokwi-hc-sr04", "s", { top: -500, left: -9e12 }), part("wokwi-servo", "v", { top: 1e15, left: 3 })]))).design;
    apart(d);
    for (const p of d.parts) expect(Math.abs(p.x) + Math.abs(p.y)).toBeLessThan(1e7);
  });
});

describe("the result is a design the app itself opens", () => {
  it("round-trips parseDesign for every fixture", () => {
    for (const f of ["uno-sonar-servo", "pico2-sonar", "uno-led-resistor", "uno-breadboard-pullup"]) {
      const d = ok(importWokwi(fixture(f))).design;
      expect(parseDesign(JSON.parse(JSON.stringify(d)))).toEqual(d);
    }
  });
});

describe("input that is not a Wokwi project, or too big", () => {
  const code = (text: string) => {
    const r = importWokwi(text);
    return r.ok ? "ok" : r.code;
  };
  it("is refused with a code, never thrown", () => {
    expect(code("")).toBe("wokwi-not-json");
    expect(code("{not json")).toBe("wokwi-not-json");
    for (const text of ["null", "[]", "42", '"x"', "{}", '{"parts":{}}', '{"parts":"no"}', '{"parts":[1]}', '{"parts":[{"type":"wokwi-led"}]}', '{"parts":[{"type":3,"id":"a"}]}', '{"parts":[{"type":"x","id":"a","top":"5"}]}', '{"parts":[{"type":"x","id":"a","attrs":[]}]}', '{"parts":[],"connections":{}}', '{"parts":[],"connections":[["a"]]}', '{"parts":[],"connections":[[1,2]]}']) {
      expect(code(text), text).toBe("wokwi-not-diagram");
    }
    expect(code(diagram([part("wokwi-led", "a"), part("wokwi-led", "a")]))).toBe("wokwi-not-diagram");
    expect(() => importWokwi(undefined as unknown as string)).not.toThrow();
  });
  it("ignores keys Wokwi has that Vizio does not read", () => {
    const text = JSON.stringify({
      version: 1, editor: "wokwi", serialMonitor: { display: "always" }, dependencies: { x: 1 },
      parts: [{ type: "wokwi-arduino-uno", id: "uno", top: 1, left: 2, rotate: 90, hide: false, attrs: { frequency: "16m", future: { a: 1 } }, extra: [] }],
      connections: [],
    });
    expect(importWokwi(text).ok).toBe(true);
  });
  it("refuses text over the cap", () => {
    const big = importWokwi(" ".repeat(MAX_TEXT + 1));
    expect(big).toMatchObject({ ok: false, code: "wokwi-too-large" });
    expect(importWokwi(diagram([part("wokwi-arduino-uno", "u")]) + " ".repeat(1000)).ok).toBe(true);
  });
  it("refuses more parts or connections than it reads", () => {
    const parts = Array.from({ length: MAX_RAW_PARTS + 1 }, (_, i) => part("wokwi-logic-analyzer", `p${i}`));
    expect(code(diagram(parts))).toBe("wokwi-too-big");
    const conns = Array.from({ length: MAX_RAW_CONNECTIONS + 1 }, () => ["a:1", "b:2", "red", []]);
    expect(code(diagram([part("wokwi-arduino-uno", "a")], conns))).toBe("wokwi-too-big");
  });
  it("fails, rather than cuts, past the design's own caps", () => {
    const tooManyParts = Array.from({ length: MAX_PARTS + 1 }, (_, i) => part("wokwi-hc-sr04", `s${i}`));
    expect(importWokwi(diagram(tooManyParts))).toMatchObject({ ok: false, code: "wokwi-limit-parts", params: { max: String(MAX_PARTS) } });
    const exactly = Array.from({ length: MAX_PARTS }, (_, i) => part("wokwi-hc-sr04", `s${i}`));
    expect(ok(importWokwi(diagram(exactly))).design.parts).toHaveLength(MAX_PARTS);

    // Two Megas have more pairs of pins than a design has wires.
    const conns: unknown[] = [];
    for (let i = 0; i <= 53 && conns.length <= MAX_WIRES; i++) for (let j = 0; j <= 53 && conns.length <= MAX_WIRES; j++) conns.push([`m1:${i}`, `m2:${j}`, "red", []]);
    expect(conns.length).toBeGreaterThan(MAX_WIRES);
    expect(importWokwi(diagram([part("wokwi-arduino-mega", "m1"), part("wokwi-arduino-mega", "m2", { left: 900 })], conns))).toMatchObject({ ok: false, code: "wokwi-limit-wires" });
  });
  it("does not trust names that are also object keys", () => {
    const text = diagram([part("wokwi-arduino-uno", "constructor"), part("wokwi-hc-sr04", "__proto__"), part("toString", "x")], [["__proto__:VCC", "constructor:5V", "r", []], ["__proto__:toString", "constructor:__proto__", "r", []]]);
    const d = ok(importWokwi(text));
    expect(d.design.wires).toHaveLength(1);
    expect(d.report.wiresLeftOut.map((w) => w.reason)).toEqual(["no-such-pin"]);
    expect(d.report.leftOut.map((l) => l.reason)).toEqual(["no-counterpart"]);
  });
});
