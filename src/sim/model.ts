// The simulated board: for one board in a design, the parts wired to its io
// pins (and the motors on their drivers' outputs), which of them are
// simulated, and the pin-level surface the shells drive. Pure: built from the
// design, its warnings and the catalog; it never edits the design.

import { analyzePower, buildNets, pinKey, type Net } from "../checks/nets";
import { readyParts } from "../checks/ready";
import type { Warning } from "../checks/types";
import type { Design, PlacedPart } from "../design/types";
import { boardLanguage, pinSetupModel, type SetupPin } from "../export/pinSetupModel";
import { getPart } from "../parts/catalog";
import { defaultSettings, resolvePins } from "../parts/types";
import { deviceFactory } from "./devices";
import { noiseFor } from "./noise";
import type { Device, DeviceContext, Drive, Level, NotSimulated, SimBoard, SimDevice, SimVisual } from "./types";

/** The design's boards: parts whose type has a code language, in design order. */
export function boardsIn(design: Design): PlacedPart[] {
  return design.parts.filter((p) => boardLanguage(p.type) !== null);
}

/** A warning that keeps a part from being ready, as `readyParts` counts it. */
const blocks = (w: Warning) => w.severity === "problem" || w.rule === "unfinished";

export function simModel(design: Design, warnings: Warning[], boardId: string): SimBoard {
  const board = design.parts.find((p) => p.id === boardId);
  const setup = board ? pinSetupModel(design, boardId) : null;
  if (!board || !setup) throw new Error(`simModel: ${boardId} is not a board in this design`);

  const nets = buildNets(design);
  const power = analyzePower(design, nets);
  const netOf = new Map<string, Net>();
  for (const n of nets) for (const p of n.pins) netOf.set(pinKey(p.ref), n);
  // The same nets with the cables left out: what pin-level wires alone join.
  const wireNetOf = new Map<string, Net>();
  for (const n of buildNets({ ...design, cables: [] })) for (const p of n.pins) wireNetOf.set(pinKey(p.ref), n);
  const ready = readyParts(design, warnings);

  // Which parts are listed, and the board pins each reaches.
  const pinsOf = new Map<string, SimDevice["pins"]>();
  const byWire = new Set<string>();
  for (const sp of setup.pins)
    for (const partner of sp.partners) {
      if (partner.part === boardId) continue;
      const list = pinsOf.get(partner.part) ?? [];
      list.push({ boardPin: sp, devicePin: partner.pin });
      pinsOf.set(partner.part, list);
      const here = wireNetOf.get(pinKey({ part: boardId, pin: sp.boardPin }));
      if (here && here === wireNetOf.get(pinKey(partner))) byWire.add(partner.part);
    }
  // Parts plugged into the board by a cable and wired to none of its io pins.
  for (const c of design.cables)
    for (const [mine, other] of [
      [c.a, c.b],
      [c.b, c.a],
    ])
      if (mine.part === boardId && other.part !== boardId && !pinsOf.has(other.part)) pinsOf.set(other.part, []);
  // Motors on the outputs of a part wired to the board.
  for (const partId of [...byWire]) {
    const placed = design.parts.find((p) => p.id === partId);
    const def = placed && getPart(placed.type);
    if (!placed || !def) continue;
    for (const pin of resolvePins(def, { ...defaultSettings(def), ...placed.settings })) {
      if (pin.kind !== "motor-out") continue;
      for (const np of netOf.get(pinKey({ part: partId, pin: pin.id }))?.pins ?? []) {
        if (np.def.kind !== "motor-in" || np.ref.part === boardId || pinsOf.has(np.ref.part)) continue;
        pinsOf.set(np.ref.part, []);
        byWire.add(np.ref.part);
      }
    }
  }

  // Build every device first; neighbours are looked up lazily, so build
  // order doesn't matter.
  const devices = new Map<string, Device>();
  const listed: SimDevice[] = [];
  for (const part of design.parts) {
    const pins = pinsOf.get(part.id);
    const def = getPart(part.type);
    if (!pins || !def) continue;
    const factory = deviceFactory(part.type);
    let why: NotSimulated | null = null;
    if (!byWire.has(part.id)) why = { status: "via-cable" };
    else if (!ready.has(part.id)) {
      const w = warnings.find((x) => blocks(x) && x.parts.includes(part.id));
      why = w ? { status: "not-ready", what: w.what } : { status: "unpowered" };
    } else if (!factory) why = { status: "no-model" };

    let device: Device | null = null;
    if (!why && factory) {
      const net = (pin: string) => netOf.get(pinKey({ part: part.id, pin }));
      const ctx: DeviceContext = {
        partId: part.id,
        part,
        def,
        random: noiseFor(design.id, part.id),
        fixedLevel(pin): Level | null {
          const n = net(pin);
          if (!n) return null;
          if (n.pins.some((p) => p.def.kind === "ground")) return 0;
          return power.netVolts.has(n.id) ? 1 : null;
        },
        netVolts: (pin) => {
          const n = net(pin);
          return (n && power.netVolts.get(n.id)?.volts) ?? null;
        },
        neighbour(pin) {
          for (const np of net(pin)?.pins ?? []) {
            if (np.ref.part === part.id) continue;
            const d = devices.get(np.ref.part);
            if (d) return { device: d, pin: np.ref.pin };
          }
          return null;
        },
      };
      device = factory(ctx);
      devices.set(part.id, device);
    }
    listed.push({ part, def, pins, device, why });
  }

  // Board pin → the simulated device pins on its net.
  const onPin = new Map<string, { device: Device; pin: string; boardPin: SetupPin }[]>();
  for (const sd of listed) {
    if (!sd.device) continue;
    for (const { boardPin, devicePin } of sd.pins) {
      const list = onPin.get(boardPin.boardPin) ?? [];
      list.push({ device: sd.device, pin: devicePin, boardPin });
      onPin.set(boardPin.boardPin, list);
    }
  }
  const at = (boardPin: string) => onPin.get(boardPin) ?? [];
  const simulated = listed.filter((sd) => sd.device).map((sd) => sd.device!);
  const busDevices = () => {
    const out: Device[] = [];
    for (const list of onPin.values())
      for (const { device } of list) if (device.i2c && !out.includes(device)) out.push(device);
    return out;
  };

  let t = 0;
  return {
    board,
    language: boardLanguage(board.type),
    setup,
    devices: listed,
    now: () => t,
    tick(dtMs) {
      t += dtMs;
      for (const d of simulated) d.tick(dtMs, t);
    },
    write(boardPin: string, drive: Drive) {
      for (const { device, pin } of at(boardPin)) device.write(pin, drive, t);
    },
    read(boardPin, pull) {
      for (const { device, pin } of at(boardPin)) {
        const v = device.read(pin, t);
        if (v !== null) return v;
      }
      return pull === "up" ? 1 : 0;
    },
    readAnalog(boardPin) {
      for (const { device, pin } of at(boardPin)) {
        const v = device.readAnalog?.(pin, t) ?? null;
        if (v !== null) return v;
      }
      return 0;
    },
    pulseIn(boardPin, timeoutUs) {
      for (const { device, pin } of at(boardPin)) {
        if (!device.pulse) continue;
        const us = device.pulse(pin, t);
        return timeoutUs !== undefined && us > timeoutUs ? 0 : us;
      }
      return 0;
    },
    i2cScan: () => [...new Set(busDevices().map((d) => d.i2c!.address))].sort((a, b) => a - b),
    i2cDevice: (address) => busDevices().find((d) => d.i2c!.address === address) ?? null,
    uartInto: (boardPin) => at(boardPin).find(({ device, pin }) => device.uart?.txPin === pin)?.device ?? null,
    deviceOn(boardPin) {
      const first = at(boardPin)[0];
      return first ? { device: first.device, pin: first.pin } : null;
    },
    visuals() {
      const out = new Map<string, SimVisual>();
      for (const sd of listed) if (sd.device) out.set(sd.part.id, sd.device.visual(t));
      return out;
    },
  };
}
