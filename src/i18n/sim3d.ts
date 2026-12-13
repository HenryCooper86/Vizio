// The 3D view's words (the bottom panel's 3D tab, src/sim3d), in both
// languages. Bus IDs, joint angles and code come in as parameters or stay as
// typed: the commands are what the console's shells accept.

import type { RobotId } from "../sim3d/arm";
import type { Lang } from "./lang";
import { listZh } from "./lang";

export interface Sim3dMessages {
  /** The view's region label. */
  region: string;
  /** No STS3215 with a bus ID from 1 to 6 in the design. */
  needs: string;
  /** The button under `needs` that opens the example with a whole arm; `title` is the example's name. */
  openArm(title: string): string;
  /** Under `needs`: a hobby servo can be a joint too (R161). */
  needsHobby: string;
  /** For an arm of hobby servos: joints no servo is set to, and joints two servos share ("joint 4", "joints 4 and 5"). */
  missingJoints(joints: number[]): string;
  sharedJoints(joints: number[]): string;
  /** Beside an arm of hobby servos: how a horn angle becomes a joint angle. */
  hobbyNote: string;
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
  /** Under the loading line: files arrived out of files needed (the engine and the robot's meshes). */
  loadingFiles(done: number, total: number): string;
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
  // The view's controls (R164).
  pause: string;
  play: string;
  step: string;
  stepTitle: string;
  speed: string;
  /** "0.5×", and "1× (real time)". */
  speedOption(factor: number): string;
  /** The simulated time: "12.3 s". */
  time(seconds: string): string;
  grab: string;
  grabTitle: string;
  /** Said under the drawing while Grab is on. */
  grabHint: string;
  /** A press on a part that can't move (R167). */
  grabFixed: string;
  /** Grab is on and the view is small (R167). */
  grabSmall(larger: string): string;
  viewOptions: string;
  wireframe: string;
  axes: string;
  contacts: string;
  follow: string;
  followTitle: string;
  /** A joint's slider: "Set Elbow by hand". */
  setJoint(name: string): string;
  /** How many joints are set by hand, and that the servos don't move them. */
  heldNote(n: number): string;
  release: string;
  /** The honesty line. */
  note: string;
  /** Where the model comes from. */
  credit: string;
  /** The robot picker's label, and the two robots' names (product names, the same in both languages). */
  robot: string;
  robots: Record<RobotId, string>;
  /** The Go2's twelve joints by bus ID 1–12. */
  go2Joints: string[];
  /** Reset's tooltip for a robot whose scene has nothing but the robot. */
  resetTitlePlain: string;
  /** Said beside the robots added in R162: what each is here. */
  so101Note: string;
  lowCostNote: string;
  go2Note: string;
  /** Their models' attributions. */
  so101Credit: string;
  lowCostCredit: string;
  go2Credit: string;
  /** A Comau joint in the readout: "Axis 3". */
  axis(n: number): string;
  /** Reset's tooltip with the Comau, whose scene has a crate. */
  resetTitleComau: string;
  /** How to push the Comau's crate. */
  comauCrate: string;
  /** Said beside the Comau: what it is here and what is and isn't Comau's. */
  comauNote: string;
  /** The Comau model's attribution (CC BY 4.0 asks for it wherever the model is shown). */
  comauCredit: string;
  /** The robots from their makers' SimReady packages (R168). A Franka joint in the readout: "Joint 3". */
  jointN(n: number): string;
  /** The Asimov 1's 25 joints by bus ID 1–25 (its package's robot schema order). */
  asimovJoints: string[];
  /** Said beside an arm from a SimReady package: what it is here, and what is and isn't its maker's. */
  simreadyArmNote(name: string, joints: number): string;
  asimovNote: string;
  /** Their models' attributions (CC BY 4.0 and Apache-2.0 ask for them wherever the model is shown). */
  fr3Credit: string;
  crxCredit: string;
  s18Credit: string;
  asimovCredit: string;
  /** The robots of R172. A quadruped's joint ("Front left knee"), a two-armed robot's ("Left joint 3"), the G2's. */
  dogJoint(leg: "FL" | "FR" | "HL" | "HR", part: "hipx" | "hipy" | "knee" | "wheel"): string;
  sideJoint(side: "left" | "right", n: number): string;
  g2Joint(group: "body" | "head" | "arm_l" | "arm_r" | "gripper_l" | "gripper_r", n: number): string;
  dogNote(name: string, joints: number, wheels: boolean): string;
  g2Note: string;
  deepCredit(model: string): string;
  duoCredit: string;
  crxOtherCredit(model: string): string;
  g2Credit: string;
}

const idsEn = (ids: number[]) =>
  ids.length === 1 ? `ID ${ids[0]}` : `IDs ${ids.slice(0, -1).join(", ")} and ${ids[ids.length - 1]}`;
const jointsEn = (n: number[]) => (n.length === 1 ? `joint ${n[0]}` : `joints ${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}`);
const idsZh = (ids: number[]) => `ID ${listZh(ids.map(String))}`;

export const SIM3D: Record<Lang, Sim3dMessages> = {
  en: {
    region: "3D view",
    needs:
      "The 3D view shows a robot arm made of STS3215 bus servos, the SO-ARM100. Give each servo its joint's bus ID: 1 shoulder pan, 2 shoulder lift, 3 elbow, 4 wrist flex, 5 wrist roll, 6 gripper. Put them on a bus servo adapter wired to a board's serial pins.",
    openArm: (title) => `Open the ${title} example`,
    needsHobby: "A hobby servo (SG90 or MG996R) can be a joint too: select it and choose its 3D joint in its card.",
    missingJoints: (n) => `No servo in this design is ${jointsEn(n)}, so ${n.length === 1 ? "that joint stays" : "those joints stay"} at the middle.`,
    sharedJoints: (n) => `More than one servo is ${jointsEn(n)}; the arm follows the first.`,
    hobbyNote: "Each hobby servo turns the joint chosen in its card: 90° is the joint's middle, and a degree of horn is a degree of joint. The arm drawn is the SO-ARM100, not your arm's own shape.",
    joints: ["Shoulder pan", "Shoulder lift", "Elbow", "Wrist flex", "Wrist roll", "Gripper"],
    ids: idsEn,
    missing: (ids) => `No servo in this design has ${idsEn(ids)}, so ${ids.length === 1 ? "that joint stays" : "those joints stay"} at the servo's middle position.`,
    shared: (ids) => `More than one servo has ${idsEn(ids)}; the arm follows the first.`,
    moveIntro: (tab) => `Move it from the ${tab} tab:`,
    avrOnly: "An Uno's or Nano's Serial Monitor can't reach the servos' 1000000 baud. Use an ESP32, a Pico 2, a Raspberry Pi 5 or an RDK board to move the arm.",
    loading: "Loading the physics…",
    loadingFiles: (done, total) => `${done} of ${total} files`,
    failed: "The physics couldn't start in this browser.",
    retry: "Try again",
    noWebgl: "This browser can't draw 3D here. The physics still runs: the joint angles are below.",
    reset: "Reset",
    resetTitle: "Start the physics over: the arm and the cube go back to where they began",
    resetView: "Reset view",
    view: "The arm in 3D. Drag to turn it, scroll to zoom, or use the arrow keys and + and −.",
    readout: "Joint angles",
    degrees: (n) => `${n}°`,
    pause: "Pause",
    play: "Play",
    step: "Step",
    stepTitle: "Move the physics on by one frame (while paused)",
    speed: "Speed",
    speedOption: (f) => (f === 1 ? "1× (real time)" : `${f}×`),
    time: (s) => `${s} s`,
    grab: "Grab",
    grabTitle: "Drag a part of the robot to pull it. While this is on, dragging doesn't turn the view.",
    grabHint: "Grab is on: drag a part of the robot to pull it, and its servos pull back. The arrow keys still turn the view.",
    grabFixed: "That part is fixed in place and can't be pulled. Grab a part a joint turns: an arm, a leg, the gripper.",
    grabSmall: (larger) => `It is small here: ${larger}, at the top right of this panel, makes its parts easier to grab.`,
    viewOptions: "View options",
    wireframe: "Wireframe",
    axes: "Joint axes",
    contacts: "Contact points",
    follow: "Follow",
    followTitle: "Keep the camera on the part you last grabbed (the robot's tip until you grab one)",
    setJoint: (name) => `Set ${name} by hand`,
    heldNote: (n) =>
      n === 1
        ? "1 joint is set by hand here. Its servo in the design is where it was: only this view holds the joint."
        : `${n} joints are set by hand here. Their servos in the design are where they were: only this view holds the joints.`,
    release: "Follow the servos again",
    note: "An illustration of what your code does, like the console's readings: MuJoCo physics with the model's own figures, not a measurement of your arm.",
    credit: "Arm model: SO-ARM100 by The Robot Studio, from MuJoCo Menagerie.",
    robot: "Robot",
    robots: {
      "so-arm100": "SO-ARM100",
      "so-101": "SO-101",
      "low-cost-arm": "Low-Cost Robot Arm",
      "unitree-go2": "Unitree Go2",
      "comau-n220": "Comau N-220-27",
      "franka-fr3": "Franka FR3",
      "fanuc-crx10ia": "FANUC CRX-10iA",
      "comau-s18": "Comau S18 1.7",
      "asimov-1": "Menlo Asimov 1",
      "deep-lite3": "DEEP Robotics Lite3",
      "deep-x30": "DEEP Robotics X30",
      "deep-m20": "DEEP Robotics M20",
      "franka-fr3-duo": "Franka FR3 Duo",
      "fanuc-crx5ia": "FANUC CRX-5iA",
      "fanuc-crx20ial": "FANUC CRX-20iA/L",
      "agibot-g2": "AgiBot G2",
    },
    go2Joints: ["Front left hip", "Front left thigh", "Front left calf", "Front right hip", "Front right thigh", "Front right calf", "Rear left hip", "Rear left thigh", "Rear left calf", "Rear right hip", "Rear right thigh", "Rear right calf"],
    resetTitlePlain: "Start the physics over: the robot goes back to where it began",
    so101Note: "The SO-101 is the newer version of the SO-ARM100: the same six STS3215 servos with the same bus IDs, 1 shoulder pan to 6 gripper.",
    lowCostNote: "The Low-Cost Robot Arm is a small arm of six bus servos in the same six roles: bus ID 1 turns the base, and so on up to the gripper at 6, with a servo's middle at the middle of each joint's travel.",
    go2Note:
      "The Unitree Go2 is a four-legged robot; no hobby servo drives one. Here it is another body for servo positions: bus IDs 1 to 12 turn its legs, three joints a leg, with a servo's middle at the middle of each joint's travel. It is held in the air on a stand: this view has no balance, so it can't walk here. Its shape, joints and limits are Unitree's. How fast and how strongly it moves here is not.",
    so101Credit: "Arm model: SO-101 by The Robot Studio, from MuJoCo Menagerie, licensed Apache-2.0. Its meshes were simplified for this page.",
    lowCostCredit: "Arm model: Low-Cost Robot Arm by Alexander Koch, from MuJoCo Menagerie, licensed Apache-2.0. Its meshes were simplified for this page.",
    go2Credit: "Robot model: Go2 by Unitree Robotics, from MuJoCo Menagerie, licensed BSD-3-Clause. Its meshes were simplified, its body fixed in place and its motors given position control for this page.",
    axis: (n) => `Axis ${n}`,
    resetTitleComau: "Start the physics over: the arm and the crate go back to where they began",
    comauCrate: "A 20 kg crate stands beside it at forearm height. Send the servo with ID 1 to position 2700: axis 1 turns the forearm into the crate and pushes it off its stand.",
    comauNote:
      "The Comau N-220-27 is an industrial arm that lifts 220 kg; no hobby servo drives one. Here it is a second body for the same six servo positions: bus ID 1 turns axis 1, and so on up to 6, with a servo's middle at each axis's zero. Its shape, joints and limits are Comau's. How fast and how strongly it moves here is not.",
    comauCredit: "Robot model: N-220-27 by Comau, from its SimReady package, licensed CC BY 4.0. Its meshes were simplified for this page.",
    jointN: (n) => `Joint ${n}`,
    asimovJoints: [
      "Left hip pitch", "Left hip roll", "Left hip yaw", "Left knee", "Left ankle pitch", "Left ankle roll",
      "Right hip pitch", "Right hip roll", "Right hip yaw", "Right knee", "Right ankle pitch", "Right ankle roll",
      "Waist yaw", "Left shoulder pitch", "Left shoulder roll", "Left shoulder yaw", "Left elbow", "Left wrist yaw",
      "Neck yaw", "Neck pitch", "Right shoulder pitch", "Right shoulder roll", "Right shoulder yaw", "Right elbow", "Right wrist yaw",
    ],
    simreadyArmNote: (name, joints) =>
      `The ${name} is an industrial robot arm; no hobby servo drives one. Here it is a body for ${joints} servo positions: bus ID 1 turns its joint 1, and so on up to ${joints}, with a servo's middle at the joint's home angle in its maker's package. Its shape, joints, limits, masses and drive gains are its maker's, read from that package. How it moves here is an illustration, not the real robot's speed or strength.`,
    asimovNote:
      "The Asimov 1 is a 1.2 m humanoid with 25 joints. Bus ID n turns the joint its maker's package lists nth: 1–6 the left leg, 7–12 the right leg, 13 the waist, 14–18 the left arm, 19–20 the neck, 21–25 the right arm, each servo's middle at the joint's zero. It is held on a stand: it has no balance controller, so it can't walk here. Its shape, joints, limits, masses and torque limits are Menlo Research's; its package's drives set no position gains, so the ones here are this page's own.",
    fr3Credit: "Arm model: FR3 v2.1 by Franka Robotics GmbH (© 2026 Franka Robotics GmbH), from its SimReady package, licensed CC BY 4.0. Its meshes were simplified for this page.",
    crxCredit: "Arm model: CRX-10iA by FANUC, from its SimReady package, licensed Apache-2.0. Its meshes were simplified and its physics turned on for this page. FANUC and CRX are trademarks of FANUC Corporation.",
    s18Credit: "Arm model: S18 1.7 by Comau, from its SimReady package, licensed CC BY 4.0. Its meshes were simplified for this page.",
    asimovCredit: "Robot model: Asimov 1 by Menlo Research, from its SimReady package, licensed CC BY 4.0. Its meshes were simplified and its body held on a stand for this page.",
    dogJoint: (leg, part) => `${{ FL: "Front left", FR: "Front right", HL: "Rear left", HR: "Rear right" }[leg]} ${{ hipx: "hip roll", hipy: "hip pitch", knee: "knee", wheel: "wheel" }[part]}`,
    sideJoint: (side, n) => `${side === "left" ? "Left" : "Right"} joint ${n}`,
    g2Joint: (group, n) => ({ body: `Body joint ${n}`, head: `Head joint ${n}`, arm_l: `Left arm joint ${n}`, arm_r: `Right arm joint ${n}`, gripper_l: "Left gripper", gripper_r: "Right gripper" })[group],
    dogNote: (name, joints, wheels) =>
      `The ${name} is a robot dog; no hobby servo drives one. Here it is a body for ${joints} servo positions: bus ID n turns the joint its maker's package lists nth, with a servo's middle at the middle of the joint's range.${wheels ? " It has a wheel on each leg; a wheel follows its servo within one turn." : ""} It is held on a stand: it has no balance controller, so it can't walk here. Its shape, joints, limits, masses and drive gains are its maker's.`,
    g2Note:
      "The AgiBot G2 is a two-armed robot on a wheeled base, about 1.75 m tall. Bus ID n turns the joint its maker's package lists nth: 1–5 the body, 6–8 the head, then the two arms and their grippers, 24 in all, each servo's middle at the joint's zero. Its wheeled base doesn't drive here, and each gripper's linkage is fixed, so only its driven finger joint moves. Its shape, joints, limits, masses and drive gains are AgiBot's.",
    deepCredit: (model) => `Robot model: ${model} by DEEP Robotics, from its SimReady package, licensed CC BY 4.0 (source: BSD 3-Clause, © 2024 DeepRoboticsLab). Its meshes were simplified and its body held on a stand for this page.`,
    duoCredit: "Arm model: FR3 Duo by Franka Robotics GmbH (© 2026 Franka Robotics GmbH), from its SimReady package, licensed CC BY 4.0. Its meshes were simplified for this page.",
    crxOtherCredit: (model) => `Arm model: ${model} by FANUC, from its SimReady package, licensed Apache-2.0. Its meshes were simplified and its physics turned on for this page. FANUC and CRX are trademarks of FANUC Corporation.`,
    g2Credit: "Robot model: G2 (omnipicker) by AgiBot, from its SimReady package, licensed Apache-2.0. Its meshes were simplified, and its base and gripper linkages fixed, for this page.",
  },
  zh: {
    region: "3D 视图",
    needs:
      "3D 视图显示一条由 STS3215 总线舵机组成的机械臂 SO-ARM100。按关节给每个舵机设置总线 ID：1 肩部水平转动，2 肩部抬起，3 肘部，4 腕部俯仰，5 腕部旋转，6 夹爪。把它们接在总线舵机驱动板上，驱动板再接到主板的串口引脚。",
    openArm: (title) => `打开“${title}”示例`,
    needsHobby: "业余舵机（SG90 或 MG996R）也可以当作关节：选中它，在它的卡片里选择它的 3D 关节。",
    missingJoints: (n) => `这个设计里没有舵机设为关节 ${listZh(n.map(String))}，所以对应的关节停在中间位置。`,
    sharedJoints: (n) => `有不止一个舵机设为关节 ${listZh(n.map(String))}；机械臂跟随第一个。`,
    hobbyNote: "每个业余舵机转动它卡片里选定的关节：90° 对应关节的中间位置，舵盘转一度，关节也转一度。这里画的是 SO-ARM100，并不是你的机械臂本身的外形。",
    joints: ["肩部水平转动", "肩部抬起", "肘部", "腕部俯仰", "腕部旋转", "夹爪"],
    ids: idsZh,
    missing: (ids) => `这个设计里没有 ${idsZh(ids)} 的舵机，所以对应的关节停在舵机的中间位置。`,
    shared: (ids) => `有不止一个舵机使用 ${idsZh(ids)}；机械臂跟随第一个。`,
    moveIntro: (tab) => `在${tab}标签页中让它动起来：`,
    avrOnly: "Arduino Uno 或 Arduino Nano 的串口监视器跑不到舵机的 1000000 波特率。请用 ESP32、Raspberry Pi Pico 2、Raspberry Pi 5 或 RDK 主板来控制机械臂。",
    loading: "正在加载物理引擎…",
    loadingFiles: (done, total) => `已加载 ${done}/${total} 个文件`,
    failed: "物理引擎无法在这个浏览器中启动。",
    retry: "重试",
    noWebgl: "这个浏览器无法在这里绘制 3D。物理模拟仍在运行：关节角度见下方。",
    reset: "复位",
    resetTitle: "重新开始物理模拟：机械臂和方块回到起始位置",
    resetView: "复位视角",
    view: "机械臂的 3D 视图。拖动可以旋转，滚动可以缩放，也可以用方向键和 + 、− 键。",
    readout: "关节角度",
    degrees: (n) => `${n}°`,
    pause: "暂停",
    play: "继续",
    step: "单步",
    stepTitle: "让物理仿真前进一帧（暂停时可用）",
    speed: "速度",
    speedOption: (f) => (f === 1 ? "1×（实时）" : `${f}×`),
    time: (s) => `${s} 秒`,
    grab: "抓取",
    grabTitle: "拖动机器人的某个部件来拉它。开启时，拖动不会转动视角。",
    grabHint: "抓取已开启：拖动机器人的某个部件来拉它，舵机会把它拉回去。方向键仍然可以转动视角。",
    grabFixed: "这个部件是固定的，拉不动。请抓一个关节能转动的部件：手臂、腿或夹爪。",
    grabSmall: (larger) => `这里显得很小：点本面板右上角的“${larger}”，部件会更容易抓住。`,
    viewOptions: "视图选项",
    wireframe: "线框",
    axes: "关节轴",
    contacts: "接触点",
    follow: "跟随",
    followTitle: "让镜头跟着你最后抓取的部件（抓取之前跟着机器人的末端）",
    setJoint: (name) => `手动设置${name}`,
    heldNote: (n) => `这里有 ${n} 个关节是手动设置的。它们在设计中的舵机仍在原来的位置：只有这个视图固定了这些关节。`,
    release: "重新跟随舵机",
    note: "这只是演示代码会做什么，和控制台的读数一样：物理由 MuJoCo 按模型自带的参数计算，并不是对你的机械臂的测量。",
    credit: "机械臂模型：The Robot Studio 的 SO-ARM100，来自 MuJoCo Menagerie。",
    robot: "机器人",
    robots: {
      "so-arm100": "SO-ARM100",
      "so-101": "SO-101",
      "low-cost-arm": "Low-Cost Robot Arm",
      "unitree-go2": "Unitree Go2",
      "comau-n220": "Comau N-220-27",
      "franka-fr3": "Franka FR3",
      "fanuc-crx10ia": "FANUC CRX-10iA",
      "comau-s18": "Comau S18 1.7",
      "asimov-1": "Menlo Asimov 1",
      "deep-lite3": "DEEP Robotics Lite3",
      "deep-x30": "DEEP Robotics X30",
      "deep-m20": "DEEP Robotics M20",
      "franka-fr3-duo": "Franka FR3 Duo",
      "fanuc-crx5ia": "FANUC CRX-5iA",
      "fanuc-crx20ial": "FANUC CRX-20iA/L",
      "agibot-g2": "AgiBot G2",
    },
    go2Joints: ["左前髋", "左前大腿", "左前小腿", "右前髋", "右前大腿", "右前小腿", "左后髋", "左后大腿", "左后小腿", "右后髋", "右后大腿", "右后小腿"],
    resetTitlePlain: "重新开始物理模拟：机器人回到起始位置",
    so101Note: "SO-101 是 SO-ARM100 的新版本：同样的六个 STS3215 舵机，同样的总线 ID，从 1 肩部水平转动到 6 夹爪。",
    lowCostNote: "Low-Cost Robot Arm 是一条由六个总线舵机组成的小型机械臂，六个关节的作用相同：总线 ID 1 转动底座，依此类推到 ID 6 的夹爪，舵机的中间位置对应每个关节行程的中间。",
    go2Note:
      "Unitree Go2 是一台四足机器人，业余舵机驱动不了它。在这里，它只是舵机位置的另一个形体：总线 ID 1 到 12 转动它的四条腿，每条腿三个关节，舵机的中间位置对应每个关节行程的中间。它被支架固定在空中：这个视图没有平衡控制，所以它在这里不能行走。它的外形、关节和限位来自 Unitree；它在这里运动的快慢和力量并不是。",
    so101Credit: "机械臂模型：The Robot Studio 的 SO-101，来自 MuJoCo Menagerie，采用 Apache-2.0 许可。网格已为本页面做了简化。",
    lowCostCredit: "机械臂模型：Alexander Koch 的 Low-Cost Robot Arm，来自 MuJoCo Menagerie，采用 Apache-2.0 许可。网格已为本页面做了简化。",
    go2Credit: "机器人模型：Unitree Robotics 的 Go2，来自 MuJoCo Menagerie，采用 BSD-3-Clause 许可。本页面简化了它的网格，把它的躯干固定在原地，并把它的电机改为位置控制。",
    axis: (n) => `轴 ${n}`,
    resetTitleComau: "重新开始物理模拟：机械臂和箱子回到起始位置",
    comauCrate: "它旁边与前臂等高的位置放着一个 20 kg 的箱子。把 ID 为 1 的舵机转到位置 2700：轴 1 会带着前臂撞上箱子，把它从支架上推下去。",
    comauNote:
      "Comau N-220-27 是一台能搬运 220 kg 的工业机械臂，业余舵机驱动不了它。在这里，它只是同样六个舵机位置的另一个形体：总线 ID 1 转动轴 1，依此类推到 6，舵机的中间位置对应每个轴的零位。它的外形、关节和限位来自 Comau；它在这里运动的快慢和力量并不是。",
    comauCredit: "机器人模型：Comau 的 N-220-27，来自它的 SimReady 资源包，采用 CC BY 4.0 许可。网格已为本页面做了简化。",
    jointN: (n) => `关节 ${n}`,
    asimovJoints: [
      "左髋俯仰", "左髋侧摆", "左髋偏航", "左膝", "左踝俯仰", "左踝侧摆",
      "右髋俯仰", "右髋侧摆", "右髋偏航", "右膝", "右踝俯仰", "右踝侧摆",
      "腰部偏航", "左肩俯仰", "左肩侧摆", "左肩偏航", "左肘", "左腕偏航",
      "颈部偏航", "颈部俯仰", "右肩俯仰", "右肩侧摆", "右肩偏航", "右肘", "右腕偏航",
    ],
    simreadyArmNote: (name, joints) =>
      `${name} 是一台工业机械臂，业余舵机驱动不了它。在这里，它是 ${joints} 个舵机位置的一个形体：总线 ID 1 转动它的关节 1，依此类推到 ${joints}，舵机的中间位置对应厂家资源包里该关节的初始角度。它的外形、关节、限位、质量和驱动增益来自厂家，都读自那个资源包；它在这里的运动只是示意，不代表真实机器人的速度或力量。`,
    asimovNote:
      "Asimov 1 是一台 1.2 m 高、有 25 个关节的人形机器人。总线 ID n 转动厂家资源包里排在第 n 位的关节：1–6 左腿，7–12 右腿，13 腰部，14–18 左臂，19–20 颈部，21–25 右臂，舵机的中间位置对应关节的零位。它被固定在支架上：它没有平衡控制器，所以在这里不能行走。它的外形、关节、限位、质量和力矩上限来自 Menlo Research；资源包里的驱动没有设置位置增益，所以这里的增益是本页面自己设定的。",
    fr3Credit: "机械臂模型：Franka Robotics GmbH 的 FR3 v2.1（© 2026 Franka Robotics GmbH），来自它的 SimReady 资源包，采用 CC BY 4.0 许可。网格已为本页面做了简化。",
    crxCredit: "机械臂模型：FANUC 的 CRX-10iA，来自它的 SimReady 资源包，采用 Apache-2.0 许可。本页面简化了它的网格，并打开了它的物理设置。FANUC 和 CRX 是 FANUC Corporation 的商标。",
    s18Credit: "机械臂模型：Comau 的 S18 1.7，来自它的 SimReady 资源包，采用 CC BY 4.0 许可。网格已为本页面做了简化。",
    asimovCredit: "机器人模型：Menlo Research 的 Asimov 1，来自它的 SimReady 资源包，采用 CC BY 4.0 许可。本页面简化了它的网格，并把它的躯干固定在支架上。",
    dogJoint: (leg, part) => `${{ FL: "左前", FR: "右前", HL: "左后", HR: "右后" }[leg]}${{ hipx: "髋侧摆", hipy: "髋俯仰", knee: "膝", wheel: "轮" }[part]}`,
    sideJoint: (side, n) => `${side === "left" ? "左" : "右"}臂关节 ${n}`,
    g2Joint: (group, n) => ({ body: `躯干关节 ${n}`, head: `头部关节 ${n}`, arm_l: `左臂关节 ${n}`, arm_r: `右臂关节 ${n}`, gripper_l: "左夹爪", gripper_r: "右夹爪" })[group],
    dogNote: (name, joints, wheels) =>
      `${name} 是一台机器狗，业余舵机驱动不了它。在这里，它是 ${joints} 个舵机位置的一个形体：总线 ID n 转动厂家资源包里排在第 n 位的关节，舵机的中间位置对应关节行程的中点。${wheels ? "它每条腿上有一个轮子；轮子在一圈之内跟随它的舵机。" : ""}它被固定在支架上：它没有平衡控制器，所以在这里不能行走。它的外形、关节、限位、质量和驱动增益来自厂家。`,
    g2Note:
      "AgiBot G2 是一台装在轮式底盘上的双臂机器人，高约 1.75 m。总线 ID n 转动厂家资源包里排在第 n 位的关节：1–5 躯干，6–8 头部，然后是两条手臂和它们的夹爪，共 24 个，舵机的中间位置对应关节的零位。它的轮式底盘在这里不会行驶，夹爪的连杆是固定的，所以只有被驱动的那个指关节会动。它的外形、关节、限位、质量和驱动增益来自 AgiBot。",
    deepCredit: (model) => `机器人模型：DEEP Robotics 的 ${model}，来自它的 SimReady 资源包，采用 CC BY 4.0 许可（来源：BSD 3-Clause，© 2024 DeepRoboticsLab）。本页面简化了它的网格，并把它的躯干固定在支架上。`,
    duoCredit: "机械臂模型：Franka Robotics GmbH 的 FR3 Duo（© 2026 Franka Robotics GmbH），来自它的 SimReady 资源包，采用 CC BY 4.0 许可。网格已为本页面做了简化。",
    crxOtherCredit: (model) => `机械臂模型：FANUC 的 ${model}，来自它的 SimReady 资源包，采用 Apache-2.0 许可。本页面简化了它的网格，并打开了它的物理设置。FANUC 和 CRX 是 FANUC Corporation 的商标。`,
    g2Credit: "机器人模型：AgiBot 的 G2（omnipicker），来自它的 SimReady 资源包，采用 Apache-2.0 许可。本页面简化了它的网格，并固定了它的底盘和夹爪连杆。",
  },
};
