// A simulated part's status line, in the console's words: the console's parts
// list shows it, and the Picture view's controls say why a part does nothing
// (R214). Pure.

import { CONSOLE } from "../i18n/console";
import type { Lang } from "../i18n/lang";
import { HDMI_DISPLAYS } from "./devices/hdmiDisplay";
import type { SimDevice } from "./types";

export function deviceStatus(d: SimDevice, devices: readonly SimDevice[], lang: Lang): string {
  const m = CONSOLE[lang];
  if (d.device) {
    const through = d.pins.find((p) => p.through)?.through ?? d.driven?.[0]?.driver;
    const shifter = through && devices.find((x) => x.part.id === through)?.part.name;
    if (HDMI_DISPLAYS.has(d.part.type)) return m.status.picture;
    return shifter ? m.status.through(shifter) : m.status.simulated;
  }
  const why = d.why;
  if (why?.status === "via-shifter") return m.status.viaShifter(devices.find((x) => x.part.id === why.shifter)?.part.name ?? "", why.what);
  if (why?.status === "via-driver") return m.status.viaShifter(devices.find((x) => x.part.id === why.driver)?.part.name ?? "", why.what);
  switch (why?.status) {
    case "not-ready":
      return m.status.notReady(why.what);
    case "no-model":
      return m.status.noModel;
    case "usb-only":
      return m.status.usbOnly;
    case "unpowered":
      return m.status.unpowered;
    default:
      return "";
  }
}
