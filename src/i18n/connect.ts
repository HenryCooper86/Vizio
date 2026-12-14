// Text for "Connect it for me" (R180): the button on a placed part's card, the
// preview of the wires it would add, and what it leaves to the maker.

import type { Lang } from "./lang";

/** The voltages a power pin takes, where the part's data gives them. */
export type TakesVolts = { min?: number; max?: number };

const num = (v: number) => `${Math.round(v * 10) / 10}`;
const voltsEn = (v: TakesVolts | null) =>
  !v || (v.min === undefined && v.max === undefined)
    ? null
    : v.min !== undefined && v.max !== undefined
      ? `${num(v.min)}–${num(v.max)} V`
      : v.min !== undefined
        ? `at least ${num(v.min)} V`
        : `at most ${num(v.max!)} V`;
const voltsZh = (v: TakesVolts | null) =>
  !v || (v.min === undefined && v.max === undefined)
    ? null
    : v.min !== undefined && v.max !== undefined
      ? `${num(v.min)}–${num(v.max)} V`
      : v.min !== undefined
        ? `至少 ${num(v.min)} V`
        : `最多 ${num(v.max!)} V`;

export type ConnectMessages = {
  button: string;
  /** Under the button: what pressing it does. */
  help: string;
  /** "Vizio would add these 4 wires:" */
  heading(n: number): string;
  /** "VCC → Arduino Uno R3 · 5V" */
  wire(from: string, to: string): string;
  /** A wire that is not on the part: it joins a supply's ground to the board's. */
  bridge(from: string, to: string): string;
  checked: string;
  leftHeading: string;
  /** Why a pin is left, by reason; `turnedDown` gives the check's own words. */
  left: {
    check(pin: string, what: string, fix: string): string;
    noSupply(pin: string, takes: TakesVolts | null): string;
    loadSupply(pin: string, takes: TakesVolts | null): string;
    noDriver(pins: string): string;
    noPin(pin: string): string;
    yours(pin: string): string;
  };
  /** "Not wired, because the part works without them: VRx, VRy, SW." */
  optional(pins: string[]): string;
  stillHeading: string;
  /** The box that adds the parts the wiring needs: "Also add what it needs: Logic level shifter (4-channel)". */
  alsoAdd(parts: string[]): string;
  /** A part with the settings the plan chose for it: "4×AA battery pack (Rechargeable NiMH)". */
  withSettings(part: string, settings: string[]): string;
  apply(n: number, parts: number): string;
  cancel: string;
  /** Said after the wires are added. */
  done(n: number, parts: number): string;
  nothing: string;
  whichBoard: string;
  refused: Record<"no-part" | "board" | "supply" | "cables" | "between" | "no-board" | "which-board" | "done", string>;
};

/** "7–12 V", "5 V", or nothing when the pin gives no range: the phrase the left-pin lines use. */
export const voltsText = (lang: Lang, takes: TakesVolts | null) => (lang === "zh" ? voltsZh(takes) : voltsEn(takes));

const en: ConnectMessages = {
  button: "Connect it for me",
  help: "Vizio picks pins the checks accept. You see the wires before anything changes.",
  heading: (n) => (n === 1 ? "Vizio would add this wire:" : `Vizio would add these ${n} wires:`),
  wire: (from, to) => `${from} → ${to}`,
  bridge: (from, to) => `${from} → ${to} (joins the two grounds)`,
  checked: "Each wire was tried against all twelve checks. Check the pins against your board before you power it.",
  leftHeading: "Left for you:",
  left: {
    check: (pin, what, fix) => `${pin}: ${what} ${fix}`,
    noSupply: (pin, takes) => {
      const volts = voltsEn(takes);
      return volts ? `${pin}: nothing in this design gives the ${volts} it takes. Add a supply, then press the button again.` : `${pin}: nothing in this design can power it. Add a supply, then press the button again.`;
    },
    loadSupply: (pin, takes) => {
      const volts = voltsEn(takes);
      return volts
        ? `${pin}: this is the supply for the motors, so it needs a battery or power supply that gives ${volts}, not a board pin. Add one, then press the button again.`
        : `${pin}: this is the supply for the motors, so it needs a battery or power supply, not a board pin. Add one, then press the button again.`;
    },
    noDriver: (pins) => `${pins}: a motor runs from a motor driver's outputs, and no driver here has a free channel for it. Add a driver, then press the button again.`,
    noPin: (pin) => `${pin}: the board has no free pin that can do what this pin needs.`,
    yours: (pin) => `${pin}: where this goes depends on your design, so it is yours to wire.`,
  },
  optional: (pins) => `Not wired, because the part works without ${pins.length === 1 ? "it" : "them"}: ${pins.join(", ")}.`,
  stillHeading: "With these wires in, the checks still say:",
  alsoAdd: (parts) => `Also add what it needs: ${parts.join(", ")}`,
  withSettings: (part, settings) => `${part} (${settings.join(", ")})`,
  apply: (n, parts) => (parts ? `Add ${parts === 1 ? "the part" : `the ${parts} parts`} and ${n} wires` : n === 1 ? "Add this wire" : `Add these ${n} wires`),
  cancel: "Cancel",
  done: (n, parts) =>
    parts
      ? `Added ${parts === 1 ? "1 part" : `${parts} parts`} and ${n} wires. Undo takes them all back at once.`
      : n === 1
        ? "Added 1 wire. Undo takes it back."
        : `Added ${n} wires. Undo takes them all back at once.`,
  nothing: "Vizio found no wire it could add that the checks accept.",
  whichBoard: "Connect it to",
  refused: {
    "no-part": "This part is no longer in the design.",
    board: "A board is what other parts connect to. Select the part you want wired to it.",
    supply: "What a battery or supply feeds is yours to choose. Select the part that needs power instead.",
    cables: "This part connects with a cable: drag from one of its sockets to the socket it plugs into.",
    between: "A level shifter sits between two parts, and which side is which depends on them, so it is yours to wire.",
    "no-board": "Add a board first: this part's signal pins need one to connect to.",
    "which-board": "This design has more than one board. Choose the one to connect it to.",
    done: "Nothing is missing: every pin this part needs is wired.",
  },
};

const zh: ConnectMessages = {
  button: "帮我连接",
  help: "Vizio 会挑选能通过检查的引脚。先给你看要加的导线，确认后才会改动设计。",
  heading: (n) => `Vizio 会添加这 ${n} 条导线：`,
  wire: (from, to) => `${from} → ${to}`,
  bridge: (from, to) => `${from} → ${to}（把两边的 GND（地）连在一起）`,
  checked: "每条导线都用全部十二项检查试过。通电前，请对照你的主板核对引脚。",
  leftHeading: "留给你来接：",
  left: {
    check: (pin, what, fix) => `${pin}：${what}${fix}`,
    noSupply: (pin, takes) => {
      const volts = voltsZh(takes);
      return volts ? `${pin}：这个设计里没有能提供 ${volts} 的电源。添加一个电源，再按一次按钮。` : `${pin}：这个设计里没有能给它供电的电源。添加一个电源，再按一次按钮。`;
    },
    loadSupply: (pin, takes) => {
      const volts = voltsZh(takes);
      return volts
        ? `${pin}：这是给电机供电的引脚，需要一个能提供 ${volts} 的电池或电源，不能接主板引脚。添加一个，再按一次按钮。`
        : `${pin}：这是给电机供电的引脚，需要电池或电源，不能接主板引脚。添加一个，再按一次按钮。`;
    },
    noDriver: (pins) => `${pins}：电机要接在电机驱动板的输出上，这里没有驱动板还有空闲的通道。添加一块驱动板，再按一次按钮。`,
    noPin: (pin) => `${pin}：主板上没有能满足这个引脚要求的空闲引脚。`,
    yours: (pin) => `${pin}：它接到哪里取决于你的设计，请自己连接。`,
  },
  optional: (pins) => `没有连接，因为元件不接它们也能工作：${pins.join("、")}。`,
  stillHeading: "加上这些导线后，检查还会提示：",
  alsoAdd: (parts) => `同时添加它需要的元件：${parts.join("、")}`,
  withSettings: (part, settings) => `${part}（${settings.join("，")}）`,
  apply: (n, parts) => (parts ? `添加 ${parts} 个元件和 ${n} 条导线` : `添加这 ${n} 条导线`),
  cancel: "取消",
  done: (n, parts) => (parts ? `已添加 ${parts} 个元件和 ${n} 条导线。撤销一次就能全部收回。` : `已添加 ${n} 条导线。撤销一次就能全部收回。`),
  nothing: "Vizio 没有找到能通过检查的导线。",
  whichBoard: "连接到",
  refused: {
    "no-part": "这个元件已经不在设计里了。",
    board: "主板是其他元件要连接的对象。请选中要连到它上面的元件。",
    supply: "电池或电源给谁供电由你决定。请选中需要供电的元件。",
    cables: "这个元件用线缆连接：从它的接口拖到要插入的接口。",
    between: "电平转换器接在两个元件之间，哪一侧接谁取决于它们，请自己连接。",
    "no-board": "请先添加一块主板：这个元件的信号引脚需要连到主板上。",
    "which-board": "这个设计里有不止一块主板。请选择要连接的那一块。",
    done: "没有缺少的连接：这个元件需要的引脚都已接好。",
  },
};

export const CONNECT: Record<Lang, ConnectMessages> = { en, zh };
