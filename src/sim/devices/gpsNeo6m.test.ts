import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import type { DeviceContext } from "../types";
import { gpsNeo6m } from "./gpsNeo6m";
import { GPS_BAUD, ggaSentence, nmeaChecksum, nmeaCoordinate, nmeaPosition, nmeaPython, nmeaSentence, nmeaTime, parseNmea, rmcSentence } from "./nmeaMath";

const ctx: DeviceContext = {
  partId: "g",
  part: { id: "g", type: "gps-neo6m", name: "", x: 0, y: 0, settings: {} },
  def: getPart("gps-neo6m")!,
  random: () => 0,
  fixedLevel: () => null,
  neighbour: () => null,
};
const text = (bytes: number[]) => String.fromCharCode(...bytes);
const lines = (bytes: number[]) => text(bytes).split("\r\n").filter(Boolean);

describe("NMEA maths", () => {
  it("the checksum of the convention's own example sentence is 47", () => {
    const body = "GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,";
    expect(nmeaChecksum(body)).toBe("47");
    expect(nmeaSentence(body)).toBe("$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47");
    expect(parseNmea("$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47")?.name).toBe("GPGGA");
    // a wrong digit, a missing star, a lower-case checksum
    expect(parseNmea("$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*48")).toBeNull();
    expect(parseNmea("GPGGA,1*00")).toBeNull();
    expect(parseNmea("$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47\r\n")).not.toBeNull();
    expect(nmeaChecksum("A")).toBe("41");
    expect(nmeaChecksum("")).toBe("00");
  });

  it("reads the convention's example position: 48 07.038 N, 11 31.000 E", () => {
    const p = nmeaPosition("$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47")!;
    expect(p.lat).toBeCloseTo(48.1173, 4);
    expect(p.lon).toBeCloseTo(11.516667, 5);
    expect(nmeaPosition("$GPRMC,123519,A,4807.038,N,01131.000,E,022.4,084.4,230394,003.1,W*6A")?.lat).toBeCloseTo(48.1173, 4);
  });

  it("formats times, degrees and minutes", () => {
    expect(nmeaTime(0)).toBe("000000.00");
    expect(nmeaTime(3661)).toBe("010101.00");
    expect(nmeaTime(86400 + 5)).toBe("000005.00");
    expect(nmeaCoordinate(51.4779, "lat")).toEqual({ field: "5128.6740", hemi: "N" });
    expect(nmeaCoordinate(-0.5, "lon")).toEqual({ field: "00030.0000", hemi: "W" });
    expect(nmeaCoordinate(-90, "lat")).toEqual({ field: "9000.0000", hemi: "S" });
    expect(nmeaCoordinate(179.99999999, "lon")).toEqual({ field: "18000.0000", hemi: "E" }); // minutes would round to 60
  });

  it("builds fix and no-fix sentences whose checksums are right, and reads them back", () => {
    for (const fix of [{ lat: 51.4779, lon: -0.0015 }, { lat: -33.8688, lon: 151.2093 }, { lat: 0, lon: 0 }, null]) {
      for (const s of [ggaSentence(7, fix), rmcSentence(7, fix)]) {
        expect(parseNmea(s), s).not.toBeNull();
        const p = nmeaPosition(s);
        if (!fix) expect(p).toBeNull();
        else {
          expect(p!.lat).toBeCloseTo(fix.lat, 5);
          expect(p!.lon).toBeCloseTo(fix.lon, 5);
        }
      }
    }
    expect(ggaSentence(1, null)).toMatch(/^\$GPGGA,000001\.00,,,,,0,00,,,M,,M,,\*[0-9A-F]{2}$/);
    expect(rmcSentence(1, null)).toMatch(/^\$GPRMC,000001\.00,V,,,,,,,,,,N\*[0-9A-F]{2}$/);
    expect(nmeaPosition("not nmea")).toBeUndefined();
    expect(nmeaPosition(nmeaSentence("GPGSV,1,1,00"))).toBeUndefined();
  });

  it("has Python source with the same checksum and field arithmetic", () => {
    const py = nmeaPython("").join("\n");
    expect(py).toContain("x ^= ord(ch)");
    expect(py).toContain("'%02X' % x");
    expect(py).toContain("f[at][:2]");
    expect(py).toContain("f[at + 2][:3]");
  });
});

describe("NEO-6M GPS", () => {
  it("sends on TxD at 9600 baud and takes nothing on a receiving pin", () => {
    const d = gpsNeo6m(ctx);
    expect(GPS_BAUD).toBe(9600);
    expect(d.serial).toMatchObject({ baud: 9600, rxPin: null, txPin: "txd" });
    d.serial!.receive([1, 2, 3], 0); // ignored
    expect(d.uart).toBeUndefined();
  });

  it("sends a GGA and an RMC sentence once a second of the board's clock, starting at 00:00:00", () => {
    const d = gpsNeo6m(ctx);
    expect(lines(d.serial!.transmit(4096, 0))).toEqual([ggaSentence(0, { lat: 51.4779, lon: 0 }), rmcSentence(0, { lat: 51.4779, lon: 0 })]);
    expect(d.serial!.transmit(4096, 999)).toEqual([]);
    const two = lines(d.serial!.transmit(4096, 2500));
    expect(two).toHaveLength(4);
    expect(two[0]).toMatch(/^\$GPGGA,000001\.00,/);
    expect(two[2]).toMatch(/^\$GPGGA,000002\.00,/);
    for (const s of two) expect(parseNmea(s), s).not.toBeNull();
    // The bytes are ASCII with CR LF ends.
    expect(text(d.serial!.transmit(4096, 3000))).toMatch(/^\$GPGGA,000003\.00,.*\r\n\$GPRMC,000003\.00,.*\r\n$/);
  });

  it("after a long jump of the clock it sends only the last few seconds, not a day of them", () => {
    const d = gpsNeo6m(ctx);
    const got = lines(d.serial!.transmit(1_000_000, 86_400_000));
    expect(got.length).toBeLessThanOrEqual(20);
    expect(got[got.length - 1]).toMatch(/^\$GPRMC,000000\.00,/); // the day wraps to 00:00:00
  });

  it("follows the fix, latitude and longitude knobs", () => {
    const d = gpsNeo6m(ctx);
    expect(d.scene.map((k) => k.id)).toEqual(["fix", "latitude", "longitude"]);
    d.setScene("latitude", -33.8688);
    d.setScene("longitude", 151.2093);
    const fixed = nmeaPosition(lines(d.serial!.transmit(4096, 0))[0])!;
    expect(fixed.lat).toBeCloseTo(-33.8688, 4);
    expect(fixed.lon).toBeCloseTo(151.2093, 4);
    d.setScene("fix", false);
    const out = lines(d.serial!.transmit(4096, 1000));
    expect(out[0]).toMatch(/,,,,,0,00,/);
    expect(out[1]).toMatch(/,V,/);
    expect(out.map(nmeaPosition)).toEqual([null, null]);
    expect(d.visual(1000)).toEqual({ kind: "gps", fix: false, lat: -33.8688, lon: 151.2093 });
    // knobs are clamped to the globe
    d.setScene("latitude", 120);
    d.setScene("longitude", -400);
    expect(d.scene.slice(1).map((k) => (k as { value: number }).value)).toEqual([90, -180]);
  });

  it("keeps at most a few KB if nobody reads", () => {
    const d = gpsNeo6m(ctx);
    for (let t = 0; t < 500_000; t += 5000) d.serial!.transmit(0, t);
    expect(d.serial!.transmit(1_000_000, 500_000).length).toBeLessThanOrEqual(2048 + 1500);
  });
});
