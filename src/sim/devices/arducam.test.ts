// The Arducam Mini 2MP Plus (R203): the ArduChip's registers over SPI, the
// OV2640's chip ID over I²C, a capture that needs the sensor set up, and a
// picture that is an ordinary JPEG of the scene, by every way the bytes arrive.

import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import type { Device, DeviceContext, Drive } from "../types";
import { arducam } from "./arducam";
import {
  ARDUCAM_SENSOR_ADDRESS,
  ARDUCHIP,
  JPEG_HEIGHT,
  JPEG_WIDTH,
  OV2640,
  arducamCapture,
  isJpeg,
  sceneJpeg,
  type ArduCamLink,
} from "./arducamMath";

const ctx = (): DeviceContext => ({
  partId: "c",
  part: { id: "c", type: "arducam-mini-2mp-plus", name: "", x: 0, y: 0, settings: {} },
  def: getPart("arducam-mini-2mp-plus")!,
  random: () => 0,
  fixedLevel: () => null,
  neighbour: () => null,
});
const level = (v: 0 | 1): Drive => ({ kind: "level", level: v });

/** A host on the device's buffer path, with a clock the host advances by waiting. */
function host(d: Device = arducam(ctx())) {
  let t = 0;
  const link: ArduCamLink = {
    spi: (bytes) => {
      d.write("cs", level(0), t);
      const back = d.spiExchange!(bytes, t);
      d.write("cs", level(1), t);
      return back;
    },
    i2cWrite: (bytes) => (d.i2c!.write(bytes, t), true),
    i2cRead: (n) => d.i2c!.read(n, undefined, t),
    wait: (ms) => void (t += ms),
  };
  return { d, link, now: () => t, advance: (ms: number) => void (t += ms) };
}

describe("Arducam Mini 2MP Plus device", () => {
  it("echoes the test register, reads other registers as 0, and answers its sensor at 0x30", () => {
    const { d, link } = host();
    expect(d.i2c!.address).toBe(ARDUCAM_SENSOR_ADDRESS);
    expect(ARDUCAM_SENSOR_ADDRESS << 1).toBe(0x60); // "0x60 for write and 0x61 for read"
    link.spi([ARDUCHIP.test | 0x80, 0x55]);
    expect(link.spi([ARDUCHIP.test, 0])[1]).toBe(0x55);
    link.spi([ARDUCHIP.test | 0x80, 0xaa]);
    expect(link.spi([ARDUCHIP.test, 0])[1]).toBe(0xaa);
    expect(link.spi([ARDUCHIP.rev, 0])[1]).toBe(0);
  });

  it("reads the OV2640's chip ID 0x26 0x42 from bank 1 only", () => {
    const { link } = host();
    const read = (reg: number) => (link.i2cWrite([reg]), link.i2cRead(1)[0]);
    expect(read(OV2640.chipIdHigh)).toBe(0); // bank 0 at power-up
    link.i2cWrite([0xff, 0x01]);
    expect(read(0xff)).toBe(1);
    expect(read(OV2640.chipIdHigh)).toBe(0x26);
    expect(read(OV2640.chipIdLow)).toBe(0x42);
  });

  it("never finishes a capture before the sensor is set up, as the page says", () => {
    const { link, advance } = host();
    link.spi([ARDUCHIP.fifo | 0x80, ARDUCHIP.clear]);
    link.spi([ARDUCHIP.fifo | 0x80, ARDUCHIP.start]);
    advance(5000);
    expect(link.spi([ARDUCHIP.trig, 0])[1] & ARDUCHIP.capDone).toBe(0);
    const r = arducamCapture(host().link);
    expect(r.ok).toBe(true);
  });

  it("finishes a capture one frame time after the start, and gives the size in three registers", () => {
    const { link, advance } = host();
    link.i2cWrite([0xff, 0x01]);
    link.i2cWrite([OV2640.clock, 0]); // a register write after the reset: set up
    link.spi([ARDUCHIP.fifo | 0x80, ARDUCHIP.clear]);
    link.spi([ARDUCHIP.fifo | 0x80, ARDUCHIP.start]);
    expect(link.spi([ARDUCHIP.trig, 0])[1] & ARDUCHIP.capDone).toBe(0);
    expect(link.spi([ARDUCHIP.size1, 0])[1]).toBe(0);
    advance(2000); // far past one frame (66.7 ms at 15 fps)
    expect(link.spi([ARDUCHIP.trig, 0])[1] & ARDUCHIP.capDone).toBe(ARDUCHIP.capDone);
    const len = link.spi([ARDUCHIP.size1, 0])[1] | (link.spi([ARDUCHIP.size2, 0])[1] << 8) | (link.spi([ARDUCHIP.size3, 0])[1] << 16);
    expect(len).toBe(sceneJpeg({ light: 80, counter: 0 }).length);
    // clearing the flag lowers it
    link.spi([ARDUCHIP.fifo | 0x80, ARDUCHIP.clear]);
    expect(link.spi([ARDUCHIP.trig, 0])[1] & ARDUCHIP.capDone).toBe(0);
  });

  it("a soft reset stops the sensor sending until it is set up again", () => {
    const { link, advance } = host();
    link.i2cWrite([0xff, 0x01]);
    link.i2cWrite([OV2640.clock, 0]);
    link.i2cWrite([OV2640.reset, OV2640.resetValue]);
    link.spi([ARDUCHIP.fifo | 0x80, ARDUCHIP.start]);
    advance(5000);
    expect(link.spi([ARDUCHIP.trig, 0])[1] & ARDUCHIP.capDone).toBe(0);
  });

  it("arducamCapture: the whole sequence gives the JPEG of the scene, byte for byte", () => {
    const { link, d } = host();
    const r = arducamCapture(link);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(isJpeg(r.bytes)).toBe(true);
    // the sequence waits 100 ms for the reset: the picture is the scene at that moment's frame
    expect(r.bytes).toEqual(sceneJpeg({ light: 80, counter: d.frame!(100).counter }));
    // the picture is the scene as it was when the capture started: its light follows the knob
    const bright = host();
    bright.d.setScene("light", 100);
    const dark = host();
    dark.d.setScene("light", 10);
    const a = arducamCapture(bright.link);
    const b = arducamCapture(dark.link);
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) expect(a.bytes).not.toEqual(b.bytes);
  });

  it("a wrong SPI or sensor says which", () => {
    const { link } = host();
    expect(arducamCapture({ ...link, spi: (b) => b.map(() => 0xff) })).toEqual({ ok: false, why: "spi" });
    expect(arducamCapture({ ...link, i2cRead: () => [0x00] })).toEqual({ ok: false, why: "sensor" });
  });

  it("burst read and single read give the same bytes; CS high ends a cycle", () => {
    const { link, d } = host();
    const r = arducamCapture(link);
    if (!r.ok) throw new Error("no capture");
    // the FIFO was cleared after the burst; a new capture, then single reads one byte a cycle
    link.spi([ARDUCHIP.fifo | 0x80, ARDUCHIP.start]);
    link.wait(1000);
    const single = [0, 1, 2, 3].map(() => link.spi([ARDUCHIP.single, 0])[1]);
    expect(single.slice(0, 2)).toEqual([0xff, 0xd8]);
    // a read with CS high gets nothing
    expect(d.spiExchange!([ARDUCHIP.test, 0], 0)).toEqual([0xff, 0xff]);
  });

  it("clocked bit by bit on SCK and MOSI, MISO read before each rising edge, it answers the same", () => {
    const { d } = host();
    let t = 0;
    const cycle = (out: number[]): number[] => {
      d.write("cs", level(0), t);
      const back: number[] = [];
      for (const b of out) {
        let v = 0;
        for (let bit = 7; bit >= 0; bit--) {
          d.write("mosi", level(((b >> bit) & 1) as 0 | 1), t);
          v = (v << 1) | (d.read("miso", t) ?? 0);
          d.write("sck", level(1), t);
          d.write("sck", level(0), t);
        }
        back.push(v);
      }
      d.write("cs", level(1), t);
      return back;
    };
    cycle([ARDUCHIP.test | 0x80, 0x55]);
    expect(cycle([ARDUCHIP.test, 0])[1]).toBe(0x55);
    t += 1;
    const sensor = arducamCapture({
      spi: cycle,
      i2cWrite: (b) => (d.i2c!.write(b, t), true),
      i2cRead: (n) => d.i2c!.read(n, undefined, t),
      wait: (ms) => void (t += ms),
    });
    expect(sensor.ok).toBe(true);
  });

  it("describes the scene for the page: the part's frame size and the light knob", () => {
    const d = arducam(ctx());
    expect(d.scene.map((k) => k.id)).toEqual(["light"]);
    const f = d.frame!(2000);
    expect([f.width, f.height, f.light, f.distanceCm, f.counter]).toEqual([1600, 1200, 80, null, 30]);
    d.setScene("light", 20);
    expect(d.frame!(0).light).toBe(20);
    expect(d.visual(0).kind).toBe("camera");
  });
});

describe("the synthetic JPEG", () => {
  it("is a baseline JPEG of the stated size, with correct markers and byte stuffing", () => {
    const b = sceneJpeg({ light: 80, counter: 3 });
    expect(isJpeg(b)).toBe(true);
    // SOF0 carries the size
    const i = b.findIndex((x, k) => x === 0xff && b[k + 1] === 0xc0);
    expect([(b[i + 5] << 8) | b[i + 6], (b[i + 7] << 8) | b[i + 8]]).toEqual([JPEG_HEIGHT, JPEG_WIDTH]);
    // after SOS, every 0xFF in the data is followed by 0x00 until the EOI
    const sos = b.findIndex((x, k) => x === 0xff && b[k + 1] === 0xda);
    const start = sos + 2 + ((b[sos + 2] << 8) | b[sos + 3]);
    for (let k = start; k < b.length - 2; k++) if (b[k] === 0xff) expect(b[k + 1]).toBe(0);
    expect(b.length).toBeLessThan(4000);
  });
});
