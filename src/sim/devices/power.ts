// The power parts as rails: supplies, batteries, regulators and the adapters
// that pass a rail on. One factory serves them all. A rail's volts come from
// the part's own catalog figure for its output (the LM2596's from its
// `outVolts` setting, which `resolvePins` has already put in the pin); a
// battery's follow a discharge curve against the `charge` knob; a part that
// only passes power on (the RDK X3 camera adapter) reports the supply on its
// own power-in net. The load is the power budget's typical current on the part
// (`ctx.loadMa`), shown in amps.
//
// Battery curves, piecewise linear in charge: empty, nominal at 50 %, full.
//   1S LiPo      3.0 V (the 1200 mAh cell's page: the protection "cuts out at 3.0V"),
//                the pin's volts (3.7 V), the pin's maxVolts (4.2 V)
//   2S LiPo      6.6 V,        the pin's volts (7.4 V),  the pin's maxVolts (8.4 V)
//   3S LiPo      9.9 V (the 2S pack's 3.3 V a cell), 11.1 V, 12.6 V
//   9 V battery  4.8 V (the Energizer 522 sheet's capacities are a "Continuous
//                discharge to 4.8 volts"), the pin's volts, the pin's volts
//   AA pack      1.0 V / cell, the pin's volts,          the pin's volts (the catalog figure
//                is the top of the curve, so a full pack reads exactly that)
// The TP4056 module's OUT+ follows the cell wired to its B+ (the pads are "the
// protected load output"), else its catalog figure; the MT3608's follows its
// `outVolts` setting like the LM2596's.
// A board reading the rail with analogRead gets these volts on the part's
// output pin (`readAnalog`). Made up to show what code does; the checks keep
// using the catalog figures.

import { defaultSettings, resolvePins, type PinDef } from "../../parts/types";
import type { DeviceFactory, SceneKnob } from "../types";

/** The part types this factory serves, for `simModel` to list them without a signal pin. */
export const POWER_TYPES: readonly string[] = [
  "lipo-1s",
  "lipo-2s",
  "lipo-3s",
  "battery-9v",
  "aa-pack-4",
  "aa-pack-6",
  "lm2596",
  "tp4056-module",
  "mt3608",
  "pololu-s9v11f5",
  "pololu-s9v11f3s5",
  "husb238-pd",
  "dc-power-supply-12v",
  "rdk-x5-poe-module",
  "rdk-x5-power-adapter",
  "rdk-x3-camera-adapter",
];

const CELLS: Readonly<Record<string, number>> = { "aa-pack-4": 4, "aa-pack-6": 6 };
const EMPTY_AA_CELL = 1.0;
/** A battery that isn't an AA pack: its volts when empty, and whether a full one reads above its nominal figure (the pin's maxVolts). */
const EMPTY_VOLTS: Readonly<Record<string, number>> = { "lipo-1s": 3.0, "lipo-2s": 6.6, "lipo-3s": 9.9, "battery-9v": 4.8 };

/** Volts at `charge` (0-100 %) on the curve through (0, empty), (50, nominal), (100, full). */
export function curve(charge: number, empty: number, nominal: number, full: number): number {
  const c = Math.min(100, Math.max(0, charge));
  return c <= 50 ? empty + ((nominal - empty) * c) / 50 : nominal + ((full - nominal) * (c - 50)) / 50;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export const power: DeviceFactory = (ctx) => {
  const pins: PinDef[] = resolvePins(ctx.def, { ...defaultSettings(ctx.def), ...ctx.part.settings });
  const outs = pins.filter((p) => (p.kind === "power-out" || p.kind === "power-rail") && p.volts);
  const out = outs[0];
  const cells = CELLS[ctx.def.id];
  const empty: number | undefined = Object.hasOwn(EMPTY_VOLTS, ctx.def.id) ? EMPTY_VOLTS[ctx.def.id] : undefined;
  const battery = (empty !== undefined || cells !== undefined) && Boolean(out);
  let charge = 100;

  const volts = (): number => {
    if (battery && out) {
      const nominal = out.volts!.value;
      if (cells) return round2(curve(charge, cells * EMPTY_AA_CELL, nominal, nominal));
      return round2(curve(charge, empty ?? nominal, nominal, out.maxVolts?.value ?? nominal));
    }
    if (ctx.def.id === "tp4056-module") {
      const cell = ctx.netVolts?.("b_plus");
      if (cell !== null && cell !== undefined) return cell;
    }
    if (out) return out.volts!.value;
    // A part that passes power on: whatever supply reaches its power-in line.
    for (const p of pins) {
      if (p.kind !== "power-in") continue;
      const v = ctx.netVolts?.(p.id);
      if (v !== null && v !== undefined) return v;
    }
    return 0;
  };

  return {
    type: ctx.def.id,
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return battery ? [{ id: "charge", kind: "range", min: 0, max: 100, step: 1, value: charge, unit: "%" }] : [];
    },
    setScene(id, value) {
      if (id === "charge" && battery && typeof value === "number" && Number.isFinite(value))
        charge = Math.min(100, Math.max(0, value));
    },
    write() {},
    read: () => null,
    readAnalog: (pin) => (outs.some((p) => p.id === pin) ? volts() : null),
    tick() {},
    visual: () => ({
      kind: "power",
      volts: volts(),
      amps: round2((ctx.loadMa?.() ?? 0) / 1000),
      charge: battery ? charge : null,
    }),
  };
};
