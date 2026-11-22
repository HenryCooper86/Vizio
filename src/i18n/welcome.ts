// The overview page's words (welcome.html, src/welcome/), in both languages.
// The counts it states are read from the app: the number of parts from the
// catalog, and the number of checks is held to the rule list by a test.

import type { Lang } from "./lang";
import type { MistakeId } from "../welcome/demo";

export type WelcomeCard = { title: string; text: string };
/** A recorded case: which clip, which example its button opens, and its words. */
export type WelcomeCase = {
  clip: "warnings" | "simulate" | "robot" | "bench";
  example: string;
  title: string;
  text: string;
  points: string[];
  /** What the recording shows, for someone who cannot see it. */
  clipLabel: string;
};

export interface WelcomeMessages {
  docTitle: string;
  pageLabel: string;
  skip: string;
  openEditor: string;
  readGuide: string;
  partsLink: string;
  /** The header's link to the user guide. */
  guideLink: string;
  langSwitch: string;
  title: string;
  lede: string;
  fine: string;
  /** The live demonstration under the hero: the car, three mistakes to make on it, and what the checks say. */
  demo: {
    title: string;
    intro: string;
    mistakes: Record<MistakeId, string>;
    reset: string;
    /** Said while no mistake is made. */
    calm: string;
    /** What the drawing shows, for someone who cannot see it. */
    diagramLabel: string;
    /** Shown in the diagram's place until it has loaded. */
    loading: string;
    caption: string;
    open: string;
  };
  /** The numbers under the hero: each a count read from the app, and what it counts. */
  stats: { label: string; examples: string; parts: string; checks: string; tutorials: string };
  cases: { title: string; lede: string; open: string; items: WelcomeCase[] };
  /** The twelve checks: their names and words come from the guide's own table. */
  checks: { title: string; lede: string; more: string };
  /** The catalog, drawn: `count` is the catalog's own number of parts. */
  parts: { title(count: number): string; lede: string; link: string };
  more: { title: string; cards: WelcomeCard[] };
  route: { title: string; steps(parts: number): WelcomeCard[] };
  limits: { title: string; items: string[] };
  close: string;
}

const en: WelcomeMessages = {
  docTitle: "Vizio: wire the robot on screen first",
  pageLabel: "Overview",
  skip: "Skip to the overview",
  openEditor: "Open the editor",
  readGuide: "Read the guide",
  partsLink: "Parts reference",
  guideLink: "User guide",
  langSwitch: "中文",
  title: "Wire the robot on screen before you wire it on the bench.",
  lede: "Vizio is a wiring planner for hobby robot makers. Pick real boards and parts, connect their real pins and cables, and get plain-language warnings when something would go wrong.",
  fine: "Free, with no account. It runs entirely in your browser, on a phone too.",
  demo: {
    title: "Make a mistake on purpose",
    intro: "This is the obstacle-avoiding car example. Pick a mistake and read what Vizio says about it.",
    mistakes: {
      motor: "Wire a motor straight to a board pin",
      volts: "Put the 9 V battery on the 5V pin",
      ground: "Leave out the ground between board and driver",
    },
    reset: "Put it right",
    calm: "Every check passes on this wiring, so the badge reads “No problems”.",
    diagramLabel:
      "Wiring diagram of the obstacle-avoiding car: an Arduino Uno wired to an ultrasonic sensor, an L298N motor driver, two gear motors and a battery pack",
    loading: "Drawing the diagram…",
    caption: "Drawn and checked by the editor's own code, running in this page. Nothing here is a recording.",
    open: "Open this example in the editor",
  },
  stats: {
    label: "Vizio in numbers",
    examples: "example robots to open and change",
    parts: "boards and parts with real pinouts",
    checks: "checks that run as you wire",
    tutorials: "hands-on tutorials, a few minutes each",
  },
  cases: {
    title: "Watch it work",
    lede: "Four recordings of the editor on its own examples. Nothing is staged: open the same example and repeat it.",
    open: "Open this example",
    items: [
      {
        clip: "warnings",
        example: "obstacle-car",
        title: "A missing wire is caught as it happens",
        text: "On the obstacle-avoiding car, the ground wire to the distance sensor is removed. The badge changes at once and says which part needs which pin.",
        points: [
          "Each warning says what is wrong, why it matters and how to fix it.",
          "Problems are listed before things that are only unfinished.",
          "Undo puts the wire back, and the badge returns to “No problems”.",
        ],
        clipLabel:
          "Recording: the sensor's ground wire is deleted on the obstacle-avoiding car, the badge reads 1 to finish and names the missing pin, then Undo clears it",
      },
      {
        clip: "simulate",
        example: "obstacle-car",
        title: "Run the code before the parts arrive",
        text: "The Console runs the design's code against simulated parts. Move the obstacle closer to the sensor and the wires show what each pin is doing.",
        points: [
          "Wires light as supply, ground, high, low, PWM or a bus while the code runs.",
          "Sliders stand in for the world, such as the distance to an obstacle or a battery's charge.",
          "The readings are made up to show what the code does. They are not measurements.",
        ],
        clipLabel:
          "Recording: the Console tab simulating the obstacle-avoiding car while the sensor's distance slider is moved from near to far",
      },
      {
        clip: "robot",
        example: "esp32-robot-arm",
        title: "See the robot the wiring drives",
        text: "The 3D tab draws a robot for the design. Here the robot arm example is posed one joint at a time: shoulder, elbow, gripper.",
        points: [
          "Each servo in the design turns the joint chosen on its card.",
          "Pose a joint by hand, or let the simulated servos move it.",
          "The arm drawn is a stand-in model, not the shape of your own arm.",
        ],
        clipLabel:
          "Recording: the robot arm example in the 3D tab, with the shoulder, elbow and gripper sliders moving the arm",
      },
      {
        clip: "bench",
        example: "obstacle-car",
        title: "Leave with what the bench needs",
        text: "The same design gives a pin table, a parts list with prices, a power budget for the battery, and files to take away.",
        points: [
          "The parts list prices each part in US dollars or yuan. Prices are approximate.",
          "Power shows what every part draws from each supply, typical and peak.",
          "Export gives CSV tables, the diagram as PNG or SVG, a printable summary, a backup and pin setup code.",
        ],
        clipLabel:
          "Recording: the Pin table, Parts list and Power tabs for the obstacle-avoiding car, then the Export menu",
      },
    ],
  },
  checks: {
    title: "Twelve live checks",
    lede: "Each warning says what is wrong, why it matters and how to fix it. Warnings never block you from wiring or saving.",
    more: "How each check works, in the guide",
  },
  parts: {
    title: (count) => `${count} boards and parts, each with its real pins`,
    lede: "Every pin and every figure comes from the maker's own document, and the parts reference links to each one. A part that isn't here can be described by its pins and used like the rest.",
    link: "Open the parts reference",
  },
  more: {
    title: "More in the box",
    cards: [
      { title: "A link is the whole design", text: "A share link carries the design after the #, so nothing is uploaded. It opens read-only, and anyone can make their own copy." },
      { title: "Your own parts", text: "Describe a module Vizio doesn't have by its name and pins, and it is checked like the rest." },
      { title: "A parts reference", text: "Every part's pins and figures, each with a link to the datasheet or guide it came from." },
      { title: "The bench in 3D", text: "Boards drawn from their makers' drawings, lit by the simulated code, and a case to print for them." },
      { title: "Pin setup code", text: "The pin numbers and modes of your wiring, written out as the start of a sketch." },
      { title: "An optional assistant", text: "Ask about your design and its warnings with your own key. Vizio has no server and no key of its own." },
      { title: "Works on a phone", text: "The diagram, the warnings and the tables fit a phone, for checking a wire at the bench." },
      { title: "English and Chinese", text: "Every screen, every warning and both guides, in either language." },
      { title: "Works with no connection", text: "Once the editor has been opened, it opens again offline. At a bench with no Wi-Fi, the diagram, the checks and the tables still work." },
      { title: "Present and record", text: "Show the diagram alone, full screen, one part at a time, and record the tab as a video with the browser's own recorder." },
      { title: "Community parts", text: "Parts other makers have described, each with a credit and the documents its figures came from. Adding one makes it yours to check and change." },
      { title: "Embed a design", text: "A frame for your own page that shows a design read-only, with its warning count and a link that opens it in Vizio." },
    ],
  },
  route: {
    title: "From parts to a plan",
    steps: (parts) => [
      { title: "Pick a board and parts", text: `${parts} parts with real pinouts, from an Arduino Uno to an RDK S100.` },
      { title: "Wire real pins", text: "Connect pin to pin, and join sockets such as camera, USB and power with a cable." },
      { title: "Read the warnings", text: "The badge on the diagram counts problems and things to finish as you wire." },
      { title: "Take it to the bench", text: "A pin table, a parts list, pin setup code and a share link." },
    ],
  },
  limits: {
    title: "What it does not do",
    items: [
      "The checks catch common mistakes. They are not a safety guarantee.",
      "Prices in the parts list are approximate.",
      "Designs are stored in this browser. Export a backup of anything you need to keep.",
    ],
  },
  close: "Start with a board, an example or a tutorial.",
};

const zh: WelcomeMessages = {
  docTitle: "Vizio：先在屏幕上接线",
  pageLabel: "概览",
  skip: "跳到概览",
  openEditor: "打开编辑器",
  readGuide: "阅读使用指南",
  partsLink: "零件参考",
  guideLink: "使用指南",
  langSwitch: "English",
  title: "先在屏幕上接好线，再到工作台上动手。",
  lede: "Vizio 是给机器人爱好者用的接线规划工具。选择真实的开发板和零件，连接它们真实的引脚和线缆，哪里会出问题，它会用大白话提醒你。",
  fine: "免费，无需账号。完全在浏览器里运行，手机上也能用。",
  demo: {
    title: "故意接错一次",
    intro: "这是避障小车示例。选一个错误，看看 Vizio 怎么说。",
    mistakes: {
      motor: "把电机直接接到主板引脚上",
      volts: "把 9 V 电池接到 5V 引脚",
      ground: "漏接主板和驱动板之间的地线",
    },
    reset: "改回来",
    calm: "这套接线通过了所有检查，所以徽标显示“没有问题”。",
    diagramLabel: "避障小车的接线图：Arduino Uno 连接超声波传感器、L298N 电机驱动板、两个减速电机和电池盒",
    loading: "正在绘制接线图…",
    caption: "由编辑器自己的代码在这个页面里绘制和检查。这里没有录屏。",
    open: "在编辑器中打开这个示例",
  },
  stats: {
    label: "Vizio 的几个数字",
    examples: "个可以打开并修改的机器人示例",
    parts: "种开发板和零件，引脚都是真实的",
    checks: "项检查，接线时实时运行",
    tutorials: "个动手教程，每个只要几分钟",
  },
  cases: {
    title: "看它怎么工作",
    lede: "四段编辑器的实际录屏，用的都是自带示例。没有摆拍：打开同一个示例就能照着做一遍。",
    open: "打开这个示例",
    items: [
      {
        clip: "warnings",
        example: "obstacle-car",
        title: "少接一根线，当场就会发现",
        text: "在避障小车上，把测距传感器的地线删掉。徽标立刻变化，并说明是哪个零件缺了哪个引脚。",
        points: ["每条警告都会说明哪里不对、为什么要紧、怎么改。", "真正的问题排在前面，只是没接完的排在后面。", "撤销后线接回去，徽标又回到“没有问题”。"],
        clipLabel: "录屏：在避障小车上删除传感器的地线，徽标显示有 1 项待完成并指出缺少的引脚，撤销后恢复正常",
      },
      {
        clip: "simulate",
        example: "obstacle-car",
        title: "零件还没到，先把代码跑起来",
        text: "控制台用模拟的零件运行这份设计的代码。把障碍物移近传感器，连线会显示每个引脚正在做什么。",
        points: ["代码运行时，连线会按电源、地、高电平、低电平、PWM 或总线点亮。", "滑块代表外部世界，比如到障碍物的距离或电池电量。", "这些读数是为了演示代码行为而模拟的，不是实测值。"],
        clipLabel: "录屏：控制台标签页模拟避障小车，同时把传感器的距离滑块从近拖到远",
      },
      {
        clip: "robot",
        example: "esp32-robot-arm",
        title: "看看这套接线驱动的机器人",
        text: "3D 标签页会为设计画出一台机器人。这里把机械臂示例一个关节一个关节地摆姿势：肩、肘、夹爪。",
        points: ["设计里的每个舵机带动它卡片上选定的那个关节。", "可以手动摆关节，也可以让模拟的舵机来驱动。", "画出的机械臂只是替代模型，不是你自己那台的外形。"],
        clipLabel: "录屏：机械臂示例的 3D 标签页，拖动肩、肘和夹爪的滑块让机械臂运动",
      },
      {
        clip: "bench",
        example: "obstacle-car",
        title: "带走工作台上用得着的东西",
        text: "同一份设计可以给出引脚表、带价格的零件清单、电池的功率预算，以及可以带走的文件。",
        points: ["零件清单按美元或人民币给出每个零件的价格。价格是大致价格。", "功率页显示每个零件从各路电源取用的电流，包括典型值和峰值。", "导出包括 CSV 表格、PNG 或 SVG 图、可打印的摘要、备份文件和引脚初始化代码。"],
        clipLabel: "录屏：避障小车的引脚表、零件清单和功率标签页，然后是导出菜单",
      },
    ],
  },
  checks: {
    title: "十二项实时检查",
    lede: "每条警告都会说明哪里不对、为什么要紧、怎么改。警告不会阻止你接线或保存。",
    more: "每项检查的原理，见使用指南",
  },
  parts: {
    title: (count) => `${count} 种主板和零件，引脚都是真实的`,
    lede: "每个引脚、每个参数都来自厂商自己的文档，零件参考里附有每份文档的链接。这里没有的零件，可以按引脚描述出来，和其他零件一样使用。",
    link: "打开零件参考",
  },
  more: {
    title: "还有这些功能",
    cards: [
      { title: "一个链接就是整份设计", text: "分享链接把设计放在 # 之后，不会上传任何内容。打开后是只读的，任何人都可以另存一份自己的副本。" },
      { title: "自定义零件", text: "Vizio 里没有的模块，填上名称和引脚就能用，同样会被检查。" },
      { title: "零件参考", text: "每个零件的引脚和参数，都附有来源数据手册或指南的链接。" },
      { title: "3D 工作台", text: "开发板按厂商图纸绘制，由模拟的代码点亮，还能为它们打印一个外壳。" },
      { title: "引脚初始化代码", text: "把你接线的引脚编号和模式写出来，作为程序的开头。" },
      { title: "可选的助手", text: "用你自己的密钥询问设计和警告。Vizio 没有服务器，也没有自己的密钥。" },
      { title: "手机上也能用", text: "接线图、警告和表格都适配手机，方便在工作台边核对一根线。" },
      { title: "中文和英文", text: "每个界面、每条警告和两份指南，都有两种语言。" },
      { title: "没有网络也能用", text: "编辑器打开过一次之后，离线也能再次打开。工作台边没有 Wi-Fi，接线图、检查和表格照样可用。" },
      { title: "演示和录制", text: "只显示接线图，全屏，一次讲一个零件；还能用浏览器自带的录屏功能把标签页录成视频。" },
      { title: "社区元件", text: "其他创客描述并分享的零件，每个都注明分享者和参数来源的文档。添加后就是你自己的，可以检查和修改。" },
      { title: "嵌入设计", text: "放进你自己网页的一个框，以只读方式显示设计，带警告数量和在 Vizio 中打开的链接。" },
    ],
  },
  route: {
    title: "从零件到方案",
    steps: (parts) => [
      { title: "选择开发板和零件", text: `${parts} 种零件，引脚都是真实的，从 Arduino Uno 到 RDK S100。` },
      { title: "连接真实引脚", text: "引脚对引脚连接；摄像头、USB、电源这类接口用线缆相连。" },
      { title: "阅读警告", text: "接线时，图上的徽标会统计问题和待完成的事项。" },
      { title: "带到工作台", text: "引脚表、零件清单、引脚初始化代码和分享链接。" },
    ],
  },
  limits: {
    title: "它不做什么",
    items: ["这些检查能发现常见错误，但不是安全保证。", "零件清单里的价格是大致价格。", "设计保存在当前浏览器里。需要留存的内容请导出备份。"],
  },
  close: "从一块开发板、一个示例或一个教程开始。",
};

export const WELCOME: Record<Lang, WelcomeMessages> = { en, zh };
