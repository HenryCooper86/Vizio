import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Last Minute Engineers' guide to the rotary encoder module.
const LME = "https://lastminuteengineers.com/rotary-encoder-arduino-tutorial/";

// "+ (VCC) supplies power to the encoder. Usually, you connect it to either
// the 5V or 3.3V pin on your Arduino." (LME) The guide gives no current
// figure, so none is claimed.
const VCC_MIN: Figure = { value: 3.3, source: LME };
const VCC_MAX: Figure = { value: 5, source: LME };

// "CLK pin provides one of the two quadrature output signals used to detect
// rotation. … DT pin provides the second quadrature output signal. This
// signal is similar to CLK, but it's 90 degrees out of phase with it." (LME)
// Both switch between ground and the supply.
function phase(id: string, label: string): PinDef {
  return {
    id,
    label,
    kind: "output",
    group: "header",
    side: "left",
    logic: { followsPin: "vcc" },
    required: true,
  };
}

export const rotaryEncoderKy040: PartDef = {
  id: "rotary-encoder-ky040",
  name: "Rotary encoder module",
  category: "Helpers",
  description:
    "The KY-040 style rotary encoder: a knob that turns without end, clicking as it goes, with a push switch under it. CLK and DT are two signals a quarter turn out of step, so the board can tell which way the knob turned; wire each to a digital pin. Power + from the board's own logic voltage, 3.3 V or 5 V. SW joins ground when the knob is pressed: read it with the board's internal pull-up.",
  keywords: ["rotary encoder", "encoder", "ky-040", "ky040", "knob", "dial", "quadrature", "ec11"],
  priceUsd: 2,
  priceCny: estimatedCny(2, "KY-040 旋转编码器模块"),
  buy: searchBuy("KY-040 旋转编码器模块"),
  sources: [LME],
  // "SW (Switch) is connected to a built-in push-button inside the encoder.
  // When you press the button, the SW pin is pulled down to "LOW"." (LME)
  // Header order as printed: GND, +, SW, DT, CLK.
  pins: [
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "header",
      side: "left",
      required: true,
    },
    {
      id: "vcc",
      label: "+",
      kind: "power-in",
      group: "header",
      side: "left",
      minInVolts: VCC_MIN,
      maxInVolts: VCC_MAX,
      required: true,
    },
    // SW only ever pulls its line to ground (pressed) or lets it go (released):
    // it never drives a level of its own, so it has no `logic`, and the board
    // pin reading it needs its internal pull-up. It is drawn as an output, not
    // as a switch contact: a contact needs its other leg as a pin, and this
    // switch's other leg is the module's ground.
    {
      id: "sw",
      label: "SW",
      kind: "output",
      group: "header",
      side: "left",
    },
    phase("dt", "DT"),
    phase("clk", "CLK"),
  ],
};
