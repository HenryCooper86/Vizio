// @vitest-environment node
// The Pico's starter programs, run by the real MicroPython (the WebAssembly
// port the console uses) over the simulated board: each runs to its end with
// no traceback, prints its parts' readings, and turns what it should turn.
// Its `while True` becomes two rounds, as nothing can press Ctrl-C here.

import { afterEach, describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { builder } from "../checks/testing";
import type { Design } from "../design/types";
import { EXAMPLES } from "../examples";
import { simModel } from "../sim/model";
import { createRuntime, type Runtime } from "../sim/mpy/runtime";
import { WASM_URL } from "../sim/mpy/testing";
import type { Drive, SimBoard, SimVisual } from "../sim/types";
import { starterProgram } from "./starterProgram";
import { SHARP_BLACK, sharpScreen } from "../sim/devices/sharpScreen";
import { SCREEN_BACKGROUND, SCREEN_INK, SCREEN_TYPES, TEXT_SIZE, fillSteps, startSteps, textSteps } from "../sim/devices/screenMath";
import { spiScreen } from "../sim/devices/spiScreen";
import type { DeviceContext } from "../sim/types";
import { BENCHES, powered } from "./testing";

// The driver libraries a maker installs, as far as the program uses them: the display's calls and the ranger's one.
const DRIVERS = `import sys
class _Oled:
    def SSD1306_I2C(w, h, i2c):
        if 0x3C not in i2c.scan(): raise OSError(5)
        return _Oled()
    def fill(self, c): self.t = []
    def text(self, s, x, y): self.t.append(s)
    def show(self): print("OLED", self.t)
sys.modules["ssd1306"] = _Oled
class _Ranger:
    def VL53L0X(i2c):
        if 0x29 not in i2c.scan(): raise OSError(5)
        return _Ranger()
    def ping(self): return 123
sys.modules["vl53l0x"] = _Ranger
`;

let rt: Runtime | null = null;
afterEach(() => {
  rt?.dispose();
  rt = null;
});

async function play(d: Design, board: string, watch: (b: SimBoard) => void = () => {}, live: Design | null = null, drivers = DRIVERS) {
  const p = starterProgram(d, board, "en")!;
  // A driver with its second channel free has a to-finish note, which would keep it out of the simulation; the program doesn't mind it.
  const sim = live ? simModel(live, [], board) : simModel(d, runChecks(d).filter((w) => w.severity === "problem"), board);
  const out: string[] = [];
  const err: string[] = [];
  // What the board does while the program runs: every drive of a pin is looked at.
  const last = new Map<string, Drive>();
  const write = sim.write.bind(sim);
  sim.write = (pin, drive) => {
    write(pin, drive);
    last.set(pin, drive);
    watch(sim);
  };
  rt = await createRuntime(sim, { wasmUrl: WASM_URL, onStdout: (l) => out.push(l), onStderr: (l) => err.push(l), wait: () => {} });
  expect(p.code).toMatch(/^while True:$|Nothing to repeat/m);
  await rt.runProgram(drivers + p.code.replace(/^while True:$/m, "for _ in range(2):"));
  return { out: out.join("\n"), err: err.join("\n"), sim, last };
}

const seen = <K extends SimVisual["kind"]>(sim: SimBoard, id: string, kind: K) => {
  const v = sim.visuals().get(id);
  return v?.kind === kind ? (v as Extract<SimVisual, { kind: K }>) : null;
};

describe("the Pico starter programs on real MicroPython", () => {
  it.each(EXAMPLES.filter((e) => /^pico/.test(e.id)).map((e) => [e.id, e] as const))("%s runs with no traceback and every part answers", async (_id, e) => {
    const d = e.build("en");
    const board = d.parts.find((p) => p.type.startsWith("pi-pico"))!;
    const { out, err } = await play(d, board.id);
    expect(err).toBe("");
    expect(out).not.toMatch(/Traceback|no answer|failed|no echo/);
    expect(out).toContain("starter program");
    if (e.id === "pico-weather-station") expect(out).toMatch(/BME280 weather sensor: -?\d+\.\d C, humidity \d+\.\d %, pressure \d+\.\d hPa[\s\S]*OLED \['Hello!', '2'\]/);
  }, 60_000);

  it("the console's own ssd1306 and vl53l0x (R192): the program runs as written, the display shows its text, the ranger reads", async () => {
    const e = EXAMPLES.find((x) => x.id === "pico-weather-station")!;
    const d = e.build("en");
    const board = d.parts.find((p) => p.type.startsWith("pi-pico"))!;
    const { out, err, sim } = await play(d, board.id, () => {}, null, "");
    expect(err).toBe("");
    expect(out).not.toMatch(/Traceback|no answer/);
    const oled = [...sim.visuals().values()].find((v) => v.kind === "oled");
    expect(oled && oled.kind === "oled" && oled.lines).toEqual(["Hello!", "2"]); // the second turn
    // A VL53L0X on the bench: ping() reads it in millimetres.
    const b = BENCHES.picoLcd();
    const lcd = await play(b.design, b.board, () => {}, powered(b).design, "");
    expect(lcd.err).toBe("");
    expect(lcd.out).not.toMatch(/Traceback|no answer/);
    expect(lcd.out).toMatch(/VL53L0X[^\n]*: \d+ mm/);
  }, 60_000);

  it.each(["pico", "picoMoves", "picoLcd"])("the %s bench, thirty kinds of part between them, runs to its end", async (n) => {
    // The program of the bench as drawn, run against the same bench with its supplies in.
    const b = BENCHES[n]();
    const { out, err } = await play(b.design, b.board, () => {}, powered(b).design);
    expect(err).toBe("");
    expect(out).not.toContain("Traceback");
    expect(out).not.toMatch(/no answer|failed|no echo/);
    if (n === "pico") {
      expect(out).toMatch(/DHT22 temperature and humidity sensor: -?[\d.]+ C, humidity [\d.]+ %/);
      expect(out).toMatch(/Joystick module: x \d+ y \d+ not pressed/);
      expect(out).toMatch(/Rotary encoder module: position 0 not pressed/);
    }
    if (n === "picoMoves") expect(out).toMatch(/STS3215 bus servo: ID 2 is at \d+/);
    if (n === "picoLcd") expect(out).toMatch(/NEO-6M GPS module: \$?G[PN]\w+,/);
  }, 60_000);

  it.each(["pico", "picoMoves", "picoLcd"])("the %s bench with nothing powered says so for each part, and goes on", async (n) => {
    const { design, board } = BENCHES[n]();
    const { out, err } = await play(design, board);
    expect(err).toBe("");
    expect(out).not.toContain("Traceback");
    expect(out.match(/no answer|reading failed|no echo|nothing received|no servo answered/g)!.length).toBeGreaterThan(3);
  }, 60_000);

  it("sensors read what the scene says: a sonar behind a level shifter, a button, a light sensor, a clock never set", async () => {
    const b = builder();
    const pico = b.add("pi-pico-2");
    const sonar = b.add("hc-sr04");
    const s = b.add("level-shifter-bss138");
    const button = b.add("push-button-6mm");
    const lux = b.add("bh1750");
    const rtc = b.add("ds3231");
    b.wire([sonar, "vcc"], [pico, "pin40"]);
    b.wire([sonar, "gnd"], [pico, "pin23"]);
    b.wire([sonar, "trig"], [pico, "pin21"]);
    b.wire([pico, "pin22"], [s, "lv1"]);
    b.wire([s, "hv1"], [sonar, "echo"]);
    b.wire([s, "hv"], [pico, "pin40"]);
    b.wire([s, "lv"], [pico, "pin36"]);
    b.wire([s, "gnd1"], [pico, "pin28"]);
    b.wire([button, "p1"], [pico, "pin20"]);
    b.wire([button, "p3"], [pico, "pin18"]);
    for (const [id, vcc] of [[lux, "vcc"], [rtc, "vin"]]) {
      b.wire([id, vcc], [pico, "pin36"]);
      b.wire([id, "gnd"], [pico, "pin3"]);
      b.wire([id, "sda"], [pico, "pin6"]);
      b.wire([id, "scl"], [pico, "pin7"]);
    }
    const { out, err } = await play(b.design, pico);
    expect(err).toBe("");
    expect(out).toMatch(/HC-SR04 ultrasonic sensor: 4[12]\.\d cm/);
    expect(out).toMatch(/Push button \(6x6 mm\): not pressed/);
    expect(out).toMatch(/BH1750 light sensor \(GY-302\): \d+\.\d lx/);
    expect(out).toMatch(/DS3231 precision RTC: the clock was never set/);
  }, 60_000);

  it.each(SCREEN_TYPES)("the %s's program draws through machine.SPI exactly what the console's steps draw (R198)", async (type) => {
    const b = builder();
    const pico = b.add("pi-pico-2");
    const screen = b.add(type);
    const sharp = type === "sharp-memory-lcd-144x168"; // no DC or RST, CS active HIGH
    const power = type === "st7735r-tft-128x160" || type === "gc9a01-tft-round" || type === "ssd1331-oled-96x64" ? "vcc" : "vin";
    b.wire([screen, power], [pico, "pin36"]);
    b.wire([screen, "gnd"], [pico, "pin38"]);
    b.wire([screen, "sck"], [pico, "pin24"]); // GP18, SPI0 SCK
    b.wire([screen, "mosi"], [pico, "pin25"]); // GP19, SPI0 TX
    b.wire([screen, "cs"], [pico, "pin22"]); // GP17
    if (!sharp) {
      b.wire([screen, "dc"], [pico, "pin26"]); // GP20
      b.wire([screen, "rst"], [pico, "pin27"]); // GP21
    }
    if (type === "st7735r-tft-128x160") b.wire([screen, "lite"], [pico, "pin29"]); // GP22
    // The ILI9341 breakout ships in its 8-bit mode: IM1-IM3 to its own 3Vo for SPI (R202).
    if (type === "ili9341-tft-touch") for (const im of ["im1", "im2", "im3"]) b.wire([screen, im], [screen, "3v3"]);
    expect(runChecks(b.design).map((w) => w.what)).toEqual([]);
    const { out, err, sim } = await play(b.design, pico);
    expect(err).toBe("");
    expect(out).not.toMatch(/Traceback/);
    const v = seen(sim, screen, "screen")!;
    expect(v.light).toBe(1);
    // The same picture from the steps, on a bare model: the start-up, the fill, Hello!, then the two turns' numbers.
    const key = {};
    const bare = (sharp ? sharpScreen : spiScreen(type))({ partId: "x", part: { id: "x", type, name: "", x: 0, y: 0, settings: {} }, def: { id: type }, random: () => 0, fixedLevel: () => null, neighbour: () => null } as unknown as DeviceContext);
    bare.write("rst", { kind: "float" }, 0);
    const y = 8 * TEXT_SIZE * 2;
    for (const st of [...startSteps(type, false, key), ...fillSteps(type, SCREEN_BACKGROUND, key), ...textSteps(type, "Hello!", 0, 0, SCREEN_INK, SCREEN_BACKGROUND, undefined, key), ...textSteps(type, "1", 0, y, SCREEN_INK, SCREEN_BACKGROUND, undefined, key), ...textSteps(type, "2", 0, y, SCREEN_INK, SCREEN_BACKGROUND, undefined, key)])
      if ("cmd" in st) bare.screenCommand!(st.cmd, st.data);
    const want = bare.visual(0);
    expect(want.kind === "screen" && v.pixels.every((px, i) => px === want.pixels[i])).toBe(true);
    expect(v.pixels[0]).toBe(sharp ? SHARP_BLACK : SCREEN_BACKGROUND);
  }, 60_000);

  it("a bare TT motor behind a TB6612FNG with its own batteries turns forward, then back, and is left stopped and asleep", async () => {
    const b = builder();
    const pico = b.add("pi-pico-2");
    const motor = b.add("tt-gear-motor");
    const tb = b.add("tb6612fng");
    const pack = b.add("aa-pack-4");
    b.wire([pack, "plus"], [tb, "vm"]);
    b.wire([pack, "minus"], [tb, "gnd1"]);
    b.wire([tb, "gnd2"], [pico, "pin38"]);
    b.wire([tb, "vcc"], [pico, "pin36"]);
    b.wire([tb, "ao1"], [motor, "m1"]);
    b.wire([tb, "ao2"], [motor, "m2"]);
    b.wire([tb, "ain1"], [pico, "pin21"]);
    b.wire([tb, "ain2"], [pico, "pin22"]);
    b.wire([tb, "pwma"], [pico, "pin20"]);
    b.wire([tb, "stby"], [pico, "pin19"]);
    const speeds: number[] = [];
    const { out, err, sim, last } = await play(b.design, pico, (board) => speeds.push(seen(board, motor, "motor")!.speed));
    expect(err).toBe("");
    expect(out).toContain("TT gear motor (TB6612FNG motor driver A01/A02): forward");
    expect(Math.max(...speeds)).toBeGreaterThan(0);
    expect(Math.min(...speeds)).toBeLessThan(0);
    expect(speeds.indexOf(Math.max(...speeds))).toBeLessThan(speeds.indexOf(Math.min(...speeds)));
    expect(seen(sim, motor, "motor")!.speed).toBe(0);
    expect(last.get("pin19")).toEqual({ kind: "level", level: 0 }); // STBY low: asleep
  }, 60_000);

  it("a bare NEMA 17 behind an A4988 with its own LiPo takes 50 steps and comes back", async () => {
    const b = builder();
    const pico = b.add("pi-pico-2");
    const motor = b.add("nema17-stepper");
    const drv = b.add("a4988");
    const lipo = b.add("lipo-3s");
    b.wire([lipo, "plus"], [drv, "vmot"]);
    b.wire([lipo, "minus"], [drv, "gnd1"]);
    b.wire([drv, "gnd2"], [pico, "pin38"]);
    b.wire([drv, "vdd"], [pico, "pin36"]);
    b.wire([drv, "rst"], [drv, "slp"]);
    for (const [a, m] of [["out1a", "a1"], ["out1b", "a2"], ["out2a", "b1"], ["out2b", "b2"]]) b.wire([drv, a], [motor, m]);
    b.wire([drv, "step"], [pico, "pin21"]);
    b.wire([drv, "dir"], [pico, "pin22"]);
    b.wire([drv, "en"], [pico, "pin20"]);
    const angles: number[] = [];
    const { err, last } = await play(b.design, pico, (board) => {
      angles.push(seen(board, motor, "stepper")!.angle);
    });
    expect(err).toBe("");
    const far = Math.max(...angles.map(Math.abs));
    expect(far).toBeCloseTo(50 * 1.8, 0);
    expect(Math.abs(angles.at(-1)!)).toBeLessThan(1);
    expect(last.get("pin20")).toEqual({ kind: "level", level: 1 }); // EN high: the motor's coils are off
  }, 60_000);
});
