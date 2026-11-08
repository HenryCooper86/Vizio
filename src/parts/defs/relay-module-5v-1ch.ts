import type { Figure, PartDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// The Songle SRD datasheet (Components101's copy).
const SONGLE =
  "https://components101.com/sites/default/files/component_datasheet/5V%20Relay%20Datasheet.pdf";
// Random Nerd Tutorials' relay module guide.
const RNT = "https://randomnerdtutorials.com/guide-for-relay-module-with-arduino/";

// Estimate. The coil is 5 VDC nominal with "75%Max." pull-in (3.75 V) and a
// "120%" maximum (6 V) (Songle). The module's LED and optocoupler parts are
// not documented, so we take 4.5 to 5.5 V, as on other 5 V parts.
const VCC_MIN: Figure = { value: 4.5, source: SONGLE, estimate: true };
const VCC_MAX: Figure = { value: 5.5, source: SONGLE, estimate: true };

// Estimate. The coil takes 71.4 mA (SRD 0.36 W, 5 VDC, Songle); the indicator
// LED and the optocoupler or transistor path add about 15-20 mA that no
// document gives: 71.4 + ~18 = 90 mA. The energised state is the working one,
// so it is both the worst case and the typical (rulings R49).
const VCC_DRAW: Figure = { value: 90, source: SONGLE, estimate: true };

// "The relay is triggered when the input goes below about 2 V" (RNT): the
// description's "about 2 V". That is the active-LOW input's turn-on level, not
// a minimum high, so IN gets no `minHigh`: by it a 3.3 V high releases the
// relay, and any other figure would be invented. The 3.3 V doubt stays as
// wording in the description.
export const relayModule5v1ch: PartDef = {
  id: "relay-module-5v-1ch",
  name: "5 V relay module (1 channel)",
  category: "Helpers",
  description:
    "The common blue 1-channel 5 V relay module with a Songle SRD-05VDC-SL-C relay: IN, VCC and GND on one side, COM, NO and NC screw terminals on the other. Most are active LOW (IN to GND turns the relay on), and \"low\" is about 2 V. On a 3.3 V board, an active-LOW module powered from 5 V may not switch off reliably. The relay's form C rating is 7 A at 30 VDC. Vizio is for low-voltage wiring: do not wire mains.",
  keywords: ["relay", "5v relay", "songle", "srd-05vdc", "switch", "optocoupler"],
  priceUsd: 3,
  priceCny: estimatedCny(3, "5V 继电器模块 1路 光耦隔离"),
  buy: searchBuy("5V 继电器模块 1路 光耦隔离"),
  sources: [SONGLE, RNT],
  // Form C: COM joins NO while the coil is on and NC while it is off (at rest).
  switches: [
    { a: "com", b: "no", when: "on" },
    { a: "com", b: "nc", when: "off" },
  ],
  pins: [
    // The input follows the module's supply: the optocoupler LED is biased
    // from VCC, and "you can send a 3.3V or 5V signal" is a reader comment
    // (RNT), so we take it as 5 V tolerant at any digital pin.
    {
      id: "in",
      label: "IN",
      kind: "input",
      group: "control",
      side: "left",
      logic: { followsPin: "vcc" },
      tolerant5V: true,
      required: true,
    },
    {
      id: "vcc",
      label: "VCC",
      kind: "power-in",
      group: "control",
      side: "left",
      minInVolts: VCC_MIN,
      maxInVolts: VCC_MAX,
      drawMa: VCC_DRAW,
      typicalMa: VCC_DRAW,
      required: true,
    },
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "control",
      side: "left",
      required: true,
    },
    // COM, NO and NC are the relay's switch contacts: not tied, never listed.
    { id: "com", label: "COM", kind: "contact", group: "contacts", side: "right" },
    { id: "no", label: "NO", kind: "contact", group: "contacts", side: "right" },
    { id: "nc", label: "NC", kind: "contact", group: "contacts", side: "right" },
  ],
};
