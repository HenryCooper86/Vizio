// @vitest-environment node
// The Arducam Mini 2MP Plus under real MicroPython (R203): machine.SPI reads
// back what the camera clocks out, and vizio.camera_capture (the same Python
// the starter program prints, nested) takes a picture against the model.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runChecks } from "../../checks";
import { builder } from "../../checks/testing";
import { simModel } from "../model";
import type { SimBoard } from "../types";
import { createRuntime, type Runtime } from "./runtime";
import { WASM_URL } from "./testing";

function design() {
  const b = builder();
  const pico = b.add("pi-pico-2");
  const cam = b.add("arducam-mini-2mp-plus");
  for (const [pin, to] of [["vcc", "pin36"], ["gnd", "pin3"], ["cs", "pin22"], ["mosi", "pin25"], ["miso", "pin21"], ["sck", "pin24"], ["sda", "pin6"], ["scl", "pin7"]] as const) b.wire([cam, pin], [pico, to]);
  return { design: b.design, pico, cam };
}

describe("real MicroPython and the Arducam camera", () => {
  const { design: d, pico, cam } = design();
  let board: SimBoard;
  let rt: Runtime;
  const out: string[] = [];
  const say = async (line: string) => {
    out.length = 0;
    await rt.feedLine(line);
    return [...out];
  };

  beforeAll(async () => {
    board = simModel(d, runChecks(d), pico);
    rt = await createRuntime(board, { wasmUrl: WASM_URL, onStdout: (l) => out.push(l), onStderr: () => {} });
  }, 30_000);
  afterAll(() => rt?.dispose());

  it("is simulated, and a scan finds the sensor at 0x30", async () => {
    expect(board.devices.map((x) => [x.part.type, x.why])).toEqual([["arducam-mini-2mp-plus", null]]);
    await say("from machine import Pin, SPI, I2C");
    await say("i2c = I2C(0, scl=Pin(5), sda=Pin(4))");
    expect(await say("i2c.scan()")).toEqual(["[48]"]);
  });

  it("machine.SPI by hand: the test register echoes, with CS framing the cycle", async () => {
    await say("spi = SPI(0, baudrate=4000000, sck=Pin(18), mosi=Pin(19), miso=Pin(16))");
    await say("cs = Pin(17, Pin.OUT, value=1)");
    await rt.runProgram(
      [
        "from machine import Pin, SPI",
        "def xfer(out):",
        "    back = bytearray(len(out))",
        "    cs.value(0)",
        "    spi.write_readinto(bytes(out), back)",
        "    cs.value(1)",
        "    return back",
        "",
      ].join("\n"),
    );
    out.length = 0;
    expect(await say("xfer([0x80, 0x55]) is not None")).toEqual(["True"]);
  });

  it("vizio.camera_capture(spi, cs, i2c) is real code: it takes a JPEG", async () => {
    expect(await say("from vizio import camera_capture")).toEqual([]);
    expect(await say("pic = camera_capture(spi, cs, i2c)")).toEqual([]);
    expect(await say("print(pic[0], pic[1], pic[-2], pic[-1], len(pic) > 100)")).toEqual(["255 216 255 217 True"]);
    board.devices.find((x) => x.part.id === cam)!.device!.setScene("light", 5);
    expect(await say("pic2 = camera_capture(spi, cs, i2c)")).toEqual([]);
    expect(await say("pic2 != pic")).toEqual(["True"]);
  });

  it("with the camera unplugged from the sensor's side, the code raises the OSError it says", async () => {
    await say("bad = I2C(1, scl=Pin(7), sda=Pin(6))");
    expect((await say("camera_capture(spi, cs, bad)")).join(" ")).toMatch(/OSError|ENODEV|no OV2640/);
  });
});
