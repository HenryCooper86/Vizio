import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import type { DeviceContext } from "../types";
import { dht22 } from "./dht22";
import { DHT_MIN_INTERVAL_MS, dhtDecode, dhtDecodePython, dhtFrame } from "./dht22Math";

const ctx: DeviceContext = {
  partId: "d",
  part: { id: "d", type: "dht22", name: "", x: 0, y: 0, settings: {} },
  def: getPart("dht22")!,
  random: () => 0,
  fixedLevel: () => null,
  neighbour: () => null,
};

describe("DHT22 frame", () => {
  it("is humidity x10, temperature x10 and their sum, as the sensor sends it", () => {
    // 65.2 % and 35.1 C: 0x028C, 0x015F, checksum 0x02 + 0x8C + 0x01 + 0x5F = 0xEE
    expect(dhtFrame(35.1, 65.2)).toEqual([0x02, 0x8c, 0x01, 0x5f, 0xee]);
    expect(dhtDecode([0x02, 0x8c, 0x01, 0x5f, 0xee])).toEqual({ celsius: 35.1, humidity: 65.2 });
  });

  it("carries the sign in the top bit of the temperature", () => {
    const f = dhtFrame(-10.1, 40);
    expect(f[2]).toBe(0x80);
    expect(f[3]).toBe(0x65);
    expect(dhtDecode(f)).toEqual({ celsius: -10.1, humidity: 40 });
    expect(dhtFrame(-0.04, 0)[2]).toBe(0); // rounds to zero: no sign
  });

  it("round-trips the whole range and refuses a bad checksum or length", () => {
    for (const c of [-40, -0.5, 0, 22, 80]) for (const h of [0, 45.5, 100]) expect(dhtDecode(dhtFrame(c, h))).toEqual({ celsius: c, humidity: h });
    expect(dhtDecode([1, 2, 3, 4, 5])).toBeNull();
    expect(dhtDecode([1, 2, 3])).toBeNull();
  });

  it("has Python decoding lines with the same arithmetic", () => {
    const text = dhtDecodePython("").join("\n");
    expect(text).toContain("& 0xFF != data[4]");
    expect(text).toContain("data[2] & 0x80");
  });
});

describe("DHT22 device", () => {
  it("has temperature (-40 to 80) and humidity (0 to 100) knobs, the part's own ranges", () => {
    const d = dht22(ctx);
    expect(d.scene).toEqual([
      { id: "temperature", kind: "range", min: -40, max: 80, step: 0.5, value: 22, unit: "degC" },
      { id: "humidity", kind: "range", min: 0, max: 100, step: 1, value: 45, unit: "%" },
    ]);
    d.setScene("temperature", 500);
    d.setScene("humidity", -4);
    expect(dhtDecode(d.dhtFrame!(0))).toEqual({ celsius: 80, humidity: 0 });
  });

  it("the first read is taken at once; a read sooner than 2 s later gets the previous values", () => {
    const d = dht22(ctx);
    expect(dhtDecode(d.dhtFrame!(0))).toEqual({ celsius: 22, humidity: 45 });
    d.setScene("temperature", 30);
    d.setScene("humidity", 60);
    expect(dhtDecode(d.dhtFrame!(1999))).toEqual({ celsius: 22, humidity: 45 });
    expect(DHT_MIN_INTERVAL_MS).toBe(2000);
    expect(dhtDecode(d.dhtFrame!(2000))).toEqual({ celsius: 30, humidity: 60 });
    // the rule counts from the last reading actually taken, not from the refused one
    d.setScene("temperature", -5);
    expect(dhtDecode(d.dhtFrame!(3500))).toEqual({ celsius: 30, humidity: 60 });
    expect(dhtDecode(d.dhtFrame!(4000))).toEqual({ celsius: -5, humidity: 60 });
  });

  it("the reading is the knob, with no noise, at a tenth", () => {
    const d = dht22(ctx);
    d.setScene("temperature", 21.5);
    expect(dhtDecode(d.dhtFrame!(0))!.celsius).toBe(21.5);
  });

  it("idles high on the data pin (the pull-up) and shows a climate badge with no pressure", () => {
    const d = dht22(ctx);
    expect(d.read("data", 0)).toBe(1);
    expect(d.read("vcc", 0)).toBeNull();
    expect(d.visual(0)).toEqual({ kind: "climate", celsius: 22, humidity: 45, hpa: null });
  });
});
