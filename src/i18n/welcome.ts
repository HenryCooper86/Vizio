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
  /** What Vizio does once the wiring is drawn: the features since R179, one card each. */
  build: { title: string; lede: string; cards: WelcomeCard[] };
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
  lede: "Vizio is a wiring planner for hobby robot makers. Pick real boards and parts, connect their real pins and cables, and get plain-language warnings when something would go wrong. Then run its code on a simulated board and watch the robot move.",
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
        text: "Open the Console and the design's starter program runs against simulated parts by itself. Move the obstacle closer to the sensor and the wires show what each pin is doing.",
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
        text: "The 3D tab draws a robot for the design: an arm, a robot dog or a humanoid. Here the robot arm example is posed one joint at a time: shoulder, elbow, gripper.",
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
          "Export gives CSV tables, the diagram, the picture and the breadboard as PNG or SVG, a printable summary, a backup, pin setup code, a starter program and a KiCad schematic.",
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
  build: {
    title: "From a plan to a robot that moves",
    lede: "Once the wiring is drawn, Vizio helps you finish it, run it and build it.",
    cards: [
      { title: "Connect it for me", text: "Pick a part and Vizio proposes its wires, each tried against all twelve checks. Where the wiring needs more, it adds it: a level shifter, a battery for the servos, a driver for a motor. One undo takes it all back." },
      { title: "A starter program", text: "A short, whole program for the parts you wired: each moves or lights once, slowly, or prints its readings. It names the libraries to install, and any part it leaves out with the reason. A Pico 2 or Pico W on USB can take it straight onto the board." },
      { title: "It runs by itself", text: "Open the Console and the starter program runs on the simulated board, each line typed for you: wheels turn, arms and robot dogs move, sensors are read. Type anything or press Stop to take over." },
      { title: "Wires that show what is happening", text: "While the code runs, each wire shows what it carries: high, low, PWM, a bus, or a motor's current running out and back. What isn't happening stays still." },
      { title: "Robots in 3D", text: "Robot arms, robot dogs and humanoids, from MuJoCo Menagerie and their makers' own models, moved by the design's servos at a servo's speed. The servo that moved is marked on the robot and in the diagram." },
      { title: "Jumper wires on the bench", text: "The 3D bench draws each wire as a jumper between the parts' pins, glowing with what it carries. A wire ends on a pin's real place only where the part's drawing gives it; the rest are on a labelled card." },
      { title: "The Picture view", text: "Your design as the real boards and modules from above, with wires to their actual pins. Drag the parts and draw wires there too, and export it as a PNG or SVG." },
      { title: "A breadboard", text: "The same parts plugged into a breadboard, each wire a jumper from a free hole. It marks a strip that would join two pins your design keeps apart." },
      { title: "A KiCad schematic", text: "Export the design for KiCad 8 or later: one symbol per part, its pins named as printed, joined exactly as Vizio's nets join them." },
      { title: "Find the fault", text: "Twelve small robots with one wiring fault each, to find with the warnings hidden. Teachers can share their own broken design as a challenge, with a title and a hint." },
      { title: "Open a Wokwi project", text: "Bring a Wokwi diagram.json in as a new design. It is read in your browser, only parts with the same real pins come in, and a report says what was left out and why." },
      { title: "A wiring guide for every pair", text: "A page for each part on each board, in English and Chinese: the wires pin by pin, what else you need and why, starter code, and whether anyone has built it on a real board yet." },
      { title: "Screens of every kind", text: "Small OLEDs for a visor, colour TFTs (a round one too), a colour OLED, e-paper, segment and alphanumeric displays. The console draws what your code sends to each, pixel by pixel on the colour screens." },
      { title: "A helmet HUD", text: "An example with a 0.49 inch OLED for a visor to reflect, a BNO085 head tracker and a light ring, on a 1S LiPo with its charger and boosts, wired the way the checks asked." },
      { title: "AR glasses over HDMI", text: "A micro OLED kit on a Raspberry Pi's HDMI port, with the HDMI sockets and cables checked like any other plug. The console shows a test picture, since a browser can't see the board's desktop." },
      { title: "A smart helmet", text: "An example with a colour OLED for the visor, an SPI camera looking back, a fuel gauge reading the cell and a buck-boost regulator holding the board at 5 V, each part checked against its maker's documents." },
    ],
  },
  more: {
    title: "More in the box",
    cards: [
      { title: "A link is the whole design", text: "A share link carries the design after the #, so nothing is uploaded. It opens read-only, and anyone can make their own copy." },
      { title: "Your own parts", text: "Describe a module Vizio doesn't have by its name and pins, and it is checked like the rest." },
      { title: "A parts reference", text: "Every part's pins and figures, each with a link to the datasheet or guide it came from." },
      { title: "The bench in 3D", text: "Boards drawn from their makers' drawings, wired with jumpers, lit by the simulated code, and a case to print for them." },
      { title: "Pin setup code", text: "The pin numbers and modes of your wiring, written out as the start of a sketch." },
      { title: "An optional assistant", text: "Ask about your design and its warnings with your own key, or let it propose changes that you see before you apply them. Vizio has no server and no key of its own." },
      { title: "Works on a phone", text: "The diagram, the warnings and the tables fit a phone, for checking a wire at the bench." },
      { title: "English and Chinese", text: "Every screen, every warning and both guides, in either language." },
      { title: "Works with no connection", text: "Once the editor has been opened, it opens again offline. At a bench with no Wi-Fi, the diagram, the checks and the tables still work." },
      { title: "Present and record", text: "Show the diagram alone, full screen, one part at a time, and record the tab as a video with the browser's own recorder." },
      { title: "Community parts", text: "Parts other makers have described, each with a credit and the documents its figures came from. Adding one makes it yours to check and change." },
      { title: "Embed a design", text: "A frame for your own page that shows a design read-only, with its warning count and a link that opens it in Vizio." },
      { title: "Real MicroPython", text: "On a Pico 2, the Console can run the official MicroPython in your browser, driving the same simulated parts as the scripted console." },
      { title: "Vizio Lab", text: "A free companion that runs in Docker on your computer: your real sketch or Python, compiled and run against the design's simulated parts, for every board." },
      { title: "Your real board", text: "Plug a board in over USB and read its serial output beside the simulation, in Chrome or Edge on a computer." },
    ],
  },
  route: {
    title: "From parts to a plan",
    steps: (parts) => [
      { title: "Pick a board and parts", text: `${parts} parts with real pinouts, from an Arduino Uno to an RDK S100.` },
      { title: "Wire real pins", text: "Connect pin to pin, and join sockets such as camera, USB and power with a cable." },
      { title: "Read the warnings", text: "The badge on the diagram counts problems and things to finish as you wire." },
      { title: "Take it to the bench", text: "A pin table, a parts list, a starter program, a KiCad schematic and a share link." },
    ],
  },
  limits: {
    title: "What it does not do",
    items: [
      "The checks catch common mistakes. They are not a safety guarantee.",
      "Prices in the parts list are approximate.",
      "Designs are stored in this browser. Export a backup of anything you need to keep.",
      "The wiring guides are worked out and checked by the app. None has been reported built on a real board yet, and each guide says so.",
      "Writing the starter program to a Pico has so far been tried against a simulated board only.",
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
  lede: "Vizio 是给机器人爱好者用的接线规划工具。选择真实的开发板和零件，连接它们真实的引脚和线缆，哪里会出问题，它会用大白话提醒你。接着在模拟的主板上运行代码，看着机器人动起来。",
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
        text: "打开控制台，这份设计的入门程序就会自己在模拟的元件上运行。把障碍物移近传感器，连线会显示每个引脚正在做什么。",
        points: ["代码运行时，连线会按电源、地、高电平、低电平、PWM 或总线点亮。", "滑块代表外部世界，比如到障碍物的距离或电池电量。", "这些读数是为了演示代码行为而模拟的，不是实测值。"],
        clipLabel: "录屏：控制台标签页模拟避障小车，同时把传感器的距离滑块从近拖到远",
      },
      {
        clip: "robot",
        example: "esp32-robot-arm",
        title: "看看这套接线驱动的机器人",
        text: "3D 标签页会为设计画出一台机器人：机械臂、机器狗或人形机器人。这里把机械臂示例一个关节一个关节地摆姿势：肩、肘、夹爪。",
        points: ["设计里的每个舵机带动它卡片上选定的那个关节。", "可以手动摆关节，也可以让模拟的舵机来驱动。", "画出的机械臂只是替代模型，不是你自己那台的外形。"],
        clipLabel: "录屏：机械臂示例的 3D 标签页，拖动肩、肘和夹爪的滑块让机械臂运动",
      },
      {
        clip: "bench",
        example: "obstacle-car",
        title: "带走工作台上用得着的东西",
        text: "同一份设计可以给出引脚表、带价格的零件清单、电池的功率预算，以及可以带走的文件。",
        points: ["零件清单按美元或人民币给出每个零件的价格。价格是大致价格。", "功率页显示每个零件从各路电源取用的电流，包括典型值和峰值。", "导出包括 CSV 表格、PNG 或 SVG 格式的接线图、实物图和面包板图、可打印的摘要、备份文件、引脚初始化代码、入门程序和 KiCad 原理图。"],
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
  build: {
    title: "从方案到会动的机器人",
    lede: "接线画好之后，Vizio 帮你把它接完、跑起来、做出来。",
    cards: [
      { title: "帮我连接", text: "选一个元件，Vizio 会给出它的接线，每条线都先经过全部十二项检查。接线还缺东西时，它会一并加上：电平转换器、给舵机用的电池、给电机用的驱动板。撤销一次就全部退回。" },
      { title: "入门程序", text: "为你接好的元件生成一段完整的短程序：每个元件慢慢动一次、亮一次，或打印它的读数。它会写明要安装哪些库，没包含的元件也会说明原因。通过 USB 连接的 Pico 2 或 Pico W 可以直接写入。" },
      { title: "自己跑起来", text: "打开控制台，入门程序就在模拟的主板上运行，每一行都替你输入：轮子转动，机械臂和机器狗动起来，传感器被读取。输入任何内容或按“停止”即可接手。" },
      { title: "导线显示正在发生什么", text: "代码运行时，每条导线显示它传送的内容：高电平、低电平、PWM、总线，或电机电流的来回流动。没有发生的事情保持静止。" },
      { title: "3D 机器人", text: "机械臂、机器狗和人形机器人，来自 MuJoCo Menagerie 和厂家自己的模型，由设计里的舵机按舵机的速度驱动。刚动过的舵机会在机器人和接线图上标出来。" },
      { title: "工作台上的跳线", text: "3D 工作台把每条导线画成元件引脚之间的跳线，并随它传送的内容发光。只有元件图纸给出引脚位置时，导线才接在引脚的真实位置上；其余的接在一张标好名称的卡片上。" },
      { title: "实物图", text: "用真实的开发板和模块从上方显示你的设计，导线接在它们真实的引脚上。也可以在这里拖动元件、画导线，并导出为 PNG 或 SVG。" },
      { title: "面包板", text: "同样的元件插在面包板上，每条导线都是从空孔引出的一根跳线。如果某一排孔会把设计里分开的两个引脚连在一起，它会标出来。" },
      { title: "KiCad 原理图", text: "把设计导出给 KiCad 8 或更高版本：每个元件一个符号，引脚名称与元件上印的一致，连接方式和 Vizio 的网络完全相同。" },
      { title: "找出故障", text: "十二个小机器人，每个都有一处接线故障，要在警告隐藏的情况下找出来。老师也可以把自己故意接错的设计作为挑战分享，并附上标题和提示。" },
      { title: "打开 Wokwi 项目", text: "把 Wokwi 的 diagram.json 作为新设计打开。文件只在你的浏览器里读取，只有引脚完全相同的真实元件才会导入，报告会说明哪些没导入、为什么。" },
      { title: "每一对都有接线指南", text: "每个元件接在每块主板上都有一页，中英文都有：逐个引脚的接线、还需要什么以及原因、入门代码，以及是否已有人在真实主板上搭过。" },
      { title: "各种显示屏", text: "给面罩用的小 OLED、彩色 TFT（包括圆形屏）、彩色 OLED、电子墨水屏、数码管和字母数字显示屏。控制台会画出代码发给每块屏的内容，彩色屏逐个像素显示。" },
      { title: "头盔抬头显示", text: "一个示例：0.49 英寸 OLED 由面罩反射出来，加上 BNO085 头部姿态传感器和灯环，由 1S 锂电池及其充电模块和升压模块供电，接线都按检查的要求完成。" },
      { title: "HDMI 的 AR 眼镜", text: "把 micro OLED 套件接到树莓派的 HDMI 接口上，HDMI 接口和线缆和其他插头一样会被检查。浏览器看不到主板的桌面，所以控制台显示的是测试画面。" },
      { title: "智能头盔", text: "一个示例：面罩用的彩色 OLED、向后看的 SPI 摄像头、读取电池电量的电量计，以及让主板稳定在 5 V 的升降压稳压模块，每个元件都按厂家资料核对过。" },
    ],
  },
  more: {
    title: "还有这些功能",
    cards: [
      { title: "一个链接就是整份设计", text: "分享链接把设计放在 # 之后，不会上传任何内容。打开后是只读的，任何人都可以另存一份自己的副本。" },
      { title: "自定义零件", text: "Vizio 里没有的模块，填上名称和引脚就能用，同样会被检查。" },
      { title: "零件参考", text: "每个零件的引脚和参数，都附有来源数据手册或指南的链接。" },
      { title: "3D 工作台", text: "开发板按厂商图纸绘制，用跳线连好，由模拟的代码点亮，还能为它们打印一个外壳。" },
      { title: "引脚初始化代码", text: "把你接线的引脚编号和模式写出来，作为程序的开头。" },
      { title: "可选的助手", text: "用你自己的密钥询问设计和警告，也可以让它提出修改，你先看过再决定是否应用。Vizio 没有服务器，也没有自己的密钥。" },
      { title: "手机上也能用", text: "接线图、警告和表格都适配手机，方便在工作台边核对一根线。" },
      { title: "中文和英文", text: "每个界面、每条警告和两份指南，都有两种语言。" },
      { title: "没有网络也能用", text: "编辑器打开过一次之后，离线也能再次打开。工作台边没有 Wi-Fi，接线图、检查和表格照样可用。" },
      { title: "演示和录制", text: "只显示接线图，全屏，一次讲一个零件；还能用浏览器自带的录屏功能把标签页录成视频。" },
      { title: "社区元件", text: "其他创客描述并分享的零件，每个都注明分享者和参数来源的文档。添加后就是你自己的，可以检查和修改。" },
      { title: "嵌入设计", text: "放进你自己网页的一个框，以只读方式显示设计，带警告数量和在 Vizio 中打开的链接。" },
      { title: "真实 MicroPython", text: "在 Pico 2 上，控制台可以在你的浏览器里运行官方 MicroPython，驱动和脚本模拟控制台相同的模拟元件。" },
      { title: "Vizio Lab", text: "一个在你电脑上用 Docker 运行的免费配套程序：你真正的 Arduino 程序或 Python 代码，编译后在设计的模拟元件上运行，每块主板都支持。" },
      { title: "你的真实主板", text: "通过 USB 连接主板，在模拟旁边读取它的串口输出。需要电脑上的 Chrome 或 Edge。" },
    ],
  },
  route: {
    title: "从零件到方案",
    steps: (parts) => [
      { title: "选择开发板和零件", text: `${parts} 种零件，引脚都是真实的，从 Arduino Uno 到 RDK S100。` },
      { title: "连接真实引脚", text: "引脚对引脚连接；摄像头、USB、电源这类接口用线缆相连。" },
      { title: "阅读警告", text: "接线时，图上的徽标会统计问题和待完成的事项。" },
      { title: "带到工作台", text: "引脚表、零件清单、入门程序、KiCad 原理图和分享链接。" },
    ],
  },
  limits: {
    title: "它不做什么",
    items: ["这些检查能发现常见错误，但不是安全保证。", "零件清单里的价格是大致价格。", "设计保存在当前浏览器里。需要留存的内容请导出备份。", "接线指南由应用推算并检查。目前还没有人报告在真实主板上搭过，每份指南都会说明这一点。", "把入门程序写入 Pico 的功能，目前只在模拟的主板上试过。"],
  },
  close: "从一块开发板、一个示例或一个教程开始。",
};

export const WELCOME: Record<Lang, WelcomeMessages> = { en, zh };
