// Designs saved before boards had ports must open as they were: same warnings,
// same pin positions. A board that gains ports grows at the bottom only.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { partBox } from "../ui/layout";
import { parseDesign } from "./schema";

const wire = (id: string, a: string, b: string) => {
  const [ap, apin] = a.split(":");
  const [bp, bpin] = b.split(":");
  return { id, a: { part: ap, pin: apin }, b: { part: bp, pin: bpin } };
};

// A version-1 file with two Raspberry Pi 5 boards and enough mistakes to touch
// most rules: a servo on a 5V pin, a 5 V sensor output on a 3.3 V pin, a
// sensor without ground, a 5 V sensor on 3V3, a Pi fed from a battery through its 5V pins, and a
// servo signal on a pin without PWM.
const V1_PI5_DESIGN = {
  schema: 1,
  id: "v1-pi5",
  name: "Old Pi 5 robot",
  createdAt: "2026-11-01T10:00:00.000Z",
  updatedAt: "2026-11-01T10:00:00.000Z",
  parts: [
    { id: "pi", type: "raspberry-pi-5", name: "Raspberry Pi 5", x: 300, y: 40, settings: { usb: true } },
    { id: "pi2", type: "raspberry-pi-5", name: "Second Pi", x: 900, y: 40, settings: { usb: false } },
    { id: "big", type: "mg996r", name: "Arm servo", x: 40, y: 40, settings: {} },
    { id: "sonar", type: "hc-sr04", name: "HC-SR04", x: 40, y: 260, settings: {} },
    { id: "imu", type: "mpu6050-gy521", name: "IMU", x: 40, y: 480, settings: {} },
    { id: "pack", type: "aa-pack-4", name: "Pack", x: 700, y: 600, settings: { cells: "alkaline" } },
    { id: "small", type: "sg90", name: "Pan servo", x: 1300, y: 40, settings: {} },
    { id: "sonar2", type: "hc-sr04", name: "Rear sonar", x: 40, y: 700, settings: {} },
  ],
  wires: [
    wire("w1", "big:vplus", "pi:pin2"),
    wire("w2", "big:gnd", "pi:pin6"),
    wire("w3", "big:signal", "pi:pin12"),
    wire("w4", "sonar:vcc", "pi:pin4"),
    wire("w5", "sonar:gnd", "pi:pin9"),
    wire("w6", "sonar:trig", "pi:pin16"),
    wire("w7", "sonar:echo", "pi:pin18"),
    wire("w8", "imu:vcc", "pi:pin1"),
    wire("w9", "imu:sda", "pi:pin3"),
    wire("w10", "imu:scl", "pi:pin5"),
    wire("w11", "pack:plus", "pi2:pin2"),
    wire("w12", "pack:minus", "pi2:pin6"),
    wire("w13", "small:vplus", "pi2:pin4"),
    wire("w14", "small:gnd", "pi2:pin14"),
    wire("w15", "small:signal", "pi2:pin11"),
    wire("w16", "sonar2:vcc", "pi:pin17"),
    wire("w17", "sonar2:gnd", "pi:pin20"),
  ],
  prices: {},
};

describe("old designs", () => {
  it("a version-1 Pi 5 design opens with identical warnings and pin positions", () => {
    const d = parseDesign(JSON.parse(JSON.stringify(V1_PI5_DESIGN)));
    expect(d.cables).toEqual([]);
    expect(runChecks(d)).toEqual(WANT_WARNINGS);
    for (const p of d.parts) {
      const saved = V1_PI5_DESIGN.parts.find((q) => q.id === p.id)!;
      expect([p.x, p.y], p.id).toEqual([saved.x, saved.y]);
      const box = partBox(p);
      expect(box.width, p.id).toBe(WANT_BOXES[p.id].width);
      expect(
        box.pins.map((q): Pin => [q.pin, q.side, q.x, q.y]),
        p.id,
      ).toEqual(WANT_BOXES[p.id].pins);
    }
  });

  // The RDK X5 gained its PoE header port (Task 17) after boards had ports,
  // and the box keeps its height: the PoE pill fits on the second pill row.
  // Later the X5 widened from 200 to 250 so its header labels aren't squeezed
  // (final review): its left pins and every pin's y stayed put, its right
  // pins moved from x 200 to 250 and CAM2 moved up beside CAM1. No saved X5
  // designs exist from before this round, so nothing saved moves.
  it("an RDK X5 keeps its pin and port positions after gaining its PoE port", () => {
    const box = partBox({
      id: "x5",
      type: "rdk-x5",
      name: "RDK X5",
      x: 300,
      y: 40,
      settings: { usb: true },
    });
    expect([box.width, box.height]).toEqual([250, 516]);
    expect(box.pins.map((q): Pin => [q.pin, q.side, q.x, q.y])).toEqual(
      WANT_X5_PINS,
    );
    expect(box.ports.map((q) => [q.port, q.x, q.y, q.w])).toEqual([
      ["usb", 53, 482, 86],
      ["cam1", 130, 482, 52],
      ["cam2", 190, 482, 52],
      ["poe", 36, 516, 52],
    ]);
  });

  // An RDK S100 design saved since 2026-11-04, before the S100 had its DC jack
  // port: a 2S LiPo wired to DC+ and DC−, and a sonar on the header. The
  // warnings and pin positions are what base 4b20737 gave. The empty jack's
  // lines stay out of the nets, so nothing changes; the port grows the box at
  // the bottom only.
  it("an S100 design with a 2S LiPo wired to DC+/DC− keeps the same warnings", () => {
    const d = parseDesign(JSON.parse(JSON.stringify(S100_LIPO_DESIGN)));
    expect(d.cables).toEqual([]);
    expect(runChecks(d)).toEqual(WANT_S100_WARNINGS);
    const s100 = d.parts.find((p) => p.id === "s100")!;
    const box = partBox(s100);
    expect(box.width).toBe(298);
    expect(box.pins.map((q): Pin => [q.pin, q.side, q.x, q.y])).toEqual(
      WANT_S100_PINS,
    );
  });
});

// An RDK S100 robot saved before the S100 had its DC jack port.
const S100_LIPO_DESIGN = {
  schema: 2,
  id: "s100-lipo",
  name: "S100 on a LiPo",
  createdAt: "2026-11-04T09:00:00.000Z",
  updatedAt: "2026-11-04T09:00:00.000Z",
  parts: [
    { id: "s100", type: "rdk-s100", name: "RDK S100", x: 300, y: 40, settings: { sw: "i2c", pcm: "wifi", supply: false } },
    { id: "lipo", type: "lipo-2s", name: "LiPo", x: 40, y: 40, settings: {} },
    { id: "sonar", type: "hc-sr04", name: "HC-SR04", x: 40, y: 400, settings: {} },
  ],
  wires: [
    wire("w1", "lipo:plus", "s100:dc-in"),
    wire("w2", "lipo:minus", "s100:dc-gnd"),
    wire("w3", "sonar:vcc", "s100:pin2"),
    wire("w4", "sonar:gnd", "s100:pin6"),
    wire("w5", "sonar:trig", "s100:pin11"),
    wire("w6", "sonar:echo", "s100:pin13"),
  ],
  cables: [],
  prices: {},
};

// What base 4b20737 gave for it, except that the S100's DC+ is under-fed (7.4 V
// against 12 V): power-wrong-place alone reports it, no longer too-much-current.
const WANT_S100_WARNINGS = [
  {
    id: "voltage-mismatch:s100:pin13,sonar:echo",
    rule: "voltage-mismatch",
    severity: "problem",
    what: "HC-SR04's Echo sends 5 V into RDK S100's 40PIN_GPIO1 (pin 13), which can't take 5 V.",
    why: "Too much voltage can permanently damage 40PIN_GPIO1 (pin 13), or the whole RDK S100.",
    fix: "Put the Logic level shifter (4-channel) between them: Echo → HV1 and LV1 → 40PIN_GPIO1 (pin 13), with HV on 5 V and LV on 3.3 V.",
    parts: ["sonar", "s100"],
    wires: ["w6"],
    estimate: false,
  },
  {
    id: "power-wrong-place:lipo:plus,s100:dc-in",
    rule: "power-wrong-place",
    severity: "problem",
    what: "LiPo's + gives 7.4 V, which may be too low for RDK S100's DC+: it needs at least 12 V.",
    why: "With too little voltage, RDK S100 may not start, or may reset at random.",
    fix: "Use a supply of 12–20 V instead.",
    parts: ["lipo", "s100"],
    wires: ["w1"],
    estimate: false,
  },
  {
    id: "short-runtime:lipo",
    rule: "short-runtime",
    severity: "todo",
    what: "LiPo lasts about 25 minutes at typical draw.",
    why: "Its 1,000 mAh (80% usable) is spread across about 2,115 mA of typical draw. This assumes everything draws its typical current all the time, so the real runtime is often longer.",
    fix: "Use a pack with more capacity (more mAh) at the same voltage, or run fewer loads from this pack. If your pack is bigger, set its capacity in its settings.",
    parts: ["lipo", "s100", "sonar"],
    wires: ["w3", "w1"],
    estimate: true,
  },
];

// prettier-ignore
const WANT_S100_PINS: Pin[] = [
  ["dc-in", "top", 10, 0], ["dc-gnd", "top", 30, 0], ["pin1", "left", 0, 78], ["pin9", "left", 0, 98],
  ["pin17", "left", 0, 118], ["pin25", "left", 0, 138], ["pin39", "left", 0, 158], ["pin3", "left", 0, 178],
  ["pin5", "left", 0, 198], ["pin7", "left", 0, 218], ["pin11", "left", 0, 238], ["pin13", "left", 0, 258],
  ["pin15", "left", 0, 278], ["pin19", "left", 0, 298], ["pin21", "left", 0, 318], ["pin23", "left", 0, 338],
  ["pin27", "left", 0, 358], ["pin29", "left", 0, 378], ["pin31", "left", 0, 398], ["pin33", "left", 0, 418],
  ["pin35", "left", 0, 438], ["pin37", "left", 0, 458], ["mcu1", "left", 0, 478], ["mcu3", "left", 0, 498],
  ["mcu5", "left", 0, 518], ["mcu7", "left", 0, 538], ["mcu9", "left", 0, 558], ["mcu11", "left", 0, 578],
  ["mcu13", "left", 0, 598], ["mcu15", "left", 0, 618], ["pin2", "right", 298, 78], ["pin4", "right", 298, 98],
  ["pin6", "right", 298, 118], ["pin14", "right", 298, 138], ["pin20", "right", 298, 158], ["pin30", "right", 298, 178],
  ["pin34", "right", 298, 198], ["pin8", "right", 298, 218], ["pin10", "right", 298, 238], ["pin12", "right", 298, 258],
  ["pin16", "right", 298, 278], ["pin18", "right", 298, 298], ["pin22", "right", 298, 318], ["pin24", "right", 298, 338],
  ["pin26", "right", 298, 358], ["pin28", "right", 298, 378], ["pin32", "right", 298, 398], ["pin36", "right", 298, 418],
  ["pin38", "right", 298, 438], ["pin40", "right", 298, 458], ["mcu2", "right", 298, 478], ["mcu4", "right", 298, 498],
  ["mcu6", "right", 298, 518], ["mcu8", "right", 298, 538], ["mcu10", "right", 298, 558], ["mcu12", "right", 298, 578],
  ["mcu14", "right", 298, 598], ["mcu16", "right", 298, 618],
];

// prettier-ignore
const WANT_X5_PINS: Pin[] = [
  ["pin1", "left", 0, 58], ["pin9", "left", 0, 78], ["pin17", "left", 0, 98], ["pin25", "left", 0, 118],
  ["pin39", "left", 0, 138], ["pin3", "left", 0, 158], ["pin5", "left", 0, 178], ["pin7", "left", 0, 198],
  ["pin11", "left", 0, 218], ["pin13", "left", 0, 238], ["pin15", "left", 0, 258], ["pin19", "left", 0, 278],
  ["pin21", "left", 0, 298], ["pin23", "left", 0, 318], ["pin27", "left", 0, 338], ["pin29", "left", 0, 358],
  ["pin31", "left", 0, 378], ["pin33", "left", 0, 398], ["pin35", "left", 0, 418], ["pin37", "left", 0, 438],
  ["pin2", "right", 250, 58], ["pin4", "right", 250, 78], ["pin6", "right", 250, 98], ["pin14", "right", 250, 118],
  ["pin20", "right", 250, 138], ["pin30", "right", 250, 158], ["pin34", "right", 250, 178], ["pin8", "right", 250, 198],
  ["pin10", "right", 250, 218], ["pin12", "right", 250, 238], ["pin16", "right", 250, 258], ["pin18", "right", 250, 278],
  ["pin22", "right", 250, 298], ["pin24", "right", 250, 318], ["pin26", "right", 250, 338], ["pin28", "right", 250, 358],
  ["pin32", "right", 250, 378], ["pin36", "right", 250, 398], ["pin38", "right", 250, 418], ["pin40", "right", 250, 438],
];

// What the design gave before boards had ports.
const WANT_WARNINGS = [
  {
    id: "voltage-mismatch:pi:pin18,sonar:echo",
    rule: "voltage-mismatch",
    severity: "problem",
    what: "HC-SR04's Echo sends 5 V into Raspberry Pi 5's GPIO24 (pin 18), which can't take 5 V.",
    why: "Too much voltage can permanently damage GPIO24 (pin 18), or the whole Raspberry Pi 5.",
    fix: "Put the Logic level shifter (4-channel) between them: Echo → HV1 and LV1 → GPIO24 (pin 18), with HV on 5 V and LV on 3.3 V.",
    parts: ["sonar", "pi"],
    wires: ["w7"],
    estimate: false,
  },
  {
    id: "power-wrong-place:pack:plus,pi2:pin2,pi2:pin4",
    rule: "power-wrong-place",
    severity: "problem",
    what: "Pack's + (6 V) is wired to Second Pi's 5V (pin 2) and Second Pi's 5V (pin 4), which can't take that much.",
    why: "Too much voltage may permanently damage Second Pi.",
    fix: "Power 5V (pin 2) from a supply of about 4.8–5.3 V instead.",
    parts: ["pack", "pi2"],
    wires: ["w11", "w13"],
    estimate: true,
  },
  {
    id: "power-wrong-place:pi:pin1,sonar2:vcc",
    rule: "power-wrong-place",
    severity: "problem",
    what: "Raspberry Pi 5's 3V3 (pin 1) gives 3.3 V, which may be too low for Rear sonar's VCC: it needs at least about 4.5 V.",
    why: "With too little voltage, Rear sonar may not start, or may reset at random.",
    fix: "Move this wire to Raspberry Pi 5's 5V (pin 2), which gives 5 V.",
    parts: ["pi", "sonar2"],
    wires: ["w8", "w16"],
    estimate: true,
  },
  {
    id: "too-much-current:big:vplus,pi:pin2,sonar:vcc",
    rule: "too-much-current",
    severity: "problem",
    what: "Arm servo's V+ and HC-SR04's VCC can draw up to 2,515 mA together, more than Raspberry Pi 5's 5V (pin 2) can supply.",
    why: "Raspberry Pi 5's 5V (pin 2) can supply about 1,000 mA, and drawing more may make parts reset or damage Raspberry Pi 5.",
    fix: "Power Arm servo from its own supply that can give at least 2,500 mA, and join its ground to Raspberry Pi 5's GND (pin 6).",
    parts: ["pi", "big", "sonar"],
    wires: ["w1", "w4"],
    estimate: true,
  },
  {
    id: "too-much-current:pack:plus,pi2:pin2,small:vplus",
    rule: "too-much-current",
    severity: "problem",
    what: "Second Pi's 5V (pin 2) and Pan servo's V+ can draw up to about 1,625 mA together, more than Pack's + can supply.",
    why: "Pack's + can supply about 1,000 mA, and drawing more may make parts reset or damage Pack.",
    fix: "Power Pan servo from a second 4×AA battery pack, and wire the new pack's − to Pack's −.",
    parts: ["pack", "pi2", "small"],
    wires: ["w11", "w13"],
    estimate: true,
  },
  {
    id: "pin-capability:pi2:pin11,small:signal",
    rule: "pin-capability",
    severity: "problem",
    what: "Pan servo's Signal is on Second Pi's GPIO17 (pin 11), which isn't a PWM pin.",
    why: "Pan servo needs a pulse signal (PWM) on Signal, and GPIO17 (pin 11) can't make one.",
    fix: "Move the wire to a PWM pin: GPIO12 (pin 32), GPIO13 (pin 33), GPIO18 (pin 12) or GPIO19 (pin 35).",
    parts: ["small", "pi2"],
    wires: ["w15"],
    estimate: false,
  },
  {
    id: "unfinished:imu",
    rule: "unfinished",
    severity: "todo",
    what: "IMU still needs: GND.",
    why: "IMU won't work until this pin is connected.",
    fix: "Wire GND to a GND pin.",
    parts: ["imu"],
    wires: ["w8", "w9", "w10"],
    estimate: false,
  },
  {
    id: "unfinished:sonar2",
    rule: "unfinished",
    severity: "todo",
    what: "Rear sonar still needs: Trig, Echo.",
    why: "Rear sonar won't work until these pins are connected.",
    fix: "Wire Trig and Echo to board pins.",
    parts: ["sonar2"],
    wires: ["w16", "w17"],
    estimate: false,
  },
];

type Pin = [string, string, number, number]; // id, side, x, y

const WANT_BOXES: Record<string, { width: number; pins: Pin[] }> = {
  pi: {
    width: 200,
    // prettier-ignore
    pins: [
      ["pin1", "left", 0, 58], ["pin9", "left", 0, 78], ["pin17", "left", 0, 98], ["pin25", "left", 0, 118],
      ["pin39", "left", 0, 138], ["pin3", "left", 0, 158], ["pin5", "left", 0, 178], ["pin7", "left", 0, 198],
      ["pin11", "left", 0, 218], ["pin13", "left", 0, 238], ["pin15", "left", 0, 258], ["pin19", "left", 0, 278],
      ["pin21", "left", 0, 298], ["pin23", "left", 0, 318], ["pin27", "left", 0, 338], ["pin29", "left", 0, 358],
      ["pin31", "left", 0, 378], ["pin33", "left", 0, 398], ["pin35", "left", 0, 418], ["pin37", "left", 0, 438],
      ["pin2", "right", 200, 58], ["pin4", "right", 200, 78], ["pin6", "right", 200, 98], ["pin14", "right", 200, 118],
      ["pin20", "right", 200, 138], ["pin30", "right", 200, 158], ["pin34", "right", 200, 178], ["pin8", "right", 200, 198],
      ["pin10", "right", 200, 218], ["pin12", "right", 200, 238], ["pin16", "right", 200, 258], ["pin18", "right", 200, 278],
      ["pin22", "right", 200, 298], ["pin24", "right", 200, 318], ["pin26", "right", 200, 338], ["pin28", "right", 200, 358],
      ["pin32", "right", 200, 378], ["pin36", "right", 200, 398], ["pin38", "right", 200, 418], ["pin40", "right", 200, 438],
    ],
  },
  pi2: {
    width: 200,
    // prettier-ignore
    pins: [
      ["pin1", "left", 0, 58], ["pin9", "left", 0, 78], ["pin17", "left", 0, 98], ["pin25", "left", 0, 118],
      ["pin39", "left", 0, 138], ["pin3", "left", 0, 158], ["pin5", "left", 0, 178], ["pin7", "left", 0, 198],
      ["pin11", "left", 0, 218], ["pin13", "left", 0, 238], ["pin15", "left", 0, 258], ["pin19", "left", 0, 278],
      ["pin21", "left", 0, 298], ["pin23", "left", 0, 318], ["pin27", "left", 0, 338], ["pin29", "left", 0, 358],
      ["pin31", "left", 0, 378], ["pin33", "left", 0, 398], ["pin35", "left", 0, 418], ["pin37", "left", 0, 438],
      ["pin2", "right", 200, 58], ["pin4", "right", 200, 78], ["pin6", "right", 200, 98], ["pin14", "right", 200, 118],
      ["pin20", "right", 200, 138], ["pin30", "right", 200, 158], ["pin34", "right", 200, 178], ["pin8", "right", 200, 198],
      ["pin10", "right", 200, 218], ["pin12", "right", 200, 238], ["pin16", "right", 200, 258], ["pin18", "right", 200, 278],
      ["pin22", "right", 200, 298], ["pin24", "right", 200, 318], ["pin26", "right", 200, 338], ["pin28", "right", 200, 358],
      ["pin32", "right", 200, 378], ["pin36", "right", 200, 398], ["pin38", "right", 200, 418], ["pin40", "right", 200, 438],
    ],
  },
  big: {
    width: 168,
    // prettier-ignore
    pins: [
      ["gnd", "left", 0, 46], ["vplus", "left", 0, 66], ["signal", "left", 0, 86],
    ],
  },
  sonar: {
    width: 168,
    // prettier-ignore
    pins: [
      ["vcc", "bottom", 10, 56], ["trig", "bottom", 30, 56], ["echo", "bottom", 50, 56], ["gnd", "bottom", 70, 56],
    ],
  },
  imu: {
    width: 168,
    // prettier-ignore
    pins: [
      ["vcc", "bottom", 10, 56], ["gnd", "bottom", 30, 56], ["scl", "bottom", 50, 56], ["sda", "bottom", 70, 56],
      ["xda", "bottom", 90, 56], ["xcl", "bottom", 110, 56], ["ad0", "bottom", 130, 56], ["int", "bottom", 150, 56],
    ],
  },
  pack: {
    width: 168,
    // prettier-ignore
    pins: [
      ["plus", "right", 168, 46], ["minus", "right", 168, 66],
    ],
  },
  small: {
    width: 168,
    // prettier-ignore
    pins: [
      ["gnd", "left", 0, 46], ["vplus", "left", 0, 66], ["signal", "left", 0, 86],
    ],
  },
  sonar2: {
    width: 168,
    // prettier-ignore
    pins: [
      ["vcc", "bottom", 10, 56], ["trig", "bottom", 30, 56], ["echo", "bottom", 50, 56], ["gnd", "bottom", 70, 56],
    ],
  },
};
