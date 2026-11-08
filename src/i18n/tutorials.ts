// Step copy for the data-driven tutorials, per language. Part names and pin
// labels come in through the helpers (`name(key)`, `label(key, pin)`), never
// retyped. The buttons the Chinese copy names are read from the Chinese
// interface's own labels. Terms follow GLOSSARY.md.

import { article, cn } from "./checks/shared";
import type { TutorialId } from "../tutorial/defs";
import type { Lang } from "./lang";
import { partText } from "./partText";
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
  /** Wire and setting steps: the same, worded for a finger. */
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
const BTN = { power: q(UI.zh.panel.power), usbSetting: q(partText("zh", "arduino-uno-r3").setting("usb").label), next: q(UI.zh.tutorial.next), parts: q(UI.zh.topBar.parts), pinTable: UI.zh.panel.pinTable, share: q(UI.zh.topBar.share), designs: q(UI.zh.topBar.designs), export: q(UI.zh.exportMenu.export) };

const driveMotorEn: TutorialText = {
  steps: {
    parts: {
      title: "Add the board and the battery",
      body: (a) => `Open Parts and add ${article(a.name("board"))} and ${article(a.name("battery"))}. The board is the brain; the battery pack will power the motor.`,
      library: (a) => `Add ${article(a.name("board"))} and ${article(a.name("battery"))} from the parts library. The board is the brain; the battery pack will power the motor.`,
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

const USB_EN = partText("en", "arduino-uno-r3").setting("usb").label;

const batteryBoardEn: TutorialText = {
  steps: {
    parts: {
      title: "Add the board and the battery",
      body: (a) => `Open Parts and add ${article(a.name("board"))} and ${article(a.name("battery"))}. The pack will run the board in place of USB.`,
      library: (a) => `Add ${article(a.name("board"))} and ${article(a.name("battery"))} from the parts library. The pack will run the board in place of USB.`,
    },
    wires: {
      title: "Wire the pack to VIN",
      body: (a) =>
        `Wire the ${a.name("battery")}'s ${a.label("battery", "plus")} to the ${a.name("board")}'s ${a.label("board", "vin")}, and its ${a.label("battery", "minus")} to a ground pin on the board. ${a.label("board", "vin")} feeds the board's own regulator, which takes about 7–12 V, and a 6×AA pack of alkaline cells gives about 9 V. The ${a.label("board", "5v")} pin would skip that regulator.`,
      touch: (a) =>
        `Tap the ${a.name("battery")}'s ${a.label("battery", "plus")}, then the ${a.name("board")}'s ${a.label("board", "vin")}. Then tap ${a.label("battery", "minus")}, then a ground pin on the board. ${a.label("board", "vin")} feeds the board's own regulator, which takes about 7–12 V, and a 6×AA pack of alkaline cells gives about 9 V. The ${a.label("board", "5v")} pin would skip that regulator.`,
    },
    usb: {
      title: "Turn off USB power",
      body: (a) => `Click the ${a.name("board")} to select it and turn off ${USB_EN} in its settings. Then the pack is what powers it, and the checks treat it that way.`,
      touch: (a) => `Tap the ${a.name("board")} to select it and turn off ${USB_EN} in its settings. Then the pack is what powers it, and the checks treat it that way.`,
    },
    power: {
      title: "Look at Power",
      body: () => "Look at Power. It shows what the pack has to supply and about how long it will last. Press Next when you've had a look.",
    },
  },
  done: {
    title: "That's it",
    body: () => "Next: Move a servo, which needs a pack of its own, or Drive a motor.",
  },
};

const batteryBoardZh: TutorialText = {
  steps: {
    parts: {
      title: "添加主板和电池",
      body: (a) => cn`打开${BTN.parts}，添加一块${a.name("board")}和一个${a.name("battery")}。电池组会代替 USB 给主板供电。`,
      library: (a) => cn`从元件库添加一块${a.name("board")}和一个${a.name("battery")}。电池组会代替 USB 给主板供电。`,
    },
    wires: {
      title: "把电池组连接到 VIN",
      body: (a) =>
        cn`把${a.name("battery")}的${a.label("battery", "plus")}连接到${a.name("board")}的${a.label("board", "vin")}，再把${a.label("battery", "minus")}连接到主板的 GND（地）引脚。${a.label("board", "vin")}接入主板自带的稳压器，它适合约 7–12 V 的电压，6×AA 碱性电池组约 9 V。${a.label("board", "5v")}引脚会绕过这个稳压器。`,
      touch: (a) =>
        cn`先点按${a.name("battery")}的${a.label("battery", "plus")}，再点按${a.name("board")}的${a.label("board", "vin")}。然后点按${a.label("battery", "minus")}，再点按主板的 GND（地）引脚。${a.label("board", "vin")}接入主板自带的稳压器，它适合约 7–12 V 的电压，6×AA 碱性电池组约 9 V。${a.label("board", "5v")}引脚会绕过这个稳压器。`,
    },
    usb: {
      title: "关掉 USB 供电",
      body: (a) => cn`点击${a.name("board")}选中它，在设置里关掉${BTN.usbSetting}。这样主板就由电池组供电，检查也会按这个来算。`,
      touch: (a) => cn`点按${a.name("board")}选中它，在设置里关掉${BTN.usbSetting}。这样主板就由电池组供电，检查也会按这个来算。`,
    },
    power: {
      title: UI.zh.panel.power,
      body: () => `看看${BTN.power}，它会显示电池组要供出多少电，以及大约能用多久。看完后按${BTN.next}。`,
    },
  },
  done: {
    title: "完成了",
    body: () => "接下来：试试“控制舵机”（它需要单独的电池组），或“驱动电机”。",
  },
};

const servoEn: TutorialText = {
  steps: {
    board: {
      title: "Add the board",
      body: (a) => `Open Parts and add ${article(a.name("board"))}. It will send the servo its signal.`,
      library: (a) => `Add ${article(a.name("board"))} from the parts library. It will send the servo its signal.`,
    },
    parts: {
      title: "Add the servo and its battery",
      body: (a) => `Add ${article(a.name("servo"))} and ${article(a.name("battery"))}. A servo can draw several hundred mA when it stalls, more than the board's 5V pin should supply, so it gets its own pack.`,
      library: (a) => `Add ${article(a.name("servo"))} and ${article(a.name("battery"))} from the parts library. A servo can draw several hundred mA when it stalls, more than the board's 5V pin should supply, so it gets its own pack.`,
    },
    signal: {
      title: "Wire the signal",
      body: (a) => `Wire the ${a.name("servo")}'s ${a.label("servo", "signal")} to the ${a.name("board")}'s ${a.label("board", "d9")}. Vizio's checks look for a PWM pin (marked ~) for a servo's signal, and ${a.label("board", "d9")} is one. (Arduino's Servo library can pulse other pins too, but a PWM pin is the safe choice.)`,
      touch: (a) => `Tap the ${a.name("servo")}'s ${a.label("servo", "signal")}, then the ${a.name("board")}'s ${a.label("board", "d9")}. Vizio's checks look for a PWM pin (marked ~) for a servo's signal, and ${a.label("board", "d9")} is one. (Arduino's Servo library can pulse other pins too, but a PWM pin is the safe choice.)`,
    },
    power: {
      title: "Power the servo from its pack",
      body: (a) => `Wire the ${a.name("servo")}'s ${a.label("servo", "vplus")} to the ${a.name("battery")}'s ${a.label("battery", "plus")}, and its ${a.label("battery", "minus")} to the servo's ${a.label("servo", "gnd")}. A 4×AA pack of alkaline cells gives about 6 V, the top of what the servo takes.`,
      touch: (a) => `Tap the ${a.name("servo")}'s ${a.label("servo", "vplus")}, then the ${a.name("battery")}'s ${a.label("battery", "plus")}. Then tap ${a.label("battery", "minus")}, then the servo's ${a.label("servo", "gnd")}. A 4×AA pack of alkaline cells gives about 6 V, the top of what the servo takes.`,
    },
    ground: {
      title: "Read the warning",
      body: () => "",
      missing: (a) => `The ${a.name("servo")}'s ${a.label("servo", "gnd")} and the ${a.name("board")}'s ground must be joined, so the signal has a common reference.`,
    },
    pins: {
      title: "The pin table",
      body: () => "No warnings. The Pin table lists every wire to follow at the bench, including the servo's own power from its pack.",
    },
  },
  done: {
    title: "That's it",
    body: () => "Next: Read an I²C sensor, Export a parts list, or Share a read-only link.",
  },
};

const servoZh: TutorialText = {
  steps: {
    board: {
      title: "添加主板",
      body: (a) => cn`打开${BTN.parts}，添加一块${a.name("board")}。它会给舵机发送信号。`,
      library: (a) => cn`从元件库添加一块${a.name("board")}。它会给舵机发送信号。`,
    },
    parts: {
      title: "添加舵机和它的电池",
      body: (a) => cn`添加一个${a.name("servo")}和一个${a.name("battery")}。舵机堵转时可能要几百 mA 的电流，超过主板 5V 引脚该提供的电流，所以它要有自己的电池组。`,
      library: (a) => cn`从元件库添加一个${a.name("servo")}和一个${a.name("battery")}。舵机堵转时可能要几百 mA 的电流，超过主板 5V 引脚该提供的电流，所以它要有自己的电池组。`,
    },
    signal: {
      title: "连接信号",
      body: (a) => cn`把${a.name("servo")}的${a.label("servo", "signal")}连接到${a.name("board")}的${a.label("board", "d9")}。Vizio 的检查要求舵机信号接在支持 PWM 的引脚（标有 ~）上，${a.label("board", "d9")}就是。（Arduino 的 Servo 库其实也能用其他数字引脚，但选 PWM 引脚最稳妥。）`,
      touch: (a) => cn`先点按${a.name("servo")}的${a.label("servo", "signal")}，再点按${a.name("board")}的${a.label("board", "d9")}。Vizio 的检查要求舵机信号接在支持 PWM 的引脚（标有 ~）上，${a.label("board", "d9")}就是。（Arduino 的 Servo 库其实也能用其他数字引脚，但选 PWM 引脚最稳妥。）`,
    },
    power: {
      title: "用它自己的电池组给舵机供电",
      body: (a) => cn`把${a.name("servo")}的${a.label("servo", "vplus")}连接到${a.name("battery")}的${a.label("battery", "plus")}，再把${a.label("battery", "minus")}连接到舵机的${a.label("servo", "gnd")}。4×AA 碱性电池组约 6 V，正好是舵机能接受的上限。`,
      touch: (a) => cn`先点按${a.name("servo")}的${a.label("servo", "vplus")}，再点按${a.name("battery")}的${a.label("battery", "plus")}。然后点按${a.label("battery", "minus")}，再点按舵机的${a.label("servo", "gnd")}。4×AA 碱性电池组约 6 V，正好是舵机能接受的上限。`,
    },
    ground: {
      title: "阅读警告",
      body: () => "",
      missing: (a) => cn`${a.name("servo")}的${a.label("servo", "gnd")}和${a.name("board")}的 GND（地）必须连在一起，信号才有共同的参考。`,
    },
    pins: {
      title: BTN.pinTable,
      body: () => `没有警告了。${BTN.pinTable}列出了在工作台上要照着连接的每条导线，包括舵机从它自己的电池组取电的那几条。`,
    },
  },
  done: {
    title: "完成了",
    body: () => `接下来：读取 I²C 传感器，用${BTN.export}导出元件清单，或用${BTN.share}生成只读链接。`,
  },
};

const i2cEn: TutorialText = {
  steps: {
    board: {
      title: "Add the board",
      body: (a) => `Open Parts and add ${article(a.name("board"))}. It will be the I²C controller.`,
      library: (a) => `Add ${article(a.name("board"))} from the parts library. It will be the I²C controller.`,
    },
    sensor: {
      title: "Add the sensor",
      body: (a) => `Add ${article(a.name("sensor"))}. It talks over I²C: two wires, one for data and one for the clock.`,
      library: (a) => `Add ${article(a.name("sensor"))} from the parts library. It talks over I²C: two wires, one for data and one for the clock.`,
    },
    power: {
      title: "Power the sensor",
      body: (a) => `Wire the ${a.name("sensor")}'s ${a.label("sensor", "vcc")} to the ${a.name("board")}'s ${a.label("board", "5v")}.`,
      touch: (a) => `Tap the ${a.name("sensor")}'s ${a.label("sensor", "vcc")}, then the ${a.name("board")}'s ${a.label("board", "5v")}.`,
    },
    bus: {
      title: "Wire the I²C pins",
      body: (a) => `I²C uses the board's fixed data and clock pins. On this board that is ${a.label("board", "a4")} (SDA) and ${a.label("board", "a5")} (SCL). Wire the ${a.name("sensor")}'s ${a.label("sensor", "sda")} to ${a.label("board", "a4")} and its ${a.label("sensor", "scl")} to ${a.label("board", "a5")}.`,
      touch: (a) => `I²C uses the board's fixed data and clock pins. On this board that is ${a.label("board", "a4")} (SDA) and ${a.label("board", "a5")} (SCL). Tap the ${a.name("sensor")}'s ${a.label("sensor", "sda")}, then ${a.label("board", "a4")}. Then tap ${a.label("sensor", "scl")}, then ${a.label("board", "a5")}.`,
    },
    ground: {
      title: "Read the warning",
      body: () => "",
      missing: (a) => `The ${a.name("sensor")}'s ${a.label("sensor", "gnd")} must be wired to the ${a.name("board")}'s ground.`,
    },
    pins: {
      title: "The pin table",
      body: () => "No warnings. The Pin table lists every wire to follow at the bench, including the two I²C lines.",
    },
  },
  done: {
    title: "That's it",
    body: () => "Next: Export a parts list, Share a read-only link, or open the example car from Designs.",
  },
};

const i2cZh: TutorialText = {
  steps: {
    board: {
      title: "添加主板",
      body: (a) => cn`打开${BTN.parts}，添加一块${a.name("board")}。它是 I²C 的主控。`,
      library: (a) => cn`从元件库添加一块${a.name("board")}。它是 I²C 的主控。`,
    },
    sensor: {
      title: "添加传感器",
      body: (a) => cn`添加一个${a.name("sensor")}。它通过 I²C 通信：两根线，一根传数据，一根传时钟。`,
      library: (a) => cn`从元件库添加一个${a.name("sensor")}。它通过 I²C 通信：两根线，一根传数据，一根传时钟。`,
    },
    power: {
      title: "给传感器供电",
      body: (a) => cn`把${a.name("sensor")}的${a.label("sensor", "vcc")}连接到${a.name("board")}的${a.label("board", "5v")}。`,
      touch: (a) => cn`先点按${a.name("sensor")}的${a.label("sensor", "vcc")}，再点按${a.name("board")}的${a.label("board", "5v")}。`,
    },
    bus: {
      title: "连接 I²C 引脚",
      body: (a) => cn`I²C 使用主板上固定的数据和时钟引脚。这块主板上是${a.label("board", "a4")}（SDA）和${a.label("board", "a5")}（SCL）。把${a.name("sensor")}的${a.label("sensor", "sda")}连接到${a.label("board", "a4")}，把${a.label("sensor", "scl")}连接到${a.label("board", "a5")}。`,
      touch: (a) => cn`I²C 使用主板上固定的数据和时钟引脚。这块主板上是${a.label("board", "a4")}（SDA）和${a.label("board", "a5")}（SCL）。先点按${a.name("sensor")}的${a.label("sensor", "sda")}，再点按${a.label("board", "a4")}。然后点按${a.label("sensor", "scl")}，再点按${a.label("board", "a5")}。`,
    },
    ground: {
      title: "阅读警告",
      body: () => "",
      missing: (a) => cn`${a.name("sensor")}的${a.label("sensor", "gnd")}必须连接到${a.name("board")}的 GND（地）。`,
    },
    pins: {
      title: BTN.pinTable,
      body: () => `没有警告了。${BTN.pinTable}列出了在工作台上要照着连接的每条导线，包括两条 I²C 线。`,
    },
  },
  done: {
    title: "完成了",
    body: () => `接下来：用${BTN.export}导出元件清单，用${BTN.share}生成只读链接，或在${BTN.designs}里打开示例小车。`,
  },
};

export const tutorialTexts: Partial<Record<TutorialTextId, Record<Lang, TutorialText>>> = {
  "drive-motor": { en: driveMotorEn, zh: driveMotorZh },
  "battery-board": { en: batteryBoardEn, zh: batteryBoardZh },
  servo: { en: servoEn, zh: servoZh },
  "i2c-sensor": { en: i2cEn, zh: i2cZh },
};
