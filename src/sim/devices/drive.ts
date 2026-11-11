import type { Drive } from "../types";

/** What a pin is driven to, 0..1: a level as it is, a PWM as its duty; null for anything else (a pulse train, released). */
export const valueOf = (d: Drive): number | null =>
  d.kind === "level" ? d.level : d.kind === "pwm" ? Math.min(1, Math.max(0, d.duty)) : null;
