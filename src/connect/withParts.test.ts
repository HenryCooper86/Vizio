// @vitest-environment node
// "Connect it for me" with the parts the wiring needs (R185): what it adds,
// and that nothing it calls complete has anything the checks would say.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { readyParts } from "../checks/ready";
import { addPart, setSetting } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { CATALOG, getPart } from "../parts/catalog";
import { serialPortOf, usbSerialPins } from "../parts/serialPorts";
import { resolvePins } from "../parts/types";
import { serialLine } from "../checks/rules/pinCapability";
import { SERIAL_SETTING } from "./channels";
import { planConnection, type ConnectPlan } from "./plan";
import { planWithParts } from "./withParts";

function pair(type: string, board: string) {
  const b = addPart(newDesign("t"), board, { x: 0, y: 0 });
  const p = addPart(b.design, type, { x: 600, y: 0 });
  // As the wiring guides do: a serial part needs the RDK S100's switch on its UART.
  const port = resolvePins(getPart(type)!, p.design.parts[1].settings).some(serialLine) ? SERIAL_SETTING[board] : undefined;
  return { design: port ? setSetting(p.design, b.partId!, port.id, port.value) : p.design, board: b.partId!, part: p.partId! };
}
function planned(type: string, board: string): ConnectPlan & { base: Design } {
  const { design, part } = pair(type, board);
  const r = planWithParts(design, part);
  if (!r.ok) throw new Error(`${type} on ${board}: ${r.reason}`);
  return { ...r, base: design };
}
const addedTypes = (p: ConnectPlan) => p.added.map((id) => p.design.parts.find((x) => x.id === id)!.type);
const wiresOf = (p: ConnectPlan) =>
  p.wires.map((w) => [w.from, w.to].map((r) => `${p.design.parts.find((x) => x.id === r.part)!.type}.${r.pin}`));
const far = (p: ConnectPlan, end: string) => wiresOf(p).flatMap(([a, b]) => (a === end ? [b] : b === end ? [a] : []));

const BOARDS = CATALOG.filter((p) => p.category === "Boards").map((p) => p.id);
const PARTS = CATALOG.filter((p) => p.category !== "Boards" && p.category !== "Power").map((p) => p.id);

describe("what it adds", () => {
  it("is nothing when the two parts are enough", () => {
    const p = planned("hc-sr04", "arduino-uno-r3");
    expect(p.complete).toBe(true);
    expect(p.added).toEqual([]);
  });

  it("is a level shifter for a 5 V Echo on a 3.3 V board, with each side on its own supply", () => {
    const p = planned("hc-sr04", "raspberry-pi-5");
    expect(p.complete).toBe(true);
    expect(addedTypes(p)).toEqual(["level-shifter-bss138"]);
    expect(far(p, "hc-sr04.echo")).toEqual(["level-shifter-bss138.hv1"]);
    expect(far(p, "hc-sr04.trig")[0]).toMatch(/^raspberry-pi-5\./);
    // Pins 2 and 4 of the header are 5 V, 1 and 17 are 3.3 V.
    expect(far(p, "level-shifter-bss138.hv")[0]).toMatch(/^raspberry-pi-5\.pin[24]$/);
    expect(far(p, "level-shifter-bss138.lv")[0]).toMatch(/^raspberry-pi-5\.pin(1|17)$/);
  });

  it("is a battery for a servo, its ground joined to the board's", () => {
    const p = planned("sg90", "arduino-uno-r3");
    expect(p.complete).toBe(true);
    expect(addedTypes(p)).toEqual(["aa-pack-4"]);
    expect(p.wires.filter((w) => w.bridge)).toHaveLength(1);
  });

  it("is a 1S LiPo for a fuel gauge's Bat, never a board's rail (R205)", () => {
    for (const board of ["arduino-uno-r3", "raspberry-pi-5", "esp32-devkitc"]) {
      const p = planned("max17048-fuel-gauge", board);
      expect(p.complete, board).toBe(true);
      expect(addedTypes(p), board).toEqual(["lipo-1s"]);
      expect(far(p, "max17048-fuel-gauge.bat"), board).toEqual(["lipo-1s.plus"]);
    }
  });

  it("is a driver and a supply for a bare motor", () => {
    const dc = planned("tt-gear-motor", "arduino-uno-r3");
    expect(addedTypes(dc)).toEqual(["tb6612fng", "aa-pack-4"]);
    const stepper = planned("nema17-stepper", "pi-pico-2");
    expect(addedTypes(stepper)).toEqual(["a4988", "power-supply-12v-5a"]);
  });

  it("is nothing when nothing on its list would finish the part: the plain plan stands", () => {
    const { design, part } = pair("potentiometer-10k", "raspberry-pi-5");
    const plain = planConnection(design, part) as ConnectPlan;
    const p = planWithParts(design, part) as ConnectPlan;
    expect(p.added).toEqual([]);
    expect(p.complete).toBe(false);
    expect(p.left).toEqual(plain.left);
    expect(wiresOf(p)).toEqual(wiresOf(plain));
  });

  it("leaves the maker's own design as it was", () => {
    const { design, part } = pair("sg90", "arduino-uno-r3");
    const before = JSON.stringify(design);
    planWithParts(design, part);
    expect(JSON.stringify(design)).toBe(before);
  });
});

describe("every part on every board", () => {
  const all = PARTS.flatMap((type) =>
    BOARDS.flatMap((board) => {
      const { design, part } = pair(type, board);
      const plan = planWithParts(design, part);
      return plan.ok ? [{ name: `${type} on ${board}`, type, board, plan }] : [];
    }),
  );

  it("is complete only when the checks have nothing to say and every part is in use", () => {
    for (const { name, plan } of all) {
      if (!plan.complete) continue;
      expect(runChecks(plan.design).map((w) => w.what), name).toEqual([]);
      const ready = readyParts(plan.design, []);
      for (const id of plan.added) expect(ready.has(id), name).toBe(true);
    }
  });

  it("leaves only the parts that truly can't be finished", () => {
    const left: Record<string, number> = {};
    for (const { type, plan } of all) if (!plan.complete) left[type] = (left[type] ?? 0) + 1;
    // No supply in the catalog fits an MG996R's stall, six boards have no analog input, and the HDMI
    // kit's picture needs a cable, which no plan of wires gives.
    expect(left).toEqual({ mg996r: 14, "micro-oled-hdmi-kit": 14, "photoresistor-ky018": 6, "joystick-ky023": 6, "potentiometer-10k": 6, "soil-moisture-capacitive": 6 });
  });

  it("never puts a serial part on a pin the board's USB chip holds", () => {
    for (const { name, board, plan } of all) {
      const held = usbSerialPins(board);
      for (const [a, b] of wiresOf(plan))
        for (const end of [a, b]) if (end.startsWith(`${board}.`) && /ld19|hc-05|bus-servo/.test(name)) expect(held, `${name}: ${end}`).not.toContain(end.slice(board.length + 1));
    }
  });

  /** Each board signal pin in use, with what is on it. */
  const inUse = (plan: ConnectPlan, board: string) => {
    const pins = resolvePins(getPart(board)!, plan.design.parts.find((p) => p.type === board)!.settings).filter((p) => p.kind === "io");
    const ends = wiresOf(plan).flatMap(([a, b]) => [[a, b], [b, a]]);
    return pins.map((p) => ({ pin: p, on: ends.filter(([at]) => at === `${board}.${p.id}`).map(([, to]) => to) })).filter((x) => x.on.length);
  };

  it("never puts two signals on one board pin", () => {
    for (const { name, board, plan } of all) for (const { pin, on } of inUse(plan, board)) expect(on, `${name}: ${pin.id}`).toHaveLength(1);
  });

  it("puts a serial part on a port's own pins, both lines on one port, but for SoftwareSerial on the Uno and Nano", () => {
    for (const { name, type, board, plan } of all) {
      if (!/gps|hc05|ld19|bus-servo/.test(type) || /uno|nano/.test(board)) continue;
      const serial = inUse(plan, board).filter(({ on }) => on.some((x) => /\.(rxd?|txd?|[lh]v1)$/.test(x)));
      expect(serial.length, name).toBeGreaterThan(0);
      for (const { pin } of serial) expect([...(pin.caps ?? []), ...(pin.routable ?? [])].some((c) => c.startsWith("uart")), `${name}: ${pin.id}`).toBe(true);
      const ports = new Set(serial.map(({ pin }) => serialPortOf(board, pin.id)?.port));
      expect(ports.size, name).toBe(1);
    }
  });

  it("never uses the RDK S100's MCU header, which Linux can't reach", () => {
    for (const { name, board, plan } of all) for (const { pin } of inUse(plan, board)) expect(pin.group, `${name}: ${pin.id}`).not.toBe("mcu");
    // With the switch as shipped there is no serial port on the main header, and the pin is left.
    const b = addPart(newDesign("t"), "rdk-s100", { x: 0, y: 0 });
    const p = addPart(b.design, "gps-neo6m", { x: 600, y: 0 });
    const plan = planWithParts(p.design, p.partId!) as ConnectPlan;
    expect(plan.left.map((l) => [l.pin, l.why])).toEqual([["txd", "no-pin"]]);
  });

  it("puts a strip and a servo where the board's code can drive them", () => {
    for (const board of ["raspberry-pi-5", "raspberry-pi-4", "rdk-x5", "rdk-x3", "rdk-x3-module", "rdk-s100"]) {
      const plan = all.find((x) => x.type === "ws2812b-strip" && x.board === board)!.plan;
      expect(wiresOf(plan).flat(), board).toContain(`${board}.pin19`);
    }
    expect(far(all.find((x) => x.type === "sg90" && x.board === "rdk-x5")!.plan, "sg90.signal")).toEqual(["rdk-x5.pin32"]);
  });

  it("gives a switch that only pulls low a pin with a pull-up", () => {
    for (const { name, board, plan } of all)
      for (const { pin, on } of inUse(plan, board)) if (on.some((x) => /\.(sw|enc_[ab])$/.test(x))) expect(pin.noInternalPull ?? false, `${name}: ${pin.id}`).toBe(false);
  });

  it("grounds the LD19's PWM pin, which its maker says to do when it isn't used", () => {
    for (const { name, type, board, plan } of all)
      if (type === "ld19-lidar") {
        const to = far(plan, "ld19-lidar.pwm").map((end) => resolvePins(getPart(board)!, {}).find((p) => p.id === end.slice(board.length + 1))?.kind);
        expect(to, name).toEqual(["ground"]);
      }
  });
});
