import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// The KY-023 dual-axis joystick module's page on arduinomodules.info.
const KY023 = "https://arduinomodules.info/ky-023-joystick-dual-axis-module/";

// "Operating Voltage 3.3V–5V … The module works at both 5V and 3.3V." (KY-023)
const VCC_MIN: Figure = { value: 3.3, source: KY023 };
const VCC_MAX: Figure = { value: 5, source: KY023 };

// Estimate. The module "uses two 10kΩ potentiometers" (KY-023), each across
// the supply: at 5 V that is 5 V / 10 kΩ = 0.5 mA each, 1 mA for the two.
const VCC_DRAW: Figure = { value: 1, source: KY023, estimate: true };

// "Each axis produces an analog output whose value reflects stick position.
// … With the stick centred, the wiper sits at the midpoint" (KY-023): a
// voltage between ground and the supply, for an analog input.
function axis(id: string, label: string): PinDef {
  return {
    id,
    label,
    kind: "output",
    group: "header",
    side: "left",
    logic: { followsPin: "vcc" },
    analogOut: true,
  };
}

export const joystickKy023: PartDef = {
  id: "joystick-ky023",
  name: "Joystick module",
  category: "Helpers",
  description:
    "The KY-023 two-axis thumb joystick: two 10 kΩ potentiometers and a push switch. VRx and VRy each give a voltage between ground and the supply, half of it with the stick centred, so they go to analog pins. Power it from the board's own logic voltage, 3.3 V or 5 V. SW joins ground when the stick is pressed down: read it with the board's internal pull-up.",
  keywords: ["joystick", "ky-023", "ky023", "thumbstick", "analog stick", "gamepad", "potentiometer"],
  priceUsd: 2,
  priceCny: estimatedCny(2, "KY-023 双轴摇杆模块"),
  buy: searchBuy("KY-023 双轴摇杆模块"),
  sources: [KY023],
  // "The push-button is a simple tactile switch wired between the SW pin and
  // ground. When you press the stick straight down, SW connects to GND"
  // (KY-023).
  // Header order as printed: "GND, +5V, VRx, VRy, SW" (KY-023).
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
      label: "+5V",
      kind: "power-in",
      group: "header",
      side: "left",
      minInVolts: VCC_MIN,
      maxInVolts: VCC_MAX,
      drawMa: VCC_DRAW,
      typicalMa: VCC_DRAW,
      required: true,
    },
    axis("vrx", "VRx"),
    axis("vry", "VRy"),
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
  ],
};
