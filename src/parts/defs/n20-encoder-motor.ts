import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Adafruit's N20 DC motor with magnetic encoder, 6 V with 1:50 gear ratio.
const ADAFRUIT = "https://www.adafruit.com/product/4638";

// "draws about 100 mA (200 mA when stalled)" (Adafruit), on its nominal 6 V.
const STALL: Figure = { value: 200, source: ADAFRUIT };
const RUNNING: Figure = { value: 100, source: ADAFRUIT };

// "Provide 4.5 to 6V DC (nominal) to the white and red wires" (Adafruit).
const RATED: Figure = { value: 6, source: ADAFRUIT };

// The encoder's supply: "the black wire to 3-5V DC use whichever voltage
// your microcontroller uses" (Adafruit). No current figure is given for the
// two hall sensors, so none is claimed.
const ENC_MIN: Figure = { value: 3, source: ADAFRUIT };
const ENC_MAX: Figure = { value: 5, source: ADAFRUIT };

// "It has a magnetic wheel and two hall effect sensors already attached. …
// read the hall effect outputs on the yellow and green wires." (Adafruit)
// They switch at the encoder supply's level, which is why that supply should
// be the board's own logic voltage.
function hall(id: string, label: string): PinDef {
  return {
    id,
    label,
    kind: "output",
    group: "encoder",
    side: "right",
    logic: { followsPin: "enc_vcc" },
  };
}

function lead(id: string, label: string): PinDef {
  return {
    id,
    label,
    kind: "motor-in",
    group: "motor",
    side: "left",
    drawMa: STALL,
    typicalMa: RUNNING,
    required: true,
  };
}

export const n20EncoderMotor: PartDef = {
  id: "n20-encoder-motor",
  name: "N20 gear motor with encoder",
  category: "Motors",
  description:
    "A small N20 metal gear motor (6 V nominal, 1:50) with a magnetic encoder on its back: two hall sensors that pulse as the motor turns, 14 counts for each turn of the motor shaft, so the board can count speed and tell direction. The two motor leads go to a motor driver, never to board pins. Power the encoder from the board's own logic voltage, 3.3 V or 5 V, and wire A and B to two digital pins.",
  keywords: ["n20", "gear motor", "micro motor", "encoder", "hall", "dc motor", "metal gear", "quadrature"],
  priceUsd: 13,
  priceCny: estimatedCny(13, "N20 减速电机 带编码器"),
  buy: searchBuy("N20 减速电机 带编码器"),
  sources: [ADAFRUIT],
  motorMaxVolts: RATED,
  // "Provide 4.5 to 6V DC (nominal) to the white and red wires" (the motor);
  // "Connect the blue wire to your microcontroller ground pin and the black
  // wire to 3-5V DC" (the encoder). The wire colours "are not standard
  // colors", so the pins are named for what they are.
  pins: [
    lead("m1", "M+"),
    lead("m2", "M−"),
    {
      id: "enc_vcc",
      label: "ENC VCC",
      kind: "power-in",
      group: "encoder",
      side: "right",
      minInVolts: ENC_MIN,
      maxInVolts: ENC_MAX,
    },
    {
      id: "enc_gnd",
      label: "ENC GND",
      kind: "ground",
      group: "encoder",
      side: "right",
    },
    hall("enc_a", "A"),
    hall("enc_b", "B"),
  ],
};
