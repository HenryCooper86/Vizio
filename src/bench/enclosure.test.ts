import { describe, expect, it } from "vitest";
import { BODIES } from "../parts/bodies";
import { DEFAULT_CASE, PRINT, planCase } from "./enclosure";

const uno = BODIES["arduino-uno-r3"];

describe("planCase (R165)", () => {
  it("brings the Uno's USB-B to the outer face of the left wall and leaves the gap on the other sides", () => {
    const p = planCase(uno);
    // 6.34 mm overhang through a 2 mm wall.
    expect(p.board.x).toBeCloseTo(6.34 - PRINT.wall);
    expect(p.board.y).toBe(PRINT.gap);
    expect(p.inner.length).toBeCloseTo(6.34 - PRINT.wall + 68.58 + PRINT.gap, 1);
    expect(p.inner.width).toBeCloseTo(53.34 + 2 * PRINT.gap, 1);
    expect(p.outer.length).toBeCloseTo(p.inner.length + 2 * PRINT.wall, 1);
  });

  it("stands the Uno on its four holes, above its leads, and is as tall as its parts plus the wire room", () => {
    const p = planCase(uno, { ...DEFAULT_CASE, wireRoom: 15 });
    expect(p.supports.map((s) => s.kind)).toEqual(["standoff", "standoff", "standoff", "standoff"]);
    const s = p.supports[0];
    expect(s.kind === "standoff" && [s.x, s.y, s.pilot]).toEqual([p.board.x + 13.97, p.board.y + 2.54, 2.6]);
    expect(p.board.z).toBe(Math.max(PRINT.minStandoff, 2.5 + PRINT.underRoom));
    expect(p.inner.height).toBeCloseTo(p.board.z + 1.6 + 11 + 15, 1);
  });

  it("cuts each connector's opening through its wall, around the connector", () => {
    const p = planCase(uno);
    const usb = p.cuts.find((c) => c.id === "usb")!;
    expect(usb.min[0]).toBeLessThan(-PRINT.wall);
    expect(usb.max[0]).toBeGreaterThan(0);
    expect(usb.min[1]).toBeCloseTo(p.board.y + 38.1 - 11.8 / 2 - PRINT.connectorMargin);
    expect(usb.max[1]).toBeCloseTo(p.board.y + 38.1 + 11.8 / 2 + PRINT.connectorMargin);
    // The cable slot goes on the right, opposite the connectors, under the lid's lip.
    const slot = p.cuts.find((c) => c.why === "slot")!;
    expect(slot.max[0]).toBeGreaterThan(p.inner.length + PRINT.wall);
    expect(slot.max[2]).toBeLessThanOrEqual(p.inner.height - PRINT.lip.depth);
  });

  it("puts a light pipe over L and ON, and leaves out RX, which would crowd TX", () => {
    const p = planCase(uno);
    expect(p.pipes.map((x) => x.led)).toEqual(["l", "on", "tx"]);
    expect(p.leftOut).toEqual([{ kind: "led", id: "rx", why: "crowded" }]);
    const l = p.pipes[0];
    expect([l.x, l.y]).toEqual([p.board.x + 27.94, p.board.y + 42.164]);
    expect(l.z1).toBeCloseTo(p.inner.height + PRINT.lid);
    expect(l.z0).toBeCloseTo(p.board.z + 1.6 + PRINT.pipe.aboveLed);
    expect(p.lidHoles.filter((h) => h.why === "button")).toHaveLength(1);
  });

  it("cuts the lid over the Pico 2's LED and BOOTSEL, which Raspberry Pi's 3D model places (R169)", () => {
    const p = planCase(BODIES["pi-pico-2"]);
    expect(p.pipes.map((x) => x.led)).toEqual(["led"]);
    expect(p.lidHoles.filter((h) => h.why === "button")).toHaveLength(1);
    // Standoffs on the two placed holes at the USB end; a post under the far end (that pair is scaled off a drawing).
    expect(p.supports.map((s) => s.kind)).toEqual(["standoff", "standoff", "post"]);
  });

  it("cuts the lid only where the documents place a thing: an LED or button read off a drawing's scale gets nothing", () => {
    const pico = BODIES["pi-pico-2"];
    const guessed = { ...pico, leds: pico.leds.map((l) => ({ ...l, estimate: true })), buttons: pico.buttons.map((b) => ({ ...b, estimate: true })) };
    const p = planCase(guessed);
    expect(p.pipes).toEqual([]);
    expect(p.lidHoles).toEqual([]);
    expect(p.leftOut).toEqual(
      expect.arrayContaining([
        { kind: "led", id: "led", why: "place" },
        { kind: "button", id: "bootsel", why: "place" },
      ]),
    );
  });

  it("gives a board with no holes a post under each end, and makes room for the DevKitC's antenna", () => {
    const p = planCase(BODIES["esp32-devkitc"]);
    expect(p.supports.map((s) => s.kind)).toEqual(["post", "post"]);
    expect(p.inner.length - p.board.x - 48.26).toBeCloseTo(6.04 + PRINT.gap);
    expect(p.lidHoles.filter((h) => h.why === "button")).toHaveLength(2);
  });

  it("finds room on the lid for 5 mm LEDs, clear of each other and every other hole, and says how many didn't fit", () => {
    const p = planCase(uno, { ...DEFAULT_CASE, ledHoles: 3 });
    const leds = p.lidHoles.filter((h) => h.why === "led");
    expect(leds).toHaveLength(3);
    for (const a of leds)
      for (const b of p.lidHoles) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual((a.d + b.d) / 2);
    expect(planCase(BODIES["pi-pico-2"], { ...DEFAULT_CASE, ledHoles: 40 }).ledsLeftOut).toBeGreaterThan(0);
  });

  it("leaves the pipes, button holes and slot out when asked", () => {
    const p = planCase(uno, { ...DEFAULT_CASE, lightPipes: false, buttonHoles: false, cableSlot: false });
    expect(p.pipes).toEqual([]);
    expect(p.lidHoles).toEqual([]);
    expect(p.cuts.every((c) => c.why === "connector")).toBe(true);
  });
});
