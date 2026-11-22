// The words for the maker's own parts: the "Your parts" group in the parts
// library, the form that makes and edits one, and the note on its card
// (rulings R151). The part's own name, labels and description are the
// maker's and come in as parameters, never translated.

import type { CustomPinKind, InputNeed, OutputNeed } from "../parts/custom";
import type { Lang } from "./lang";

export interface CustomPartMessages {
  library: {
    group: string;
    make: string;
    /** Under the group when the maker has none yet. */
    hint: string;
    edit(name: string): string;
    /** A part the open design carries that isn't in this device's library. */
    inDesignOnly: string;
  };
  card: {
    /** Says plainly where the figures came from. */
    note: string;
    edit: string;
  };
  form: {
    titleNew: string;
    titleEdit: string;
    close: string;
    intro: string;
    /** Editing a part the open design uses. */
    editNote: string;
    name: string;
    category: string;
    description: string;
    makesPower: string;
    makesPowerHelp: string;
    pins: string;
    pinsHelp: string;
    pin(n: number): string;
    label: string;
    labelHelp: string;
    kind: string;
    kinds: Record<CustomPinKind, string>;
    required: string;
    minV: string;
    maxV: string;
    drawPeak: string;
    drawTypical: string;
    volts: string;
    giveMa: string;
    from: string;
    fromNone: string;
    level: string;
    levelUnknown: string;
    levelFollows(label: string): string;
    levelFixed: string;
    levelV: string;
    tolerant5V: string;
    needs: string;
    needsAny: string;
    inputNeeds: Record<InputNeed, string>;
    outputNeeds: Record<OutputNeed, string>;
    stall: string;
    running: string;
    addPin: string;
    removePin(n: number): string;
    moveUp(n: number): string;
    moveDown(n: number): string;
    save: string;
    cancel: string;
    delete: string;
    confirmDelete(name: string): string;
    confirm: string;
    keep: string;
    /** Announced when Save finds fields to fix. */
    fixFields(n: number): string;
  };
  errors: {
    name: string;
    label: string;
    labelTaken: string;
    tooLong(max: number): string;
    chars: string;
    number(min: number, max: number, unit: string): string;
    level(max: number): string;
    belowMin: string;
    followsGone: string;
    noPowerOut: string;
    noPins: string;
    maxPins(max: number): string;
  };
}

const EN: CustomPartMessages = {
  library: {
    group: "Your parts",
    make: "Make your own part",
    hint: "A module Vizio doesn't have? Describe its pins and use it like any part. It's saved on this device.",
    edit: (name) => `Edit ${name}`,
    inDesignOnly: "In this design only",
  },
  card: {
    note: "Your own part: its figures were entered by hand, not taken from a datasheet.",
    edit: "Edit part",
  },
  form: {
    titleNew: "Make your own part",
    titleEdit: "Edit your part",
    close: "Close",
    intro:
      "Describe the module as its maker documents it. Leave a figure blank when you don't know it: Vizio then has nothing to check it against. The part is saved on this device, and each design that uses it keeps a copy, so a share link or backup opens anywhere.",
    editNote: "Saving also updates the open design. Designs saved elsewhere keep the copy they have.",
    name: "Name",
    category: "Kind of part",
    description: "Description (optional)",
    makesPower: "It makes its own power",
    makesPowerHelp: "A battery or a plug-in supply: its power out pins give power without being fed.",
    pins: "Pins",
    pinsHelp: "In the order they are printed on the module.",
    pin: (n) => `Pin ${n}`,
    label: "Label",
    labelHelp: "As printed, such as VCC or SDA.",
    kind: "Kind",
    kinds: {
      ground: "Ground (GND)",
      "power-in": "Power in",
      "power-out": "Power out",
      "signal-in": "Signal in (the board drives it)",
      "signal-out": "Signal out (the board reads it)",
      motor: "Motor terminal",
      "motor-out": "Driver output (to a motor)",
    },
    required: "Must be wired for the part to work",
    minV: "Lowest voltage (V)",
    maxV: "Highest voltage (V)",
    drawPeak: "Most current it draws (mA)",
    drawTypical: "Usual current (mA)",
    volts: "Voltage (V)",
    giveMa: "Most current it can give (mA)",
    from: "Its current comes from",
    fromNone: "Not known",
    level: "Logic level",
    levelUnknown: "Not known",
    levelFollows: (label) => `Same as ${label}`,
    levelFixed: "A fixed voltage",
    levelV: "Logic level (V)",
    tolerant5V: "Takes 5 V signals",
    needs: "Board pin it needs",
    needsAny: "Any pin",
    inputNeeds: {
      pwm: "PWM",
      "i2c-sda": "I²C SDA",
      "i2c-scl": "I²C SCL",
      serial: "Serial TX (the board sends)",
      "spi-mosi": "SPI MOSI",
      "spi-sck": "SPI SCK",
    },
    outputNeeds: {
      analog: "Analog input (a voltage to measure)",
      serial: "Serial RX (the board receives)",
      "spi-miso": "SPI MISO",
    },
    stall: "Stall current (mA)",
    running: "Running current (mA)",
    addPin: "Add pin",
    removePin: (n) => `Remove pin ${n}`,
    moveUp: (n) => `Move pin ${n} up`,
    moveDown: (n) => `Move pin ${n} down`,
    save: "Save part",
    cancel: "Cancel",
    delete: "Delete part",
    confirmDelete: (name) =>
      `Delete ${name} from your parts? Designs that use it keep their own copy and still open, here and anywhere else; you just can't add it from the library any more.`,
    confirm: "Delete",
    keep: "Keep it",
    fixFields: (n) => (n === 1 ? "Fix the field marked below." : `Fix the ${n} fields marked below.`),
  },
  errors: {
    name: "Enter a name.",
    label: "Enter a label.",
    labelTaken: "Another pin has this label.",
    tooLong: (max) => `At most ${max} characters.`,
    chars: "Use letters, numbers and symbols only.",
    number: (min, max, unit) => `Enter a number from ${min} to ${max} ${unit}, or leave it blank.`,
    level: (max) => `Enter a voltage above 0 and up to ${max} V.`,
    belowMin: "The highest voltage can't be below the lowest.",
    followsGone: "Pick a power in pin of this part.",
    noPowerOut: "Add a power out pin, or untick this.",
    noPins: "Add at least one pin.",
    maxPins: (max) => `A part can have up to ${max} pins.`,
  },
};

const ZH: CustomPartMessages = {
  library: {
    group: "我的元件",
    make: "新建自制元件",
    hint: "Vizio 里没有你的模块？描述它的引脚，就能像其他元件一样使用。它会保存在这台设备上。",
    edit: (name) => `编辑 ${name}`,
    inDesignOnly: "仅在这个设计中",
  },
  card: {
    note: "这是你的自制元件：它的数值是手动填写的，不是取自数据手册。",
    edit: "编辑元件",
  },
  form: {
    titleNew: "新建自制元件",
    titleEdit: "编辑自制元件",
    close: "关闭",
    intro:
      "按模块厂家资料里写的来描述它。不知道的数值请留空：Vizio 就不会用它来检查。元件保存在这台设备上，每个用到它的设计都会带上一份副本，所以分享链接和备份在哪里都能打开。",
    editNote: "保存时也会更新当前打开的设计。保存在别处的设计保留各自的副本。",
    name: "名称",
    category: "元件类别",
    description: "说明（可选）",
    makesPower: "它自己提供电源",
    makesPowerHelp: "例如电池或插电的电源：不用给它供电，它的电源输出引脚就有电。",
    pins: "引脚",
    pinsHelp: "按模块上印的顺序填写。",
    pin: (n) => `引脚 ${n}`,
    label: "标签",
    labelHelp: "按印刷的写，例如 VCC 或 SDA。",
    kind: "类型",
    kinds: {
      ground: "GND（地）",
      "power-in": "电源输入",
      "power-out": "电源输出",
      "signal-in": "信号输入（由主板驱动）",
      "signal-out": "信号输出（由主板读取）",
      motor: "电机接线端",
      "motor-out": "驱动输出（接电机）",
    },
    required: "必须连接，元件才能工作",
    minV: "最低电压（V）",
    maxV: "最高电压（V）",
    drawPeak: "最大电流（mA）",
    drawTypical: "通常电流（mA）",
    volts: "电压（V）",
    giveMa: "最多能提供的电流（mA）",
    from: "电流来自",
    fromNone: "不清楚",
    level: "逻辑电平",
    levelUnknown: "不清楚",
    levelFollows: (label) => `与 ${label} 相同`,
    levelFixed: "固定电压",
    levelV: "逻辑电平（V）",
    tolerant5V: "耐受 5 V",
    needs: "需要的主板引脚",
    needsAny: "任意引脚",
    inputNeeds: {
      pwm: "PWM",
      "i2c-sda": "I²C SDA",
      "i2c-scl": "I²C SCL",
      serial: "串口 TX（主板发送）",
      "spi-mosi": "SPI MOSI",
      "spi-sck": "SPI SCK",
    },
    outputNeeds: {
      analog: "模拟输入（测量电压）",
      serial: "串口 RX（主板接收）",
      "spi-miso": "SPI MISO",
    },
    stall: "堵转电流（mA）",
    running: "运行电流（mA）",
    addPin: "添加引脚",
    removePin: (n) => `删除引脚 ${n}`,
    moveUp: (n) => `上移引脚 ${n}`,
    moveDown: (n) => `下移引脚 ${n}`,
    save: "保存元件",
    cancel: "取消",
    delete: "删除元件",
    confirmDelete: (name) =>
      `从我的元件中删除 ${name}？用到它的设计保留各自的副本，在这里和别处都仍能打开；只是不能再从元件库添加它。`,
    confirm: "删除",
    keep: "保留",
    fixFields: (n) => (n === 1 ? "请修正下面标出的一处。" : `请修正下面标出的 ${n} 处。`),
  },
  errors: {
    name: "请输入名称。",
    label: "请输入标签。",
    labelTaken: "另一个引脚已用了这个标签。",
    tooLong: (max) => `最多 ${max} 个字符。`,
    chars: "只能使用字母、数字和符号。",
    number: (min, max, unit) => `请输入 ${min} 到 ${max} ${unit} 之间的数字，或留空。`,
    level: (max) => `请输入大于 0、不超过 ${max} V 的电压。`,
    belowMin: "最高电压不能低于最低电压。",
    followsGone: "请选择这个元件的一个电源输入引脚。",
    noPowerOut: "请添加一个电源输出引脚，或取消勾选。",
    noPins: "请至少添加一个引脚。",
    maxPins: (max) => `一个元件最多 ${max} 个引脚。`,
  },
};

export const CUSTOM_PARTS: Record<Lang, CustomPartMessages> = { en: EN, zh: ZH };
