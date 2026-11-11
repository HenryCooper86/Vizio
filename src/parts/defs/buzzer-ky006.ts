import type { PartDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// The KY-006 passive buzzer module's page on arduinomodules.info.
const KY006 = "https://arduinomodules.info/ky-006-passive-buzzer-module/";

// "A passive piezo buzzer has no built-in oscillator. To produce sound, you
// supply an external square wave" (KY-006): the board pin makes the tone, so
// the module has no supply pin of its own. "The KY-006 has three 2.54 mm
// header pins. The signal pin is marked S; the middle pin is not connected
// (NC) on most boards, and the – pin is ground." The middle pin is left out.
// "Operating voltage 1.5–15 V (5 V typical)": a 3.3 V or 5 V pin drives it.
export const buzzerKy006: PartDef = {
  id: "buzzer-ky006",
  name: "Passive buzzer module",
  category: "Helpers",
  description:
    "The KY-006 passive piezo buzzer module: S is the signal and − is ground; the middle pin is not connected. It has no oscillator of its own, so it only sounds while the board sends a square wave on S (tone() on Arduino, PWM in Python), loudest near 2 kHz. A 3.3 V or 5 V pin drives it.",
  keywords: ["buzzer", "ky-006", "ky006", "piezo", "beeper", "speaker", "sound", "tone"],
  priceUsd: 1,
  priceCny: estimatedCny(1, "KY-006 无源蜂鸣器模块"),
  buy: searchBuy("KY-006 无源蜂鸣器模块"),
  sources: [KY006],
  pins: [
    {
      id: "s",
      label: "S",
      kind: "input",
      group: "header",
      side: "left",
      tolerant5V: true,
      needs: ["out"],
      required: true,
    },
    {
      id: "gnd",
      label: "−",
      kind: "ground",
      group: "header",
      side: "left",
      required: true,
    },
  ],
};
