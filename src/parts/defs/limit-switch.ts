import type { PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Omron's "SS Subminiature Basic Switch" catalog (Cat. No. B032-E1-14).
const OMRON = "https://omronfs.omron.com/en_US/ecb/products/pdf/en-ss.pdf";

// The SS-01GL2: SS series, the "01 : 30 VDC 0.1A" rating, "GL2 : Hinge roller
// lever", "None : SPDT", solder terminals (the model table lists SS-01GL2
// under Hinge roller lever, Solder terminals, SPDT). Its terminals are the
// "COM  NO NC" of the catalog's SPDT contact-form drawing. The catalog gives
// no wording for the state at rest; the drawing shows COM joined to NC, as
// the name "NC" says. A switch contact has no voltage, current or logic
// figure of its own (rulings R72).
// The SS-01 is the series' model for small signals: contacts "Crossbar",
// "Gold alloy", with "Minimum applicable load (reference value) 5 VDC 1 mA"
// against the SS-5's "5 VDC 160 mA", and "Using a model for ordinary loads to
// open or close the contact of a micro load circuit may result in faulty
// contact." Its ratings are "125 VAC 0.1 A" and "30 VDC 0.1 A", resistive.
const contact = (id: string, label: string): PinDef => ({
  id,
  label,
  kind: "contact",
  group: "contacts",
  side: "right",
});

export const limitSwitch: PartDef = {
  id: "limit-switch",
  name: "Limit switch (micro switch)",
  category: "Helpers",
  description:
    "A subminiature snap-action limit switch with a hinge roller lever and three solder terminals, as used for end stops and bumpers: Omron's SS-01GL2, the small-signal model of the SS series that the common KW12 micro switches copy. COM is joined to NC while the lever is free and to NO while it is pressed. For a board input, wire COM to GND and NO to a pin with its internal pull-up on (INPUT_PULLUP), or NC if you want the pin to read low while the lever is free. Omron rates it 0.1 A at 30 VDC, so it is for signals, not for switching a motor.",
  keywords: [
    "limit switch",
    "micro switch",
    "microswitch",
    "end stop",
    "endstop",
    "bumper",
    "snap action",
    "roller lever",
    "omron",
    "ss-01gl2",
    "kw12",
    "switch",
  ],
  // An estimate: roller-lever micro switches sell for about a dollar.
  priceUsd: 1,
  priceCny: estimatedCny(1, "微动开关 滚轮摇臂 3脚"),
  buy: searchBuy("微动开关 滚轮摇臂 3脚"),
  sources: [OMRON],
  // SPDT: COM joins NO while the lever is pressed and NC while it is
  // released (rulings R176).
  switches: [
    { a: "com", b: "no", when: "pressed" },
    { a: "com", b: "nc", when: "released" },
  ],
  pins: [contact("com", "COM"), contact("no", "NO"), contact("nc", "NC")],
};
