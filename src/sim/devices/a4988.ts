// A4988 stepper driver. Allegro's datasheet
// (https://www.allegromicro.com/-/media/files/datasheets/a4988-datasheet.pdf)
// and Pololu's carrier page (https://www.pololu.com/product/1182):
// - "Each pulse to the STEP input corresponds to one microstep of the stepper
//   motor in the direction selected by the DIR pin" (Pololu); DIR changes "do
//   not take effect until the next STEP rising edge" (datasheet). So a step
//   is a STEP rising edge, signed by DIR at that edge. Which way is which
//   depends on how the coils are wired; here DIR high counts up (a ruling).
// - "Table 1: Microstepping Resolution Truth Table": MS1 MS2 MS3 = L L L Full
//   Step, H L L Half, L H L Quarter, H H L Eighth, H H H Sixteenth; "The MS1
//   and MS3 pins have a 100 kΩ pull-down resistance, and the MS2 pin has a
//   50 kΩ pull-down resistance" (datasheet), so unwired is full step.
// - ENABLE: "When set to a logic high, the outputs are disabled. When set to
//   a logic low, the internal control enables the outputs" (datasheet), and
//   the carrier pulls it low ("ENABLE is pulled low on the board", the def).
//   "The translator inputs STEP, DIR, and MSx … all remain active,
//   independent of the ENABLE input state", but with the outputs off the
//   rotor isn't driven, so the rotor shown here moves only while enabled.
// - SLEEP: "A logic low on the SLEEP pin puts the A4988 into Sleep mode"
//   (datasheet). RESET "turns off all of the FET outputs. All STEP inputs
//   are ignored until the RESET input is set to high". Pololu: "the RST pin is
//   floating; if you are not using the pin, you can connect it to the adjacent
//   SLP pin", and its schematic pulls SLP up, so RST or SLP with no fixed
//   level and no board pin driving it counts as high.
// The rotor angle is full steps × the NEMA 17's 1.8° (the catalog's only
// stepper; nema17.ts cites it).

import type { Device, DeviceFactory, Drive, SceneKnob } from "../types";
import { valueOf } from "./drive";
import { NEMA17_STEP_DEG } from "./nema17";

const DEFAULTS: Record<string, number> = { en: 0, ms1: 0, ms2: 0, ms3: 0, rst: 1, slp: 1, step: 0, dir: 0 };

/** Microsteps per full step from MS1–MS3 (datasheet Table 1); an unlisted combination counts as full step. */
function microsteps(ms1: boolean, ms2: boolean, ms3: boolean): number {
  if (!ms3) return !ms1 && !ms2 ? 1 : ms1 && !ms2 ? 2 : !ms1 && ms2 ? 4 : 8;
  return ms1 && ms2 ? 16 : 1;
}


/**
 * A STEP/DIR stepper driver carrier: a step on each rising edge of `step`,
 * signed by `dir`, divided by the microstep pins, while it is enabled (`en`
 * low, `slp` and `rst` high). `defaults` is what each pin reads with nothing
 * wired to it.
 */
export function stepDirDriver(type: string, defaults: Readonly<Record<string, number>>, micro: (high: (pin: string) => boolean) => number): DeviceFactory {
  return (ctx): Device => {
  const written = new Map<string, number>();
  const high = (pin: string) => (written.get(pin) ?? ctx.fixedLevel(pin) ?? defaults[pin] ?? 0) >= 0.5;
  let stepLevel = false;
  let stepHz = 0; // a pwm on STEP: a pulse train at this rate
  let fullSteps = 0;

  const enabled = () => !high("en") && high("slp") && high("rst");
  const perStep = () => (high("dir") ? 1 : -1) / micro(high);

  return {
    type,
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [];
    },
    setScene() {},
    write(pin, drive) {
      if (pin === "step") {
        stepHz = drive.kind === "pwm" && drive.duty > 0 && drive.duty < 1 && drive.freqHz > 0 ? drive.freqHz : 0;
        const now = drive.kind === "level" ? drive.level === 1 : drive.kind === "pwm" ? drive.duty >= 1 : false;
        if (now && !stepLevel && enabled()) fullSteps += perStep();
        stepLevel = now;
        return;
      }
      const v = valueOf(drive);
      if (v === null) written.delete(pin);
      else written.set(pin, v);
    },
    read: () => null,
    rotor: () => fullSteps * NEMA17_STEP_DEG,
    tick(dtMs) {
      if (stepHz > 0 && enabled()) fullSteps += perStep() * stepHz * (dtMs / 1000);
    },
    visual: () => ({ kind: "driver", channels: [enabled() ? (high("dir") ? 1 : -1) : 0] }),
  };
  };
}

export const a4988: DeviceFactory = stepDirDriver("a4988", DEFAULTS, (high) => microsteps(high("ms1"), high("ms2"), high("ms3")));
