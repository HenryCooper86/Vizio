// The address a simulated I²C part answers at now (R218): the catalog's facts
// with its address pin's level, whether a supply holds the pin or a board pin
// drives it, or the address the maker chose on its card.

import { i2cAddress } from "../../parts/i2c";
import type { DeviceContext, Drive } from "../types";

export function busAddress(ctx: DeviceContext): { now(): number; write(pin: string, drive: Drive): void } {
  const def = ctx.def;
  const pin = def?.i2c?.pin?.id;
  let driven: "low" | "high" | null = null;
  return {
    now: () =>
      i2cAddress(def, ctx.part.settings, (p) => {
        const fixed = ctx.fixedLevel(p);
        return fixed === null ? driven : fixed ? "high" : "low";
      })!,
    write(p, drive) {
      if (p === pin && drive.kind === "level") driven = drive.level ? "high" : "low";
    },
  };
}
