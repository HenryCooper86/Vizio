import type { Figure, PartDef, PortDef } from "../types";
import { SEARCH_SHOP, searchUrl } from "../shops";

// D-Robotics' own documents: the module's sheet (linked from the download
// page as "Power over Ethernet expansion module for network-powered
// applications"), the RDK X5 PoE page, and the accessory list, which names
// it "RDK X5 PoE Module" ("Based on the 40PIN GPIO interface connection,
// compatible with IEEE 802.3af/at network standards").
const DOCS =
  "https://github.com/D-Robotics/rdk_x_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current";
const DOWNLOADS = `${DOCS}/01_Quick_start/download.md`;
const ACCESSORY_LIST = `${DOCS}/01_Quick_start/accessory.md`;
const POE_DOC = `${DOCS}/07_Advanced_development/01_hardware_development/rdk_x5/POE.md`;
const DATASHEET =
  "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x5/RDK%20X5%20PoE%20Module.pdf";
// The X5's PoE header (J23) in the board's schematic; see rdk-x5.ts.
const SCHEMATIC =
  "https://archive.d-robotics.cc/downloads/hardware/rdk_x5/RDK_X5_IO_CONN_PUBLIC_V1.1.pdf";
// D-Robotics publishes no price. Waveshare, which makes it and which the
// accessory list links, sells it as "RDK PoE Module" (SKU 29927) at $19.99.
// Switch Science lists the same box: the module, a heatsink, screws and
// spacers, and the fan.
const PRICE = "https://www.waveshare.com/rdk-poe-module.htm";
const BOX = "https://www.switch-science.com/products/10504";

// "Power Output | GPIO header: 5V 4.5A (MAX)" (sheet). "For the RDK X5, the
// required DC power is 5V (MAX 5.2V)", connected "to the 5V pin on the RDK
// X5's 40-pin header" (PoE page).
const VOLTS_5V: Figure = { value: 5, source: DATASHEET };
const BUDGET_5V: Figure = { value: 4500, source: DATASHEET };

// The module takes its power from the X5's 4-pin PoE header: "As shown in Path
// ①, users should connect the 4-pin header to an external third-party PoE
// Hat, which feeds into the PD device circuit" (PoE page). The sheet's photos
// show the 2×2 socket in the corner that sits on that header when the module
// is screwed onto the board, and "This product is intended for use
// exclusively with the RDK X5" (sheet). Without it the module gets no power,
// so the port is required. The four pins carry the Ethernet pairs' PoE
// voltage, which no Vizio line kind describes, so it has no lines; the PoE
// switch is the module's supply, which Vizio shows as the module being
// always powered.
const PORT: PortDef = {
  id: "poe",
  label: "PoE",
  type: "poe-header",
  required: true,
  worksWith: ["rdk-x5"],
};

export const rdkX5PoeModule: PartDef = {
  id: "rdk-x5-poe-module",
  name: "RDK X5 PoE Module",
  category: "Power",
  description:
    "D-Robotics RDK X5 PoE Module (made by Waveshare): a board with a fan that sits on the RDK X5's 40-pin header and its 4-pin PoE header. Its power comes from a PoE switch (IEEE 802.3af/at, 38–57 V) over the Ethernet cable, and it gives the X5 5 V at up to 4.5 A. On the board its 5 V reaches the X5 through the 40-pin header it sits on; in Vizio, draw its 5V to pin 2 or 4 and GND to a ground pin. Its 12 V 2-pin output isn't shown.",
  keywords: [
    "d-robotics",
    "rdk",
    "horizon",
    "rdk x5",
    "x5",
    "poe",
    "power over ethernet",
    "ethernet",
    "802.3af",
    "802.3at",
    "hat",
    "power supply",
    "waveshare",
  ],
  priceUsd: 20, // Waveshare, $19.99 (see PRICE)
  // Estimate: no Chinese listing could be read (JD search hits a risk-check page, Taobao/Tmall block automated reading, the maker pages show no ¥ price), so
  // this is priceUsd x 7.1 CNY/USD (a round assumed rate, not looked up), rounded; see ruling R62. The source is the JD search for the part.
  priceCny: {
    value: 142,
    source: searchUrl("RDK X5 PoE 供电模块"),
    checked: "2026-11-06",
    estimate: true,
  },
  buy: { url: searchUrl("RDK X5 PoE 供电模块"), shop: SEARCH_SHOP },
  sources: [
    DOWNLOADS,
    ACCESSORY_LIST,
    POE_DOC,
    DATASHEET,
    SCHEMATIC,
    PRICE,
    BOX,
  ],
  pins: [
    {
      id: "5v",
      label: "5V",
      kind: "power-out",
      group: "header",
      side: "left",
      volts: VOLTS_5V,
      maxCurrentMa: BUDGET_5V,
    },
    { id: "gnd", label: "GND", kind: "ground", group: "header", side: "left" },
  ],
  ports: [PORT],
  alwaysPowered: true,
};
