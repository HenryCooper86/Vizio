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

import { defaultSettings } from "../../parts/types";
import type { Device, DeviceContext, DeviceFactory, Drive, SceneKnob } from "../types";

type Channel = { in1: string; in2: string; en: string; out1: string; out2: string };

const L298N: Channel[] = [
  { in1: "in1", in2: "in2", en: "ena", out1: "out1", out2: "out2" },
  { in1: "in3", in2: "in4", en: "enb", out1: "out3", out2: "out4" },
];
const TB6612: Channel[] = [
  { in1: "ain1", in2: "ain2", en: "pwma", out1: "ao1", out2: "ao2" },
  { in1: "bin1", in2: "bin2", en: "pwmb", out1: "bo1", out2: "bo2" },
];

const valueOf = (d: Drive): number | null =>
  d.kind === "level" ? d.level : d.kind === "pwm" ? Math.min(1, Math.max(0, d.duty)) : null;

function hBridge(ctx: DeviceContext, channels: Channel[], kind: "l298n" | "tb6612fng"): Device {
  const written = new Map<string, number>();
  const value = (pin: string) => written.get(pin) ?? ctx.fixedLevel(pin) ?? 0;
  const settings = { ...defaultSettings(ctx.def), ...ctx.part.settings };
  const jumpers = kind === "l298n" && settings.enJumpers === true;

  const outputs = (c: Channel): [number, number] => {
    const a = value(c.in1);
    const b = value(c.in2);
    if (kind === "l298n") {
      const en = jumpers ? 1 : value(c.en);
      return [a * en, b * en];
    }
    const s = value("stby") * value(c.en);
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
    }),
  };
}

export const l298n: DeviceFactory = (ctx) => hBridge(ctx, L298N, "l298n");
export const tb6612fng: DeviceFactory = (ctx) => hBridge(ctx, TB6612, "tb6612fng");
