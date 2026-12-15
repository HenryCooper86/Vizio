// A part's descriptive text in the maker's language, for the UI and the
// checks. English reads the PartDef as it is; Chinese reads parts.zh.ts and
// falls back to the English for anything it lacks (a test-only part). Part
// names and pin labels are never here: they stay as printed (pinLabelText,
// below, says only Vizio's own notes in a label in Chinese). Port type labels
// and cable type names are descriptions, with Chinese of their own below.

import { getPart } from "../parts/catalog";
import { cableTypeById, PORT_TYPE_LABEL, type PortType } from "../parts/ports";
import { defaultSettings, resolvePins, type Category, type PartDef, type PinDef } from "../parts/types";
import type { Lang } from "./lang";
import { CATEGORIES_ZH, PARTS_ZH } from "./parts.zh";

export type PartText = {
  description: string;
  /** A setting's label and help; the setting id when the part has no such setting. */
  setting(id: string): { label: string; help?: string };
  /** A choice option's label; the value itself when there is none. */
  option(settingId: string, value: string): string;
  /** A port's label; the port id when the part has no such port. */
  port(portId: string): string;
  /** What kind of socket a port is and what plugs into it, for ports that have one. */
  socketNoun(portId: string): { kind: string; takes: string } | undefined;
  /** A pin's own to-do sentence ("{pins}" names the missing pins), if it has one. */
  todoFix(pinId: string): string | undefined;
  /** The name of the tie group whose first pin is `pinId`, if it has one. */
  tieName(pinId: string): string | undefined;
};

/** Every pin the part can have: its pins at the defaults and with each single setting changed. */
function allPins(def: PartDef): PinDef[] {
  if (typeof def.pins !== "function") return def.pins;
  const base = defaultSettings(def);
  const out: PinDef[] = [...resolvePins(def, base)];
  for (const s of def.settings ?? []) {
    const values =
      s.type === "boolean" ? [!s.default] : s.type === "choice" ? s.options.map((o) => o.value) : [s.min, s.max];
    for (const v of values) out.push(...resolvePins(def, { ...base, [s.id]: v }));
  }
  return out;
}

function english(def: PartDef | undefined): PartText {
  return {
    description: def?.description ?? "",
    setting(id) {
      const s = def?.settings?.find((x) => x.id === id);
      return s ? { label: s.label, help: s.help } : { label: id };
    },
    option(settingId, value) {
      const s = def?.settings?.find((x) => x.id === settingId);
      return (s?.type === "choice" && s.options.find((o) => o.value === value)?.label) || value;
    },
    port: (portId) => def?.ports?.find((p) => p.id === portId)?.label ?? portId,
    socketNoun: (portId) => def?.ports?.find((p) => p.id === portId)?.socketNoun,
    todoFix: (pinId) => (def ? allPins(def).find((p) => p.id === pinId && p.todoFix)?.todoFix : undefined),
    tieName: (pinId) => def?.tieNames?.[pinId],
  };
}

export function partText(lang: Lang, partId: string): PartText {
  const en = english(getPart(partId));
  const zh = lang === "zh" ? PARTS_ZH[partId] : undefined;
  if (!zh) return en;
  return {
    description: zh.description,
    setting(id) {
      const s = zh.settings?.[id];
      return s ? { label: s.label, help: s.help } : en.setting(id);
    },
    option: (settingId, value) => zh.settings?.[settingId]?.options?.[value] ?? en.option(settingId, value),
    port: (portId) => zh.ports?.[portId] ?? en.port(portId),
    socketNoun: (portId) => zh.socketNouns?.[portId] ?? en.socketNoun(portId),
    todoFix: (pinId) => zh.todoFix?.[pinId] ?? en.todoFix(pinId),
    tieName: (pinId) => zh.tieNames?.[pinId] ?? en.tieName(pinId),
  };
}

/** A library category's name: the id itself in English. */
export function categoryLabel(lang: Lang, c: Category): string {
  return lang === "zh" ? CATEGORIES_ZH[c] : c;
}

// Port type labels describe a socket ("15-pin CSI camera connector"); they
// aren't printed on the board, so Chinese has its own, keeping the technical
// names and figures.
const PORT_TYPES_ZH: Record<PortType, string> = {
  "usb-c": "USB-C 接口",
  "csi-15": "15 针 CSI 摄像头接口",
  "csi-22": "22 针 CSI 摄像头接口",
  "csi-24": "24 针 CSI 摄像头接口",
  "poe-header": "PoE 排针",
  "feetech-bus": "3 针总线舵机接口",
  "dc-6025": "6.0 × 2.5 mm DC 圆孔插座",
  "s100-camera-b2b": "100 针摄像头扩展接口",
  "gmsl-mini-fakra": "GMSL mini-Fakra 接口",
  "fakra-c": "FAKRA 接口（C 型，蓝色）",
  "micro-hdmi": "Micro HDMI 接口",
  hdmi: "标准 HDMI 接口",
};

/** A port type's label: PORT_TYPE_LABEL in English. */
export function portTypeLabel(lang: Lang, type: PortType): string {
  return lang === "zh" ? PORT_TYPES_ZH[type] : PORT_TYPE_LABEL[type];
}

// Cable type names describe a cable ("22-pin camera ribbon"); Chinese has its
// own, keeping the technical names and figures. Seeed's cable keeps its
// maker's name.
const CABLE_TYPES_ZH: Record<string, string> = {
  "pi-camera-ribbon": "标准摄像头线缆",
  "pi-5-camera-cable": "标准转迷你摄像头线缆",
  "rdk-camera-ribbon-22": "22 针摄像头排线",
  "rdk-camera-ribbon-24": "24 针摄像头排线",
  "usb-c-lead": "自带 USB-C 线缆",
  "rdk-x5-poe-mount": "PoE 排针直插",
  "bus-servo-cable": "3 针总线舵机线缆",
  "dc-power-supply-12v-lead": "自带 DC 线缆",
  "rdk-s100-camera-board-mount": "摄像头扩展板直插",
  "seeed-mini-fakra-4in1-cable": "Seeed Mini-Fakra 4 合 1 线缆",
  "micro-hdmi-to-hdmi-cable": "Micro HDMI 转 HDMI 线缆",
  "micro-hdmi-cable": "Micro HDMI 转 Micro HDMI 线缆",
};

/** A cable type's name: its catalog name in English (a test-only type keeps its name in Chinese too). */
export function cableTypeName(lang: Lang, id: string): string {
  const name = cableTypeById(id)?.name ?? id;
  return lang === "zh" ? (CABLE_TYPES_ZH[id] ?? name) : name;
}

// Pin labels stay as printed, but some carry notes Vizio added: the header
// position ("GP0 (pin 1)"), a pin a switch leaves unconnected ("(pin 5,
// off)"), the MCU header position ("(MCU 11)"), the socket or plug a line
// belongs to ("DC jack +", "Servo 1 G", "Bus 2 Vcc") and a servo's lead
// ("Signal"). Chinese rewrites only those notes; the printed part is never
// touched. Display only: anything that sorts or compares labels, or sizes a
// part box, keeps the raw label.
const PIN_NOTES_ZH: [RegExp, string][] = [
  [/ \(pin (\d+)\)$/, "（$1 脚）"],
  [/ \(pin (\d+), off\)$/, "（$1 脚，关）"],
  [/ \(MCU (\d+)\)$/, "（MCU $1 脚）"],
  [/^DC jack(?= )/, "DC 插座"],
  [/^DC plug(?= )/, "DC 插头"],
  [/^Servo (\d+)(?= )/, "舵机 $1"],
  [/^Bus (\d+)(?= )/, "总线 $1"],
  [/^Signal$/, "信号"],
];

/** A pin label as the maker reads it: the label itself in English, Vizio's own notes in Chinese. */
export function pinLabelText(lang: Lang, label: string): string {
  if (lang !== "zh") return label;
  return PIN_NOTES_ZH.reduce((s, [re, to]) => s.replace(re, to), label);
}
