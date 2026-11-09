// The simulated board: for one board in a design, the parts wired to its io
// pins (and the motors on their drivers' outputs), which of them are
// simulated, and the pin-level surface the shells drive. Pure: built from the
// design, its warnings and the catalog; it never edits the design.

import { analyzePower, buildNets, pinKey, type Net } from "../checks/nets";
import { blocks, readyParts } from "../checks/ready";
import { throughShifters } from "./shifters";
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

// `blocks` (from ../checks/ready): the warnings that keep a part from being ready.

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
  // Parts reached through a level shifter's channel (R117): a ready shifter
  // conducts, so its far side's pins count as the board pin's partners; a
  // shifter that isn't ready blocks them, and the far part says so.
  const through = throughShifters(design, setup, boardId, ready);
  const viaShifter = new Map<string, string>();
  for (const sp of setup.pins) {
    for (const r of through.partners.get(sp.boardPin) ?? []) {
      const list = pinsOf.get(r.part) ?? [];
      if (!list.some((x) => x.boardPin === sp && x.devicePin === r.pin)) list.push({ boardPin: sp, devicePin: r.pin, through: r.through });
      pinsOf.set(r.part, list);
      byWire.add(r.part);
    }
    // A pin blocked by a shifter that isn't ready keeps the whole part out:
    // a sonar whose Trig reaches the board but whose Echo doesn't would
    // otherwise show as simulated and never answer.
    for (const r of through.blocked.get(sp.boardPin) ?? []) viaShifter.set(r.part, r.through);
  }
  for (const [partId] of viaShifter) if (!pinsOf.has(partId)) pinsOf.set(partId, []);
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
    const shifter = viaShifter.get(part.id);
    if (shifter) {
      const w = warnings.find((x) => blocks(x) && x.parts.includes(shifter));
      why = { status: "via-shifter", shifter, what: w?.what ?? null };
    } else if (!byWire.has(part.id)) why = { status: "via-cable" };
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
        neighbour(pin, want) {
          for (const np of net(pin)?.pins ?? []) {
            if (np.ref.part === part.id) continue;
            const d = devices.get(np.ref.part);
            if (d && (!want || want(d))) return { device: d, pin: np.ref.pin };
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
