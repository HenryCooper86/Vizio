// The overview page's words (welcome.html, src/welcome/), in both languages.
// Few on purpose: one heading and one line for each thing shown, and the rest
// is the app moving. The counts are read from the app; the number of checks is
// held to the rule list by a test.

import type { Lang } from "./lang";
import type { RobotId } from "../welcome/robots";

export interface WelcomeMessages {
  docTitle: string;
  pageLabel: string;
  skip: string;
  openEditor: string;
  partsLink: string;
  /** The header's link to the user guide. */
  guideLink: string;
  langSwitch: string;
  /** The one button that stops or starts everything that moves. */
  stopMotion: string;
  startMotion: string;
  title: string;
  lede: string;
  fine: string;
  /** The car with the loose battery lead. */
  car: {
    /** What the drawing shows, for someone who cannot see it. */
    label: string;
    loading: string;
    plugInto(pin: string): string;
    drag: string;
    tryWrong: string;
  };
  run: { title: string; text: string; clip: string; open: string };
  robots: { title: string; text: string; servos(count: number): string; names: Record<RobotId, string>; clips: Record<RobotId, string> };
  views: { title: string; text: string; names: { diagram: string; picture: string; breadboard: string; bench: string }; alts: { diagram: string; picture: string; breadboard: string; bench: string } };
  connect: { title: string; text: string; clip: string };
  parts: { title(count: number): string; text: string; link: string };
  close: string;
  limits: string;
  credits: string;
  notices: string;
}

const en: WelcomeMessages = {
  docTitle: "Vizio: wire the robot on screen first",
  pageLabel: "Overview",
  skip: "Skip to the overview",
  openEditor: "Open the editor",
  partsLink: "Parts reference",
  guideLink: "User guide",
  langSwitch: "中文",
  stopMotion: "Stop the motion",
  startMotion: "Start the motion",
  title: "Wire it wrong here first.",
  lede: "Vizio plans your robot's wiring, catches the mistakes, then runs the robot on screen.",
  fine: "Free, with no account. It runs in your browser.",
  car: {
    label: "The obstacle-avoiding car from above: an Arduino Uno, a motor driver, two motors, a distance sensor and a battery pack whose red lead is loose",
    loading: "Building the car…",
    plugInto: (pin) => `Plug the battery into ${pin}`,
    drag: "Drag the red plug to a pin.",
    tryWrong: "It drives. Now plug the battery into 5V.",
  },
  run: {
    title: "It runs before the parts arrive",
    text: "Vizio writes a starter program and runs it on simulated parts. Each wire shows what it carries.",
    clip: "Recording: the starter program types motor commands in the console while the car's motors turn and its wires light up on the 3D bench",
    open: "Run this car",
  },
  robots: {
    title: "Wire the servos, move the robot",
    text: "Every servo in the design turns a joint. Pick a robot to open its wiring.",
    servos: (count) => `${count} servos`,
    names: { arm: "Robot arm", dog: "Robot dog", humanoid: "Humanoid", g2: "Two-armed robot", wheels: "Wheeled dog" },
    clips: {
      arm: "Recording: a six-servo robot arm reaches down, closes its gripper and turns away",
      dog: "Recording: a robot dog trots on its stand",
      humanoid: "Recording: a humanoid robot walks in place on its stand",
      g2: "Recording: a two-armed mobile robot turns its body and moves both arms",
      wheels: "Recording: a robot dog with wheels for feet steps and turns its wheels",
    },
  },
  views: {
    title: "One design, drawn four ways",
    text: "Change one and the others follow.",
    names: { diagram: "Diagram", picture: "Real parts", breadboard: "Breadboard", bench: "3D bench" },
    alts: {
      diagram: "The car as a wiring diagram, each part a box with its named pins",
      picture: "The car as its real boards and modules from above, joined by coloured wires",
      breadboard: "The car with its distance sensor plugged into a breadboard",
      bench: "The car's parts in 3D on a desk, joined by jumper wires",
    },
  },
  connect: {
    title: "Stuck? Press “Connect it for me”",
    text: "One bare motor becomes a driver, a battery and 13 wires, each tried against all twelve checks.",
    clip: "Recording: a motor beside an Arduino Uno is selected, Connect it for me is pressed, and Vizio adds a motor driver, a battery pack and 13 wires with no problems left",
  },
  parts: {
    title: (count) => `${count} real parts, down to the pin`,
    text: "Pins and figures come from the makers' own documents.",
    link: "See every part",
  },
  close: "Your robot is next.",
  limits: "The checks catch common mistakes. They are not a safety guarantee, and simulated readings are made up, not measured.",
  credits:
    "Robot models: SO-ARM100 by The Robot Studio, Lite3 and M20 by DEEP Robotics, Asimov 1 by Menlo Research, G2 by AgiBot. Board artwork: Arduino UNO R3 by Arduino and TB6612FNG by SparkFun, CC BY-SA 4.0.",
  notices: "Licences",
};

const zh: WelcomeMessages = {
  docTitle: "Vizio：先在屏幕上接线",
  pageLabel: "概览",
  skip: "跳到概览",
  openEditor: "打开编辑器",
  partsLink: "零件参考",
  guideLink: "使用指南",
  langSwitch: "English",
  stopMotion: "停止动画",
  startMotion: "播放动画",
  title: "接错线，就先错在这里。",
  lede: "Vizio 帮你规划机器人的接线，找出接错的地方，再让机器人在屏幕上动起来。",
  fine: "免费，无需账号，在浏览器里就能运行。",
  car: {
    label: "从上方看的避障小车：Arduino Uno、电机驱动板、两个电机、测距传感器和电池盒，电池盒的红线还没有接上",
    loading: "正在搭建小车…",
    plugInto: (pin) => `把电池接到 ${pin}`,
    drag: "把红色插头拖到一个引脚上。",
    tryWrong: "小车开动了。再试试把电池接到 5V。",
  },
  run: {
    title: "零件还没到，先跑起来",
    text: "Vizio 写好入门程序，并在模拟的元件上运行。每条导线都显示它正在传送什么。",
    clip: "录屏：入门程序在控制台里输入电机命令，3D 工作台上小车的电机随之转动，导线也亮起来",
    open: "运行这辆小车",
  },
  robots: {
    title: "接好舵机，机器人就会动",
    text: "设计里的每个舵机带动一个关节。点一台，打开它的接线。",
    servos: (count) => `${count} 个舵机`,
    names: { arm: "机械臂", dog: "机器狗", humanoid: "人形机器人", g2: "双臂机器人", wheels: "轮足机器狗" },
    clips: {
      arm: "录屏：六舵机机械臂向下伸出，合上夹爪，再转向一旁",
      dog: "录屏：机器狗在支架上小跑",
      humanoid: "录屏：人形机器人在支架上原地行走",
      g2: "录屏：双臂移动机器人转动身体，两只手臂一起运动",
      wheels: "录屏：轮足机器狗迈步并转动轮子",
    },
  },
  views: {
    title: "一份设计，四种画法",
    text: "改动其中一种，其余跟着变。",
    names: { diagram: "接线图", picture: "实物图", breadboard: "面包板", bench: "3D 工作台" },
    alts: {
      diagram: "小车的接线图，每个零件是一个标有引脚名称的方框",
      picture: "从上方看小车真实的开发板和模块，用彩色导线相连",
      breadboard: "小车的测距传感器插在面包板上",
      bench: "小车的零件摆在 3D 桌面上，用跳线相连",
    },
  },
  connect: {
    title: "接不下去？按“帮我连接”",
    text: "一个光秃秃的电机，变成驱动板、电池和 13 条导线，每条都经过全部十二项检查。",
    clip: "录屏：选中 Arduino Uno 旁边的电机，按下“帮我连接”，Vizio 加上电机驱动板、电池盒和 13 条导线，没有留下任何问题",
  },
  parts: {
    title: (count) => `${count} 种真实零件，精确到每个引脚`,
    text: "引脚和参数都来自厂商自己的文档。",
    link: "查看全部零件",
  },
  close: "下一台，就是你的机器人。",
  limits: "这些检查能发现常见错误，但不是安全保证；模拟的读数是程序生成的，不是实测值。",
  credits:
    "机器人模型：The Robot Studio 的 SO-ARM100、DEEP Robotics 的 Lite3 和 M20、Menlo Research 的 Asimov 1、AgiBot 的 G2。电路板图案：Arduino 的 Arduino UNO R3 和 SparkFun 的 TB6612FNG，CC BY-SA 4.0。",
  notices: "许可证",
};

export const WELCOME: Record<Lang, WelcomeMessages> = { en, zh };
