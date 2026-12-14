// Dual H-bridges (L298N, TB6612FNG). Each input's value is 0..1: a level, a
// pwm's duty, or, with no board pin driving it, the fixed level its net holds
// (an input wired straight to a supply or GND), else 0. Each OUT terminal is
// 0..1 of the motor supply; a motor's speed is the difference of its two.
//
// L298N, ST's L298 datasheet (https://www.st.com/resource/en/datasheet/l298.pdf),
// "Table 5. Values of bidirectional dc motor control":
//   Ven = H: C = H; D = L  Forward
//            C = L; D = H  Reverse
//            C = D         Fast motor stop
//   Ven = L: C = X; D = X  Free running motor stop
// Each output follows its own input while the bridge is enabled, so OUT1 =
// IN1 × EN and OUT2 = IN2 × EN gives that table (equal inputs: no difference;
// EN low: both off), and a pwm on EN scales the high side by its duty. With
// the module's ENA/ENB jumpers fitted (the `enJumpers` setting) the enable is
// tied high on the board: "Fitted, both motors run at full speed with no wire
// to ENA/ENB" (the def's setting help).
//
// TB6612FNG, Toshiba's datasheet (https://cdn.sparkfun.com/datasheets/Robotics/TB6612FNG.pdf),
// "H-SW Control Function":
//   IN1 IN2 PWM STBY | OUT1 OUT2 | Mode
//   H   H   H/L H    | L    L    | Short brake
//   L   H   H   H    | L    H    | CCW
//   L   H   L   H    | L    L    | Short brake
//   H   L   H   H    | H    L    | CW
//   H   L   L   H    | L    L    | Short brake
//   L   L   H   H    | OFF (High impedance) | Stop
//   H/L H/L H/L L    | OFF (High impedance) | Standby
// so OUT1 = IN1 × (1 − IN2) × PWM × STBY and OUT2 = IN2 × (1 − IN1) × PWM ×
// STBY. STBY "has a pulldown resistor so it must actively pulled high"
// (SparkFun's guide, quoted in the def), so an undriven STBY is low.

// DRV8833, TI's datasheet (https://www.ti.com/lit/ds/symlink/drv8833.pdf), the
// IN/IN control scheme, "Table 1. Device Logic" (xIN1, xIN2 -> xOUT1, xOUT2):
//   0 0  Z Z  Coast        1 0  H L  Forward        0 1  L H  Reverse
//   1 1  L L  Brake
// so OUT1 = IN1 × (1 − IN2) and OUT2 = IN2 × (1 − IN1), the TB6612's table with
// no PWM pin: speed is a pwm on an input. "PWM the pin that is normally high"
// (Adafruit's guide, quoted in the def): a pwm of duty d on IN1 with IN2 low is
// forward at d; a pwm on IN1 with IN2 held high is reverse at (1 − d), which the
// same two formulas give (OUT2 = 1 − d, OUT1 = 0). The motor sees OUT1 − OUT2 =
// IN1 − IN2 either way. The datasheet's decay modes (fast with the other input
// low, slow with it high) change the current ripple and the chip's behaviour
// between pulses, not the average speed this model shows, so decay mode is not
// otherwise modelled. SLP "is pulled low with an internal 500K resistor, so the
// chip is not active!" (Adafruit): an undriven SLP is asleep, both outputs off.

import { defaultSettings } from "../../parts/types";
import type { Device, DeviceContext, DeviceFactory, Drive, SceneKnob } from "../types";
import { valueOf } from "./drive";

/** One bridge of a dual driver: its two direction inputs, its speed input where it has one, its two outputs. */
export type BridgeChannel = { in1: string; in2: string; en?: string; out1: string; out2: string };
type Channel = BridgeChannel;

/**
 * Each driver's two bridges by its pin ids, and its standby pin (high to run).
 * The console's sketch and the starter program name a motor's pins from here.
 */
export const H_BRIDGES: Readonly<Record<"l298n" | "tb6612fng" | "drv8833", { channels: readonly Channel[]; standby: string | null }>> = {
  l298n: {
    channels: [
      { in1: "in1", in2: "in2", en: "ena", out1: "out1", out2: "out2" },
      { in1: "in3", in2: "in4", en: "enb", out1: "out3", out2: "out4" },
    ],
    standby: null,
  },
  tb6612fng: {
    channels: [
      { in1: "ain1", in2: "ain2", en: "pwma", out1: "ao1", out2: "ao2" },
      { in1: "bin1", in2: "bin2", en: "pwmb", out1: "bo1", out2: "bo2" },
    ],
    standby: "stby",
  },
  drv8833: {
    channels: [
      { in1: "ain1", in2: "ain2", out1: "aout1", out2: "aout2" },
      { in1: "bin1", in2: "bin2", out1: "bout1", out2: "bout2" },
    ],
    standby: "slp",
  },
};

function hBridge(ctx: DeviceContext, channels: readonly Channel[], kind: "l298n" | "tb6612fng" | "drv8833"): Device {
  const written = new Map<string, number>();
  const value = (pin: string) => written.get(pin) ?? ctx.fixedLevel(pin) ?? 0;
  const settings = { ...defaultSettings(ctx.def), ...ctx.part.settings };
  const jumpers = kind === "l298n" && settings.enJumpers === true;

  const outputs = (c: Channel): [number, number] => {
    const a = value(c.in1);
    const b = value(c.in2);
    if (kind === "drv8833") {
      const s = value("slp");
      return [a * (1 - b) * s, b * (1 - a) * s];
    }
    if (kind === "l298n") {
      const en = jumpers ? 1 : value(c.en!);
      return [a * en, b * en];
    }
    const s = value("stby") * value(c.en!);
    return [a * (1 - b) * s, b * (1 - a) * s];
  };

  return {
    type: kind,
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [];
    },
    setScene() {},
    write(pin: string, drive: Drive) {
      const v = valueOf(drive);
      if (v === null) written.delete(pin);
      else written.set(pin, v);
    },
    read: () => null,
    terminal(pin: string) {
      for (const c of channels) {
        if (pin === c.out1) return outputs(c)[0];
        if (pin === c.out2) return outputs(c)[1];
      }
      return 0;
    },
    tick() {},
    visual: () => ({
      kind: "driver",
      channels: channels.map((c) => {
        const [a, b] = outputs(c);
        return a - b;
      }),
      // Each OUT terminal's level, for the diagram's live wires (R166).
      outputs: Object.fromEntries(
        channels.flatMap((c) => {
          const [a, b] = outputs(c);
          return [
            [c.out1, a],
            [c.out2, b],
          ];
        }),
      ),
    }),
  };
}

export const l298n: DeviceFactory = (ctx) => hBridge(ctx, H_BRIDGES.l298n.channels, "l298n");
export const tb6612fng: DeviceFactory = (ctx) => hBridge(ctx, H_BRIDGES.tb6612fng.channels, "tb6612fng");
export const drv8833: DeviceFactory = (ctx) => hBridge(ctx, H_BRIDGES.drv8833.channels, "drv8833");
