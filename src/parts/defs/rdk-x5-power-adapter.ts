import { portLine } from "../ports";
import type { Figure, PartDef, PortDef } from "../types";
import { SEARCH_SHOP, searchUrl } from "../shops";

// D-Robotics' own documents. The download page (rdk_x_doc) links the power
// adapter's sheet, "Official power adapter specifications and electrical
// requirements"; the RDK X5 hardware introduction says the board "requires a
// 5V/5A power adapter".
const DOCS =
  "https://github.com/D-Robotics/rdk_x_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current";
const HW_INTRO = `${DOCS}/01_Quick_start/hardware_introduction/rdk_x5.md`;
const DOWNLOADS = `${DOCS}/01_Quick_start/download.md`;
const DATASHEET =
  "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x5/RDX%20X5%20Power%20Adapter.pdf";
// D-Robotics publishes no price, and no distributor lists the D-Robotics
// adapter on its own. Waveshare, "the official distributor of D-Robotics RDK
// series", ships a "27W PD power supply (with US/EU/UK plug adapters)" in its
// RDK X5 kits and sells the same supply alone as PSU-27W-USB-C-B at $6.99.
// Its listing gives the same figures as D-Robotics' sheet: "5.1V/5A, 9V/3A,
// 12V/2.25A, 15V/1.8A (Power Delivery)", "AC 100~240V", "approx. 1.2m cable
// length, 18AWG", black, US / EU / UK plugs.
const PRICE = "https://www.waveshare.com/psu-27w-usb-c-b.htm";
const KIT = "https://www.waveshare.com/rdk-x5.htm?sku=31496";

// "Output | 5.1V/5A, 9V/3A, 12V/2.25A, 15V/1.8A (USB Power Delivery
// compliant)" (sheet). The higher voltages come only when the device asks for
// them over USB Power Delivery; the RDK X5 takes "5V (MAX 5.2V)" (PoE page),
// so the adapter is modelled on its 5 V output.
//
// Ruling R18: the nominal 5 V is the board's stated requirement ("requires a
// 5V/5A power adapter", RDK X5 hardware introduction), not the adapter's own
// figure; the adapter's own rating, 5.1 V, is its maximum, as a LiPo pack is
// 7.4 V nominal and 8.4 V at most. Vizio compares supplies by their nominal
// voltage, and the X5's own 5V rail (on while "Powered by USB" is on) is 5 V,
// so a 5.1 V nominal would show the board and its own adapter as two supplies
// tied together. The 5.1 V is what is checked against an input's maximum.
const VOLTS: Figure = { value: 5, source: HW_INTRO };
const MAX_VOLTS: Figure = { value: 5.1, source: DATASHEET };
const MAX_CURRENT: Figure = { value: 5000, source: DATASHEET };

// "Featuring a USB Type-C interface" on its cable, "Approx. 1.2m, 18AWG, USB
// Type-C connector" (sheet). Not required: an adapter that isn't plugged in
// yet is not a mistake. "Specifically designed for the D-Robotics RDK X5
// Developer Kit", but the sheet doesn't say it is for the X5 only, so any
// USB-C board can take it. That line is why it is `madeFor` the RDK X5
// (wording only): a fix names it for the X5 and calls it "a USB-C power
// supply such as" it for other boards.
const PORT: PortDef = {
  id: "usb",
  label: "USB-C",
  type: "usb-c",
  madeFor: ["rdk-x5"],
};

export const rdkX5PowerAdapter: PartDef = {
  id: "rdk-x5-power-adapter",
  name: "RDK X5 Power Adapter",
  category: "Power",
  description:
    "D-Robotics RDK X5 Power Adapter: a 27 W USB Power Delivery wall adapter (100–240 V AC in) with its USB-C cable attached, in CN, US, EU or UK plug versions. It gives the RDK X5 5 V at up to 5 A (5.1 V at the plug); its 9, 12 and 15 V outputs are only for devices that ask for them.",
  keywords: [
    "d-robotics",
    "rdk",
    "horizon",
    "rdk x5",
    "x5",
    "power adapter",
    "power supply",
    "psu",
    "charger",
    "usb-c",
    "type-c",
    "usb pd",
    "27w",
    "5v",
  ],
  priceUsd: 7, // Waveshare, the same 27 W supply alone, $6.99 (see PRICE)
  // Estimate: no Chinese listing could be read (JD search hits a risk-check page, Taobao/Tmall block automated reading, the maker pages show no ¥ price), so
  // this is priceUsd x 7.1 CNY/USD (a round assumed rate, not looked up), rounded; see ruling R62. The source is the JD search for the part.
  priceCny: {
    value: 50,
    source: searchUrl("RDK X5 电源适配器 5V5A 27W"),
    checked: "2026-11-06",
    estimate: true,
  },
  buy: { url: searchUrl("RDK X5 电源适配器 5V5A 27W"), shop: SEARCH_SHOP },
  sources: [HW_INTRO, DOWNLOADS, DATASHEET, PRICE, KIT],
  pins: [
    portLine(PORT.id, "vbus", `${PORT.label} VBUS`, "power-out", {
      volts: VOLTS,
      maxVolts: MAX_VOLTS,
      maxCurrentMa: MAX_CURRENT,
    }),
    portLine(PORT.id, "gnd", `${PORT.label} GND`, "ground"),
  ],
  ports: [PORT],
  alwaysPowered: true,
};
