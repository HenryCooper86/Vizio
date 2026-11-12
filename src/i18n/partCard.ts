// The words for what a part's card and the own-part form gained in the
// studio round (rulings R153): a part's note and colour, its list of pins,
// the form that wires two pins without drawing, an editable copy of a
// catalog part, and the own-parts file. Part names and pin labels come in as
// parameters and are never translated.

import type { PartAccent } from "../parts/accents";
import type { CustomPinSide } from "../parts/custom";
import type { Lang } from "./lang";

export interface PartCardMessages {
  accents: Record<PartAccent, string>;
  card: {
    note: string;
    notePlaceholder: string;
    colour: string;
    /** The choice that gives the part its kind's colour back. */
    colourAuto: string;
    /** A hobby servo's joint of the 3D arm (R161): the field, the choice for none, a joint's choice ("2 Shoulder lift") and the line under it. */
    joint: string;
    jointNone: string;
    jointOption(n: number, name: string): string;
    jointHelp: string;
    /** The summary of the pins list: "Pins (12)". */
    pins(n: number): string;
    pinFree: string;
    /** "wired to L298N motor driver · IN1". */
    pinTo(other: string): string;
    /** "3 wires". */
    pinWires(n: number): string;
    selectPin(label: string): string;
    connect: string;
    connectTitle: string;
    connectFrom: string;
    connectToPart: string;
    connectToPin: string;
    connectPick: string;
    connectAdd: string;
    connectCancel: string;
    /** No other part has a pin to wire to. */
    connectNoParts: string;
    connectDone(from: string, to: string): string;
    connectSame: string;
    copyAsOwn: string;
    copyAsOwnHelp: string;
    /** The new part's name: "HC-SR04 ultrasonic sensor (my copy)". */
    copyName(name: string): string;
  };
  form: {
    look: string;
    colour: string;
    colourAuto: string;
    icon: string;
    iconDefault: string;
    iconChoice(n: number): string;
    side: string;
    sides: Record<CustomPinSide | "auto", string>;
    preview: string;
    previewHelp: string;
    /** Above the form when it opened on a copy of a catalog part. */
    copyNote(name: string): string;
  };
  file: {
    export: string;
    import: string;
    /** The no-match button: make a part named what was typed. */
    makeNamed(name: string): string;
    exported(n: number): string;
    imported(added: number, replaced: number, skipped: number): string;
    notParts: string;
    tooBig: string;
    full(max: number): string;
    nothing: string;
  };
}

const EN: PartCardMessages = {
  accents: {
    blue: "Blue",
    cyan: "Cyan",
    teal: "Teal",
    green: "Green",
    lime: "Lime",
    amber: "Amber",
    orange: "Orange",
    red: "Red",
    pink: "Pink",
    violet: "Violet",
    slate: "Slate",
  },
  card: {
    note: "Note",
    notePlaceholder: "What it's for, where it sits on the robot…",
    colour: "Colour",
    colourAuto: "Its kind's colour",
    joint: "3D joint",
    jointNone: "Not part of the 3D arm",
    jointOption: (n, name) => `${n} ${name}`,
    jointHelp: "The 3D tab's arm moves this joint as the servo turns: 90° is the joint's middle.",
    pins: (n) => `Pins (${n})`,
    pinFree: "free",
    pinTo: (other) => `wired to ${other}`,
    pinWires: (n) => `${n} wires`,
    selectPin: (label) => `Select pin ${label}`,
    connect: "Connect a pin",
    connectTitle: "Connect a pin",
    connectFrom: "This part's pin",
    connectToPart: "To part",
    connectToPin: "To pin",
    connectPick: "Choose…",
    connectAdd: "Add wire",
    connectCancel: "Cancel",
    connectNoParts: "Add another part first: there is nothing to wire this one to yet.",
    connectDone: (from, to) => `Wired ${from} to ${to}.`,
    connectSame: "Those two pins are already wired together.",
    copyAsOwn: "Make an editable copy",
    copyAsOwnHelp: "Opens this part in the own-part form, so you can change its pins and figures. The copy's figures are yours to check.",
    copyName: (name) => `${name} (my copy)`,
  },
  form: {
    look: "Look",
    colour: "Colour",
    colourAuto: "Its kind's colour",
    icon: "Icon",
    iconDefault: "Your-part icon",
    iconChoice: (n) => `Icon ${n}`,
    side: "Side of the box",
    sides: { auto: "Vizio chooses", left: "Left", right: "Right", top: "Top", bottom: "Bottom" },
    preview: "Preview",
    previewHelp: "How the part will look on the diagram. It updates once every field is valid.",
    copyNote: (name) => `This starts as a copy of ${name}. Nothing is saved until you press Save part, and the catalog part stays as it is.`,
  },
  file: {
    export: "Export your parts",
    import: "Import parts",
    makeNamed: (name) => `Make “${name}” as your own part`,
    exported: (n) => (n === 1 ? "Saved 1 part to a file." : `Saved ${n} parts to a file.`),
    imported: (added, replaced, skipped) =>
      `Imported: ${added} added, ${replaced} updated${skipped ? `, ${skipped} skipped because they were not valid parts` : ""}.`,
    notParts: "That file isn't a Vizio parts file.",
    tooBig: "That file is too large to be a Vizio parts file.",
    full: (max) => `Your parts are full (${max}). Delete one you don't use, then import again.`,
    nothing: "You have no parts of your own to export yet.",
  },
};

const ZH: PartCardMessages = {
  accents: {
    blue: "蓝色",
    cyan: "青色",
    teal: "蓝绿色",
    green: "绿色",
    lime: "黄绿色",
    amber: "琥珀色",
    orange: "橙色",
    red: "红色",
    pink: "粉色",
    violet: "紫色",
    slate: "灰蓝色",
  },
  card: {
    note: "备注",
    notePlaceholder: "它的用途、装在机器人的哪里……",
    colour: "颜色",
    colourAuto: "按类别的颜色",
    joint: "3D 关节",
    jointNone: "不属于 3D 机械臂",
    jointOption: (n, name) => `${n} ${name}`,
    jointHelp: "舵机转动时，3D 标签页里的机械臂会跟着转动这个关节：90° 对应关节的中间位置。",
    pins: (n) => `引脚（${n}）`,
    pinFree: "空闲",
    pinTo: (other) => `已连到 ${other}`,
    pinWires: (n) => `${n} 条导线`,
    selectPin: (label) => `选择引脚 ${label}`,
    connect: "连接引脚",
    connectTitle: "连接引脚",
    connectFrom: "这个元件的引脚",
    connectToPart: "连到元件",
    connectToPin: "连到引脚",
    connectPick: "请选择……",
    connectAdd: "添加导线",
    connectCancel: "取消",
    connectNoParts: "请先再添加一个元件：现在还没有可以连接的对象。",
    connectDone: (from, to) => `已把 ${from} 连到 ${to}。`,
    connectSame: "这两个引脚已经连在一起了。",
    copyAsOwn: "生成可编辑的副本",
    copyAsOwnHelp: "在自制元件表单中打开这个元件，你可以修改它的引脚和数值。副本的数值需要你自己核对。",
    copyName: (name) => `${name}（我的副本）`,
  },
  form: {
    look: "外观",
    colour: "颜色",
    colourAuto: "按类别的颜色",
    icon: "图标",
    iconDefault: "自制元件图标",
    iconChoice: (n) => `图标 ${n}`,
    side: "所在的边",
    sides: { auto: "由 Vizio 安排", left: "左边", right: "右边", top: "上边", bottom: "下边" },
    preview: "预览",
    previewHelp: "元件在接线图上的样子。所有字段都有效后才会更新。",
    copyNote: (name) => `这是 ${name} 的副本。按“保存元件”之前不会保存任何内容，元件库里的原元件保持不变。`,
  },
  file: {
    export: "导出我的元件",
    import: "导入元件",
    makeNamed: (name) => `把“${name}”新建为自制元件`,
    exported: (n) => `已把 ${n} 个元件保存到文件。`,
    imported: (added, replaced, skipped) => `已导入：新增 ${added} 个，更新 ${replaced} 个${skipped ? `，跳过 ${skipped} 个无效的元件` : ""}。`,
    notParts: "这不是 Vizio 的元件文件。",
    tooBig: "这个文件太大，不是 Vizio 的元件文件。",
    full: (max) => `我的元件已满（${max} 个）。请先删除不用的元件，再重新导入。`,
    nothing: "你还没有可导出的自制元件。",
  },
};

export const PART_CARD: Record<Lang, PartCardMessages> = { en: EN, zh: ZH };
