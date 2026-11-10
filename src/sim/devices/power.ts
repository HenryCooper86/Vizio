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
//   2S LiPo      6.6 V,        the pin's volts (7.4 V),  the pin's maxVolts (8.4 V)
//   AA pack      1.0 V / cell, the pin's volts,          nominal + 0.05 V / cell
//                (1.55 V per alkaline cell when full; a NiMH cell tops out at 1.25 V)
// A board reading the rail with analogRead gets these volts on the part's
// output pin (`readAnalog`). Made up to show what code does; the checks keep
// using the catalog figures.

import { defaultSettings, resolvePins, type PinDef } from "../../parts/types";
import type { DeviceFactory, SceneKnob } from "../types";

/** The part types this factory serves, for `simModel` to list them without a signal pin. */
export const POWER_TYPES: readonly string[] = [
  "lipo-2s",
  "aa-pack-4",
  "aa-pack-6",
  "lm2596",
  "dc-power-supply-12v",
  "rdk-x5-poe-module",
  "rdk-x5-power-adapter",
  "rdk-x3-camera-adapter",
];

const CELLS: Readonly<Record<string, number>> = { "aa-pack-4": 4, "aa-pack-6": 6 };
const EMPTY_AA_CELL = 1.0;
const FULL_AA_MARGIN = 0.05;
const EMPTY_LIPO_2S = 6.6;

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
  const battery = (ctx.def.id === "lipo-2s" || cells !== undefined) && Boolean(out);
  let charge = 100;

  const volts = (): number => {
    if (battery && out) {
      const nominal = out.volts!.value;
      if (cells) return round2(curve(charge, cells * EMPTY_AA_CELL, nominal, nominal + cells * FULL_AA_MARGIN));
      return round2(curve(charge, EMPTY_LIPO_2S, nominal, out.maxVolts?.value ?? nominal));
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
