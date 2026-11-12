// The 3D view's words (the bottom panel's 3D tab, src/sim3d), in both
// languages. Bus IDs, joint angles and code come in as parameters or stay as
// typed: the commands are what the console's shells accept.

import type { Lang } from "./lang";
import { listZh } from "./lang";

export interface Sim3dMessages {
  /** The view's region label. */
  region: string;
  /** No STS3215 with a bus ID from 1 to 6 in the design. */
  needs: string;
  /** The six joints, by bus ID 1–6 (LeRobot's names for the SO-100's joints). */
  joints: [string, string, string, string, string, string];
  /** "ID 3", "IDs 3, 4 and 6". */
  ids(ids: number[]): string;
  /** Some of IDs 1–6 have no servo. */
  missing(ids: number[]): string;
  /** Two or more servos share an ID. */
  shared(ids: number[]): string;
  /** Before the commands that move it; `tab` is the Console tab's name. */
  moveIntro(tab: string): string;
  /** For an Uno or Nano: its Serial Monitor can't drive the bus. */
  avrOnly: string;
  loading: string;
  failed: string;
  retry: string;
  /** The browser can't draw WebGL; the physics still runs. */
  noWebgl: string;
  reset: string;
  resetTitle: string;
  resetView: string;
  /** The drawing's label: what it shows and how to turn it. */
  view: string;
  /** The joint readout's label. */
  readout: string;
  /** "12°" */
  degrees(n: number): string;
  /** The honesty line. */
  note: string;
  /** Where the model comes from. */
  credit: string;
}

const idsEn = (ids: number[]) =>
  ids.length === 1 ? `ID ${ids[0]}` : `IDs ${ids.slice(0, -1).join(", ")} and ${ids[ids.length - 1]}`;
const idsZh = (ids: number[]) => `ID ${listZh(ids.map(String))}`;

export const SIM3D: Record<Lang, Sim3dMessages> = {
  en: {
    region: "3D view",
    needs:
      "The 3D view shows a robot arm made of STS3215 bus servos, the SO-ARM100. Give each servo its joint's bus ID: 1 shoulder pan, 2 shoulder lift, 3 elbow, 4 wrist flex, 5 wrist roll, 6 gripper. Put them on a bus servo adapter wired to a board's serial pins.",
    joints: ["Shoulder pan", "Shoulder lift", "Elbow", "Wrist flex", "Wrist roll", "Gripper"],
    ids: idsEn,
    missing: (ids) => `No servo in this design has ${idsEn(ids)}, so ${ids.length === 1 ? "that joint stays" : "those joints stay"} at the servo's middle position.`,
    shared: (ids) => `More than one servo has ${idsEn(ids)}; the arm follows the first.`,
    moveIntro: (tab) => `Move it from the ${tab} tab:`,
    avrOnly: "An Uno's or Nano's Serial Monitor can't reach the servos' 1000000 baud. Use an ESP32, a Pico 2, a Raspberry Pi 5 or an RDK board to move the arm.",
    loading: "Loading the physics…",
    failed: "The physics couldn't start in this browser.",
    retry: "Try again",
    noWebgl: "This browser can't draw 3D here. The physics still runs: the joint angles are below.",
    reset: "Reset",
    resetTitle: "Start the physics over: the arm and the cube go back to where they began",
    resetView: "Reset view",
    view: "The arm in 3D. Drag to turn it, scroll to zoom, or use the arrow keys and + and −.",
    readout: "Joint angles",
    degrees: (n) => `${n}°`,
    note: "An illustration of what your code does, like the console's readings: MuJoCo physics with the model's own figures, not a measurement of your arm.",
    credit: "Arm model: SO-ARM100 by The Robot Studio, from MuJoCo Menagerie.",
  },
  zh: {
    region: "3D 视图",
    needs:
      "3D 视图显示一条由 STS3215 总线舵机组成的机械臂 SO-ARM100。按关节给每个舵机设置总线 ID：1 肩部水平转动，2 肩部抬起，3 肘部，4 腕部俯仰，5 腕部旋转，6 夹爪。把它们接在总线舵机驱动板上，驱动板再接到主板的串口引脚。",
    joints: ["肩部水平转动", "肩部抬起", "肘部", "腕部俯仰", "腕部旋转", "夹爪"],
    ids: idsZh,
    missing: (ids) => `这个设计里没有 ${idsZh(ids)} 的舵机，所以对应的关节停在舵机的中间位置。`,
    shared: (ids) => `有不止一个舵机使用 ${idsZh(ids)}；机械臂跟随第一个。`,
    moveIntro: (tab) => `在${tab}标签页中让它动起来：`,
    avrOnly: "Arduino Uno 或 Arduino Nano 的串口监视器跑不到舵机的 1000000 波特率。请用 ESP32、Raspberry Pi Pico 2、Raspberry Pi 5 或 RDK 主板来控制机械臂。",
    loading: "正在加载物理引擎…",
    failed: "物理引擎无法在这个浏览器中启动。",
    retry: "重试",
    noWebgl: "这个浏览器无法在这里绘制 3D。物理模拟仍在运行：关节角度见下方。",
    reset: "复位",
    resetTitle: "重新开始物理模拟：机械臂和方块回到起始位置",
    resetView: "复位视角",
    view: "机械臂的 3D 视图。拖动可以旋转，滚动可以缩放，也可以用方向键和 + 、− 键。",
    readout: "关节角度",
    degrees: (n) => `${n}°`,
    note: "这只是演示代码会做什么，和控制台的读数一样：物理由 MuJoCo 按模型自带的参数计算，并不是对你的机械臂的测量。",
    credit: "机械臂模型：The Robot Studio 的 SO-ARM100，来自 MuJoCo Menagerie。",
  },
};
