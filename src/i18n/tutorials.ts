// Step copy for the data-driven tutorials, per language. Part names and pin
// labels come in through the helpers (`name(key)`, `label(key, pin)`), never
// retyped. The buttons the Chinese copy names are read from the Chinese
// interface's own labels. Terms follow GLOSSARY.md.

import { cn } from "./checks/shared";
import type { TutorialId } from "../tutorial/defs";
import type { Lang } from "./lang";
import { UI } from "./ui";

export type TextArgs = {
  /** The catalog name of a key's part type. */
  name(key: string): string;
  /** A key's pin label, in the chosen language. */
  label(key: string, pin: string): string;
};
export type StepText = {
  title: string;
  body(a: TextArgs): string;
  /** Wire steps: the same, worded for a finger. */
  touch?(a: TextArgs): string;
  /** Add steps: the same, when the parts library is on screen. */
  library?(a: TextArgs): string;
  /** A step that holds on a warning: what is open when no warning says so. */
  missing?(a: TextArgs): string;
};
export type TutorialText = {
  steps: Record<string, StepText>;
  done: { title: string; body(a: TextArgs): string };
};
export type TutorialTextId = Exclude<TutorialId, "first-wiring">;

const q = (label: string) => `“${label}”`;
const BTN = { parts: q(UI.zh.topBar.parts), pinTable: UI.zh.panel.pinTable, share: q(UI.zh.topBar.share), designs: q(UI.zh.topBar.designs), export: q(UI.zh.exportMenu.export) };

const driveMotorEn: TutorialText = {
  steps: {
    parts: {
      title: "Add the board and the battery",
      body: (a) => `Open Parts and add an ${a.name("board")} and a ${a.name("battery")}. The board is the brain; the battery pack will power the motor.`,
      library: (a) => `Add an ${a.name("board")} and a ${a.name("battery")} from the parts library. The board is the brain; the battery pack will power the motor.`,
    },
    driver: {
      title: "Add the driver and the motor",
      body: (a) => `Add the ${a.name("driver")} and the ${a.name("motor")}. A board pin can't run a motor itself, so the driver sits between them.`,
      library: (a) => `Add the ${a.name("driver")} and the ${a.name("motor")} from the parts library. A board pin can't run a motor itself, so the driver sits between them.`,
    },
    power: {
      title: "Power the driver from the battery",
      body: (a) =>
        `Motor power comes from the battery pack, not the board. Wire the ${a.name("battery")}'s ${a.label("battery", "plus")} to the ${a.name("driver")}'s ${a.label("driver", "vs")}, and its ${a.label("battery", "minus")} to the driver's ${a.label("driver", "gnd")}.`,
      touch: (a) =>
        `Motor power comes from the battery pack, not the board. Tap the ${a.name("battery")}'s ${a.label("battery", "plus")}, then the ${a.name("driver")}'s ${a.label("driver", "vs")}. Then tap ${a.label("battery", "minus")}, then ${a.label("driver", "gnd")}.`,
    },
    motor: {
      title: "Wire the motor",
      body: (a) =>
        `The motor goes on the driver's outputs, never on a board pin. Wire the ${a.name("motor")}'s ${a.label("motor", "m1")} to ${a.label("driver", "out1")} and its ${a.label("motor", "m2")} to ${a.label("driver", "out2")}.`,
      touch: (a) =>
        `The motor goes on the driver's outputs, never on a board pin. Tap the ${a.name("motor")}'s ${a.label("motor", "m1")}, then ${a.label("driver", "out1")}. Then tap ${a.label("motor", "m2")}, then ${a.label("driver", "out2")}.`,
    },
    inputs: {
      title: "Control wires",
      body: (a) =>
        `The board tells the driver what to do. Wire ${a.label("driver", "in1")} to ${a.label("board", "d7")}, ${a.label("driver", "in2")} to ${a.label("board", "d8")}, ${a.label("driver", "in3")} to ${a.label("board", "d4")} and ${a.label("driver", "in4")} to ${a.label("board", "d5")}. The second channel has no motor yet, but its inputs still get pins so it can't switch on by itself.`,
      touch: (a) =>
        `The board tells the driver what to do. Tap ${a.label("driver", "in1")}, then ${a.label("board", "d7")}. Then ${a.label("driver", "in2")}, then ${a.label("board", "d8")}. Then ${a.label("driver", "in3")}, then ${a.label("board", "d4")}. Then ${a.label("driver", "in4")}, then ${a.label("board", "d5")}. The second channel has no motor yet, but its inputs still get pins so it can't switch on by itself.`,
    },
    ground: {
      title: "Read the warning",
      body: () => "",
      missing: (a) => `The ${a.name("driver")}'s ${a.label("driver", "gnd")} and the ${a.name("board")}'s ground must be joined.`,
    },
    pins: {
      title: "The pin table",
      body: () => "No warnings. The Pin table lists every wire to follow at the bench, including the motor's power from the battery.",
    },
  },
  done: {
    title: "That's it",
    body: () => "Next: Export a parts list, Share a read-only link, or open the example car from Designs.",
  },
};

const driveMotorZh: TutorialText = {
  steps: {
    parts: {
      title: "添加主板和电池",
      body: (a) => cn`打开${BTN.parts}，添加一块${a.name("board")}和一个${a.name("battery")}。主板是大脑，电池组给电机供电。`,
      library: (a) => cn`从元件库添加一块${a.name("board")}和一个${a.name("battery")}。主板是大脑，电池组给电机供电。`,
    },
    driver: {
      title: "添加驱动板和电机",
      body: (a) => cn`添加${a.name("driver")}和${a.name("motor")}。主板的引脚自己带不动电机，所以中间要有驱动板。`,
      library: (a) => cn`从元件库添加${a.name("driver")}和${a.name("motor")}。主板的引脚自己带不动电机，所以中间要有驱动板。`,
    },
    power: {
      title: "用电池给驱动板供电",
      body: (a) =>
        cn`电机的电来自电池组，不是主板。把${a.name("battery")}的${a.label("battery", "plus")}连接到${a.name("driver")}的${a.label("driver", "vs")}，再把${a.label("battery", "minus")}连接到${a.label("driver", "gnd")}。`,
      touch: (a) =>
        cn`电机的电来自电池组，不是主板。先点按${a.name("battery")}的${a.label("battery", "plus")}，再点按${a.name("driver")}的${a.label("driver", "vs")}。然后点按${a.label("battery", "minus")}，再点按${a.label("driver", "gnd")}。`,
    },
    motor: {
      title: "连接电机",
      body: (a) =>
        cn`电机要接在驱动板的输出端，绝不能接在主板引脚上。把${a.name("motor")}的${a.label("motor", "m1")}连接到${a.label("driver", "out1")}，把${a.label("motor", "m2")}连接到${a.label("driver", "out2")}。`,
      touch: (a) =>
        cn`电机要接在驱动板的输出端，绝不能接在主板引脚上。先点按${a.name("motor")}的${a.label("motor", "m1")}，再点按${a.label("driver", "out1")}。然后点按${a.label("motor", "m2")}，再点按${a.label("driver", "out2")}。`,
    },
    inputs: {
      title: "控制导线",
      body: (a) =>
        cn`主板通过这几根线告诉驱动板怎么做。把${a.label("driver", "in1")}连接到${a.label("board", "d7")}，${a.label("driver", "in2")}连接到${a.label("board", "d8")}，${a.label("driver", "in3")}连接到${a.label("board", "d4")}，${a.label("driver", "in4")}连接到${a.label("board", "d5")}。第二个通道还没有电机，但它的输入也要接上引脚，这样它才不会自己开启。`,
      touch: (a) =>
        cn`主板通过这几根线告诉驱动板怎么做。先点按${a.label("driver", "in1")}，再点按${a.label("board", "d7")}。接着点按${a.label("driver", "in2")}，再点按${a.label("board", "d8")}。接着点按${a.label("driver", "in3")}，再点按${a.label("board", "d4")}。接着点按${a.label("driver", "in4")}，再点按${a.label("board", "d5")}。第二个通道还没有电机，但它的输入也要接上引脚，这样它才不会自己开启。`,
    },
    ground: {
      title: "阅读警告",
      body: () => "",
      missing: (a) => cn`${a.name("driver")}的${a.label("driver", "gnd")}和${a.name("board")}的 GND（地）必须连在一起。`,
    },
    pins: {
      title: BTN.pinTable,
      body: () => `没有警告了。${BTN.pinTable}列出了在工作台上要照着连接的每条导线，包括电池给电机供电的那几条。`,
    },
  },
  done: {
    title: "完成了",
    body: () => `接下来：用${BTN.export}导出元件清单，用${BTN.share}生成只读链接，或在${BTN.designs}里打开示例小车。`,
  },
};

export const tutorialTexts: Partial<Record<TutorialTextId, Record<Lang, TutorialText>>> = {
  "drive-motor": { en: driveMotorEn, zh: driveMotorZh },
};
