import type { Figure, PartDef, PortDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// DisplayModule's own documents (ruling R201). The adapter's sheet, for the
// single-screen kit: "the kit contains OLED micro-display, HDMI signal driver
// circuit board, HDMI connection cable", "Input interface | Micro-HDMI",
// "Resolution | 1920*1080", "Brightness | 3000cd/m²", "Outline | 37.5*16 mm",
// "Power Supply | 3.6 (Min.) … 5 (Max.) V", "Current | 800 (Min.) mA",
// "power dissipation | 2 (Typ.) W", "Adaptive Screens | DM-OLEDC070-661".
const KIT_SHEET = "https://cdn.shopify.com/s/files/1/0264/7629/files/DM-ADTTR-028-1_1.pdf";
// The two-screen sheet says the same of power ("the HDMI 5V power supply
// capacity of the device should be more than 800mA, otherwise it should be
// external power supply").
const KIT_SHEET_DUAL = "https://cdn.shopify.com/s/files/1/0264/7629/files/DM-ADTTR-028.pdf";
// The adapter's product page: SKU DM-ADTTR-028, "Single Screen" or "Double
// Screen", $149, "Micro-HDMI input", for the DM-OLEDC070-661.
const ADAPTER_PAGE = "https://displaymodule.com/products/display-adapter-for-hdmi-to-lvds-1";
// The display's product page ($399; its FAQ: "DM-OLEDC070-661 and
// DM-OLED071-682 use the Sony ECX335SN-6 display") and its datasheet
// ("Diagonal Size 0.7 inch", "Frame Rate 60 Hz", "Resolution 1920(RGB) ×
// 1080", "Active Area 15.8 × 8.99 mm", "Panel Dimension 21.443 × 15.623 ×
// 1.5 mm", "Luminance … 3000 cd/m²").
const PANEL_PAGE = "https://www.displaymodule.com/products/0-7-1920x1080-amoled-display-panel-lvds";
const PANEL_SHEET = "https://cdn.shopify.com/s/files/1/0264/7629/files/DM-OLEDC070-661_Datasheet.pdf";

/** The picture the kit shows, from the display's datasheet: what the console's HDMI picture is sized by. */
export const MICRO_OLED_PICTURE: { width: Figure; height: Figure } = {
  width: { value: 1920, source: PANEL_SHEET },
  height: { value: 1080, source: PANEL_SHEET },
};

const MIN_VOLTS: Figure = { value: 3.6, source: KIT_SHEET };
const MAX_VOLTS: Figure = { value: 5, source: KIT_SHEET };
// "Current | 800 (Min.) mA": the current the supply must be able to give,
// the sheet's own figure for what the kit needs.
const DRAW: Figure = { value: 800, source: KIT_SHEET };
// Estimate. "power dissipation | 2 (Typ.) W", at 5 V: 400 mA. The sheet
// doesn't say at which voltage the 2 W was measured.
const TYPICAL: Figure = { value: 400, source: KIT_SHEET, estimate: true };

// Video: "Input interface | Micro-HDMI". Power: the adapter's photos on its
// product page (ADAPTER_PAGE) show a red and a black lead soldered to its
// pads beside the micro-HDMI socket and the LVDS connector, and no other
// socket. The sheet's one line "the input interface is a standard type-c
// connector" counts a single input while its table names Micro-HDMI, so it is
// read as a slip for the video input, not a third connector (R201, amended).
// The overview asks for "external power supply" when the HDMI source can't
// give 800 mA on HDMI's 5 V; no board's documents give that much on their
// HDMI port, so the leads are the kit's power input here. Their labels say
// the leads' colours, as the photos show them; nothing on the board names them.
const HDMI: PortDef = { id: "hdmi", label: "Micro-HDMI in", type: "micro-hdmi", required: true, video: "in" };

export const microOledHdmiKit: PartDef = {
  id: "micro-oled-hdmi-kit",
  name: "Micro OLED HDMI Kit (0.71-inch)",
  category: "Displays",
  description:
    "DisplayModule's 0.71-inch micro OLED HDMI kit for AR glasses and helmet head-up displays, single screen: the DM-OLEDC070-661 display (a Sony ECX335SN-6, 1920 × 1080 at 60 Hz, up to 3000 cd/m²) on the DM-ADTTR-028-1 HDMI to LVDS adapter board. It shows the picture a board sends to its micro-HDMI input, such as a Raspberry Pi's desktop; a Raspberry Pi 4 or 5 needs a micro-HDMI to micro-HDMI cable, an RDK board a micro-HDMI to HDMI cable. It takes 3.6–5 V on its red (+) and black (−) power leads from a supply that gives at least 800 mA. The price is the display and the adapter together.",
  keywords: [
    "micro oled",
    "oled",
    "microdisplay",
    "hdmi",
    "hud",
    "head-up display",
    "heads-up display",
    "helmet",
    "ar",
    "vr",
    "glasses",
    "viewfinder",
    "sony",
    "ecx335",
    "1080p",
    "displaymodule",
    "display",
    "screen",
  ],
  priceUsd: 548, // $399 for the display (PANEL_PAGE) and $149 for the adapter (ADAPTER_PAGE)
  priceCny: estimatedCny(548, "Sony ECX335 0.71寸 micro OLED HDMI 驱动板 套件"),
  buy: searchBuy("Sony ECX335 0.71寸 micro OLED HDMI 驱动板 套件"),
  sources: [KIT_SHEET, KIT_SHEET_DUAL, ADAPTER_PAGE, PANEL_PAGE, PANEL_SHEET],
  pins: [
    {
      id: "vin",
      label: "+ (red lead)",
      kind: "power-in",
      group: "power",
      side: "left",
      minInVolts: MIN_VOLTS,
      maxInVolts: MAX_VOLTS,
      drawMa: DRAW,
      typicalMa: TYPICAL,
      powersPart: true,
      required: true,
    },
    { id: "gnd", label: "− (black lead)", kind: "ground", group: "power", side: "left", required: true },
  ],
  ports: [HDMI],
};
