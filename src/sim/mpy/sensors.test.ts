// @vitest-environment node
// The VL53L0X, PIR, DHT22, NEO-6M, joystick, potentiometer and rotary encoder
// under real MicroPython: the ADC, Pin and UART shims reach them, the dht
// module asks the bridge, and vizio.py's range_mm(i2c) and gps do their work
// in Python.

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runChecks } from "../../checks";
import { builder } from "../../checks/testing";
import { pinSetup } from "../../export/pinSetup";
import { simModel } from "../model";
import type { SimBoard } from "../types";
import { exampleProgram } from "./example";
import { createRuntime, type Runtime } from "./runtime";
import { DHT_PY, GPS_PY, RANGE_MM_PY } from "./shims";
import { WASM_URL } from "./testing";

function design() {
  const b = builder();
  const p = b.add("pi-pico-2");
  const pot = b.add("potentiometer-10k");
  const js = b.add("joystick-ky023");
  const pir = b.add("pir-hc-sr501");
  const dht = b.add("dht22");
  const enc = b.add("rotary-encoder-ky040");
  const gps = b.add("gps-neo6m");
  const tof = b.add("vl53l0x");
  b.wire([pot, "vcc"], [p, "pin36"]);
  b.wire([pot, "gnd"], [p, "pin3"]);
  b.wire([pot, "wiper"], [p, "pin31"]); // GP26
  b.wire([js, "vcc"], [p, "pin36"]);
  b.wire([js, "gnd"], [p, "pin3"]);
  b.wire([js, "vrx"], [p, "pin32"]); // GP27
  b.wire([js, "vry"], [p, "pin34"]); // GP28
  b.wire([js, "sw"], [p, "pin14"]); // GP10
  b.wire([pir, "vcc"], [p, "pin40"]);
  b.wire([pir, "gnd"], [p, "pin38"]);
  b.wire([pir, "out"], [p, "pin19"]); // GP14
  b.wire([dht, "vcc"], [p, "pin36"]);
  b.wire([dht, "gnd"], [p, "pin3"]);
  b.wire([dht, "data"], [p, "pin21"]); // GP16
  b.wire([enc, "vcc"], [p, "pin36"]);
  b.wire([enc, "gnd"], [p, "pin3"]);
  b.wire([enc, "clk"], [p, "pin22"]); // GP17
  b.wire([enc, "dt"], [p, "pin24"]); // GP18
  b.wire([enc, "sw"], [p, "pin25"]); // GP19
  b.wire([gps, "vcc"], [p, "pin40"]);
  b.wire([gps, "gnd"], [p, "pin38"]);
  b.wire([gps, "txd"], [p, "pin2"]); // GP1, UART0 RX
  b.wire([tof, "vin"], [p, "pin36"]);
  b.wire([tof, "gnd"], [p, "pin3"]);
  b.wire([tof, "sda"], [p, "pin6"]); // GP4
  b.wire([tof, "scl"], [p, "pin7"]); // GP5
  return { design: b.design, p, pot, js, pir, dht, enc, gps, tof };
}

describe("real MicroPython and the seven parts", () => {
  const { design: d, p, pot, js, pir, dht, enc, gps, tof } = design();
  let board: SimBoard;
  let rt: Runtime;
  const out: string[] = [];
  const say = async (line: string) => {
    out.length = 0;
    await rt.feedLine(line);
    return [...out];
  };
  const knob = (id: string, knobId: string, v: number | boolean) => board.devices.find((x) => x.part.id === id)!.device!.setScene(knobId as never, v);

  beforeAll(async () => {
    board = simModel(d, runChecks(d), p);
    rt = await createRuntime(board, { wasmUrl: WASM_URL, wait: () => {}, onStdout: (l) => out.push(l), onStderr: (l) => out.push(l) });
    rt.preRun(pinSetup(d, p, "en")!.code);
  }, 30_000);
  afterAll(() => rt?.dispose());

  it("every part is simulated", () => {
    expect(board.devices.map((x) => x.why)).toEqual(Array(7).fill(null));
  });

  it("ADC reads the potentiometer and the joystick's axes over 0 to 3.3 V", async () => {
    await say("from machine import ADC");
    expect(await say("print(ADC(potentiometer_10k_2).read_u16())")).toEqual(["32768"]);
    knob(pot, "turn", 100);
    expect(await say("print(ADC(Pin(26)).read_u16())")).toEqual(["65535"]);
    knob(pot, "turn", 0);
    expect(await say("print(ADC(26).read_u16())")).toEqual(["0"]);
    knob(js, "stickX", 100);
    knob(js, "stickY", -100);
    expect(await say("print(ADC(joystick_ky023_vrx).read_u16(), ADC(joystick_ky023_vry).read_u16())")).toEqual(["65535 0"]);
  });

  it("Pin reads the PIR, the switch (with the pull-up) and the encoder's lines", async () => {
    expect(await say("print(pir_hc_sr501_out.value())")).toEqual(["0"]);
    knob(pir, "motion", true);
    expect(await say("print(pir_hc_sr501_out.value())")).toEqual(["1"]);
    await say("sw = Pin(10, Pin.IN, Pin.PULL_UP)");
    expect(await say("print(sw.value())")).toEqual(["1"]);
    knob(js, "pressed", true);
    expect(await say("print(sw.value())")).toEqual(["0"]);
    expect(await say("print(rotary_encoder_ky040_clk.value(), rotary_encoder_ky040_dt.value())")).toEqual(["1 1"]);
    knob(enc, "position", 1);
    expect(await say("print(rotary_encoder_ky040_clk.value(), rotary_encoder_ky040_dt.value())")).toEqual(["0 1"]); // CLK falls first
    await say("import time");
    await say("time.sleep_ms(10)");
    expect(await say("print(rotary_encoder_ky040_clk.value(), rotary_encoder_ky040_dt.value())")).toEqual(["1 1"]);
  });

  it("dht.DHT22(Pin(n)) asks the bridge: values, the 2 s rule, and the missing sensor", async () => {
    await say("import dht");
    await say("sensor = dht.DHT22(Pin(16))");
    expect(await say("print(sensor.temperature())")).toEqual(["0.0"]);
    await say("sensor.measure()");
    expect(await say("print(sensor.temperature(), sensor.humidity())")).toEqual(["22.0 45.0"]);
    knob(dht, "temperature", -7.5);
    knob(dht, "humidity", 61);
    await say("sensor.measure()");
    expect(await say("print(sensor.temperature())")).toEqual(["22.0"]); // too soon
    await say("time.sleep(2)");
    await say("sensor.measure()");
    expect(await say("print(sensor.temperature(), sensor.humidity())")).toEqual(["-7.5 61.0"]);
    const err = (await say("dht.DHT22(Pin(3)).measure()")).join("\n");
    expect(err).toContain("OSError: [Errno 110] ETIMEDOUT");
  });

  it("vizio.range_mm(i2c) does the single shot in Python", async () => {
    await say("from vizio import range_mm");
    expect(await say("print(range_mm(i2c))")).toEqual(["300"]);
    knob(tof, "distance", 1750);
    expect(await say("print(range_mm(i2c))")).toEqual(["1750"]);
    knob(tof, "distance", 2200);
    expect(await say("print(range_mm(i2c))")).toEqual(["8190"]);
    expect(await say("print(i2c.scan())")).toEqual(["[41]"]);
  });

  it("vizio.gps reads the module's NMEA lines over a UART and works out the position in Python", async () => {
    await say("from machine import UART");
    await say("from vizio import gps, nmea_position");
    await say("gps.use(UART(0, 9600, rx=Pin(1)))");
    expect((await say("print(gps.sentence())"))[0]).toMatch(/^\$GPGGA,000000\.00,5128\.6740,N,00000\.0000,E,1,,,,M,,M,,\*[0-9A-F]{2}$/);
    const [lat, lon] = (await say("print(gps.position())"))[0].replace(/[()]/g, "").split(", ").map(Number);
    expect(lat).toBeCloseTo(51.4779, 4);
    expect(lon).toBeCloseTo(0, 4);
    const [elat, elon] = (await say("print(nmea_position('$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47'))"))[0].replace(/[()]/g, "").split(", ").map(Number);
    expect(elat).toBeCloseTo(48.1173, 4);
    expect(elon).toBeCloseTo(11.516667, 4);
    expect(await say("print(nmea_position('$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*48'))")).toEqual(["None"]); // a wrong checksum
    knob(gps, "fix", false);
    await say("time.sleep(2)");
    // the lines already on the wire come first; after them the no-fix ones
    const rest = [];
    for (let i = 0; i < 8; i++) rest.push((await say("print(gps.position())"))[0]);
    expect(rest).toContain("None");
  });

  it("the Program editor's example reads them", () => {
    const code = exampleProgram(board, pinSetup(d, p, "en")!.code, "en");
    for (const needle of [
      "from vizio import range_mm, gps",
      "import dht",
      "from machine import ADC",
      "from machine import UART",
      "dht_sensor = dht.DHT22(Pin(DHT22_DATA))",
      "gps.use(UART(0, 9600, rx=Pin(GPS_NEO6M_TXD)))",
      'print("range_mm", range_mm(i2c))',
      'print("motion", pir_hc_sr501_out.value())',
      'print("pot", ADC(POTENTIOMETER_10K_2).read_u16())',
      'print("joystick", ADC(JOYSTICK_KY023_VRX).read_u16(), ADC(JOYSTICK_KY023_VRY).read_u16())',
      "dht_sensor.measure()",
      'print("gps", gps.position())',
    ])
      expect(code, needle).toContain(needle);
  });

  it("Vizio Lab's vizio.py has the same range_mm and GPS code, and the lab has a dht module", () => {
    const lab = readFileSync(new URL("../../../lab/mpy/vizio.py", import.meta.url), "utf8");
    expect(lab).toContain(RANGE_MM_PY);
    expect(lab).toContain(GPS_PY);
    const dhtLab = readFileSync(new URL("../../../lab/mpy/dht.py", import.meta.url), "utf8");
    expect(dhtLab).toContain("class DHT22");
    expect(dhtLab).toContain("one-wire");
    expect(DHT_PY).toContain("_b.dht_read(self._gp)");
  });
});
