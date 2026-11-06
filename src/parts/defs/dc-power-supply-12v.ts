import { portLine } from "../ports";
import type { Figure, PartDef, PortDef } from "../types";
import { searchUrl } from "../shops";

// D-Robotics' RDK S100 hardware introduction (rdk_s_doc), "DC Jack (J1)": "The
// S100 main board accepts 12~20V power input. You can use an adapter with an
// inner diameter of 2.5mm and an outer diameter of 6mm to power the S100
// system. For typical scenarios, a 70W power supply (12V@5.5A) is
// recommended." Its model table adds "Power adapter: 90W power adapter
// included in the package".
const S100_HW_INTRO =
  "https://github.com/D-Robotics/rdk_s_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current/01_Quick_start/01_hardware_introduction/01_rdk_s100/01_rdk_s100.md";
// Waveshare, "the official distributor of D-Robotics RDK series": the RDK
// S100 kit's box holds "Power supply (CN plug) × 1", and "It is recommended
// to use a 12V~20V DC power supply with a 6mm outer diameter and 2.5mm inner
// diameter output jack".
const S100_KIT = "https://www.waveshare.com/rdk-s100.htm?sku=31641";
// The camera expansion board's jack (J2001) takes the same plug: "Adapter
// plug specification: 2.5mm inner diameter, 6mm outer diameter".
const CAMERA_BOARD =
  "https://github.com/D-Robotics/rdk_s_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current/01_Quick_start/01_hardware_introduction/01_rdk_s100/02_rdk_s100_camera_expansion_board/01_rdk_s100_camera_expansion_board.md";

// Which supply this is. The spec prefers the supply D-Robotics recommends for
// the S100, 12 V at 5.5 A (70 W), if it is sold on its own with a published
// rating. It isn't: D-Robotics' certified accessory list (the S100/S600 AVL)
// sits behind a login, and neither Waveshare, Switch Science, LCSC nor
// ThinkRobotics lists an S100 supply, or any 6.0 × 2.5 mm 12 V adapter, on its
// own. The one S100 supply that is sold comes in the kit. D-Robotics calls it
// "90W" but publishes neither its output voltage nor its current. So this
// part models the supply D-Robotics recommends for the S100 in typical use,
// 12 V at 5.5 A, the documented figure, rather than the kit adapter's own
// unpublished rating.
const VOLTS: Figure = { value: 12, source: S100_HW_INTRO };
const MAX_CURRENT: Figure = { value: 5500, source: S100_HW_INTRO };

// The lead is fixed to the adapter and ends in the barrel plug. The port isn't
// required, because a supply lying on the bench is not a mistake. It is
// `madeFor` the RDK S100 (wording only): it models the supply D-Robotics
// recommends for it ("For typical scenarios, a 70W power supply (12V@5.5A) is
// recommended", HW_INTRO), and Waveshare's S100 kit holds "Power supply (CN
// plug) × 1" (S100_KIT).
const PORT: PortDef = {
  id: "dc",
  label: "DC plug",
  type: "dc-6025",
  madeFor: ["rdk-s100"],
};

export const dcPowerSupply12v: PartDef = {
  id: "dc-power-supply-12v",
  name: "12 V Power Supply",
  category: "Power",
  description:
    "12 V DC wall adapter for the D-Robotics RDK S100: 12 V at up to 5.5 A (70 W), the supply D-Robotics recommends for typical use, with its lead attached and a 6.0 × 2.5 mm barrel plug. One comes in the RDK S100 kit, which is why it costs nothing here; a second one, for example for the camera board, is bought separately.",
  keywords: [
    "power supply",
    "power adapter",
    "psu",
    "adapter",
    "wall adapter",
    "12v",
    "12 v",
    "70w",
    "dc",
    "barrel",
    "barrel jack",
    "dc jack",
    "rdk s100",
    "s100",
    "d-robotics",
  ],
  // Price rule, second branch: no listing sells the RDK S100 board without
  // its supply (Waveshare, Switch Science and LCSC all sell the kit with
  // it), so the S100 keeps the kit price and this supply, which comes with
  // the S100 kit, is $0. A second one (the camera board's) is the same part
  // at the same $0 (ruling R3); the description says it is bought
  // separately.
  priceUsd: 0,
  priceCny: {
    value: 0,
    source: searchUrl("12V 5A 电源适配器 DC 6.0*2.5"),
    checked: "2026-11-06",
  },
  sources: [S100_HW_INTRO, S100_KIT, CAMERA_BOARD],
  pins: [
    portLine(PORT.id, "vplus", `${PORT.label} +`, "power-out", {
      volts: VOLTS,
      maxCurrentMa: MAX_CURRENT,
    }),
    portLine(PORT.id, "gnd", `${PORT.label} −`, "ground"),
  ],
  ports: [PORT],
  alwaysPowered: true,
};
