// The 3D tab's bench and its printable case (R165).

import type { Lang } from "./lang";
import { zhGap } from "./lang";

export type BenchLeftOut = { kind: "led" | "button" | "hole"; label: string; why: "place" | "crowded" | "edge" };

export interface BenchMessages {
  /** The 3D tab's picker: what it shows. */
  show: string;
  scenes: { bench: string; robot: string };
  region: string;
  loading: string;
  noWebgl: string;
  resetView: string;
  hint: string;
  /** Under the drawing: only boards are to scale. */
  standIns: string;
  /** The console isn't running: nothing moves. */
  idle: string;
  /** The live drawing: what follows the code. */
  live: string;
  caseTitle: string;
  board: string;
  showCase: string;
  liftLid: string;
  wireRoom: string;
  lightPipes: string;
  buttonHoles: string;
  cableSlot: string;
  ledHoles(n: number): string;
  making: string;
  failed: string;
  retry: string;
  outside(l: string, w: string, h: string): string;
  download: { base: string; lid: string; pipes: string };
  /** No board in the design has a body. */
  noBody(boards: string): string;
  estimates: string;
  leftOut(item: BenchLeftOut): string;
  ledsLeftOut(n: number): string;
  printNote: string;
  /** The look and views (R169). */
  look: string;
  looks: { real: string; cad: string };
  view: string;
  views: { "3d": string; front: string; top: string; side: string };
  pickHint: string;
  /** A picked part's size; `estimated` when its maker's documents don't give all of it. */
  picked(name: string, w: string, d: string, h: string, estimated: boolean): string;
  dimsTitle: string;
  dimsHead: { part: string; size: string; from: string };
  from: { documents: string; someEstimated: string; standIn: string };
  /** The credit for boards drawn with their makers' own artwork (R170; CC BY-SA asks for it). */
  artCredit(works: { work: string; by: string; licence: string }[]): string;
  /** Hands on the parts (R173). */
  zoomIn: string;
  zoomOut: string;
  focus: string;
  turn: string;
  tidy: string;
  /** The canvas's name for a screen reader, with its keys. */
  canvas: string;
  moved(n: number): string;
  /** The jumper wires (R194): the toolbar's switch, and what the drawing does and doesn't claim. */
  wires: string;
  wiresNote(plates: boolean): string;
}

const en: BenchMessages = {
  show: "Show",
  scenes: { bench: "Bench", robot: "Robot" },
  region: "Bench in 3D",
  loading: "Loading the bench…",
  noWebgl: "This browser can't draw 3D here. The case can still be made and downloaded below.",
  resetView: "Reset view",
  hint: "Press a button or turn a knob to work it. Drag a part to move it (hold Shift to drag it by its button or knob); double-click it to zoom in. Drag the desk to turn the view; scroll to zoom.",
  standIns: "Catalog parts appear in diagram order. The size table identifies estimated dimensions. Custom parts use a stand-in block.",
  idle: "Open the Console to run the code: the wires, LEDs, screens, servos and motors here follow it.",
  live: "The wires, LEDs, screens, servos and motors follow the simulated code: a wire glows with what it carries, and a pulse runs along it where its direction is known. Buttons, knobs and the joystick work under the pointer.",
  caseTitle: "Printable case",
  board: "Board",
  showCase: "Show the case",
  liftLid: "Lift the lid",
  wireRoom: "Room above the board for wires",
  lightPipes: "Light pipes over the board's LEDs",
  buttonHoles: "Holes over its buttons",
  cableSlot: "A slot for the wires",
  ledHoles: (n) => (n === 1 ? "A hole in the lid for the design's 5 mm LED" : `Holes in the lid for the design's ${n} 5 mm LEDs`),
  making: "Making the case…",
  failed: "The case couldn't be made.",
  retry: "Try again",
  outside: (l, w, h) => `Outside: ${l} × ${w} × ${h} mm, lid included.`,
  download: { base: "Base (STL)", lid: "Lid (STL)", pipes: "Light pipes (STL)" },
  noBody: (boards) => `A case can be made for these boards only: ${boards}.`,
  estimates:
    "No maker's document gives the boards' heights, so those are typical figures, and some sizes are read off drawings. Check the case against your board before printing.",
  leftOut: ({ kind, label, why }) => {
    const what = kind === "led" ? `No light pipe over ${label}` : kind === "button" ? `No hole over ${label}` : `No standoff under the hole at ${label}`;
    if (why === "edge") return `${what}: it is too close to the case's wall.`;
    return why === "crowded" ? `${what}: it would crowd the one beside it.` : `${what}: its place isn't printed in the board's documents.`;
  },
  ledsLeftOut: (n) => (n === 1 ? "One LED hole didn't fit on the lid." : `${n} LED holes didn't fit on the lid.`),
  printNote:
    "Print the base on its floor and the lid upside down, as the files lie. Print the light pipes in clear filament and push them in from above. Screws as thin as the board's holes go into the standoffs.",
  look: "Look",
  looks: { real: "Realistic", cad: "CAD" },
  view: "View",
  views: { "3d": "3D", front: "Front", top: "Top", side: "Side" },
  pickHint: "Click a part to see its dimensions.",
  picked: (name, w, d, h, estimated) => `${name}: ${w} × ${d} × ${h} mm${estimated ? " (some of it estimated: its documents don't give every size)" : ""}`,
  dimsTitle: "Dimensions",
  dimsHead: { part: "Part", size: "Size (mm)", from: "From" },
  from: { documents: "Maker's documents", someEstimated: "Maker's documents, some estimated", standIn: "Stand-in, not to scale" },
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  focus: "Zoom to part",
  turn: "Turn 90°",
  tidy: "Tidy up",
  canvas: "The bench. Arrow keys turn the view, plus and minus zoom. With a part picked: Shift and an arrow key moves it, R turns it, F zooms to it, Escape lets it go, Space or Enter presses its button, Page Up and Page Down turn its knob.",
  moved: (n) => (n === 1 ? "You moved 1 part. Tidy up puts it back." : `You moved ${n} parts. Tidy up puts them back.`),
  wires: "Wires",
  wiresNote: (plates) =>
    `A wire ends on a pin's real place only where the part's drawing gives it.${plates ? " The others end on the dashed “Pin list” card in front of the part, by the pin's printed label: the card is not on the part." : ""}`,
  artCredit: (works) => `Board artwork (traces, pads and silkscreen) from the makers' own layout files: ${works.map((w) => `${w.work} by ${w.by}, ${w.licence}`).join("; ")}. Only the top side is drawn.`,
};

const zh: BenchMessages = {
  show: "显示",
  scenes: { bench: "工作台", robot: "机器人" },
  region: "3D 工作台",
  loading: "正在加载工作台…",
  noWebgl: "这个浏览器无法在这里绘制 3D。仍然可以在下方生成并下载外壳。",
  resetView: "复位视角",
  hint: "按下按键或转动旋钮就能操作它。拖动元件可以移动它（按住 Shift 键时，从按键或旋钮上也能拖动元件）；双击元件可以放大查看。拖动桌面旋转视角，滚轮缩放。",
  standIns: "元件按接线图中的顺序摆放。尺寸表会标出含估算值的元件，自定义元件以示意方块表示。",
  idle: "打开控制台运行代码后，这里的导线、LED、屏幕、舵机和电机会跟着动。",
  live: "导线、LED、屏幕、舵机和电机跟随模拟的代码：导线按它传送的信号发光，方向已知的导线上还有脉冲沿着它移动。按键、旋钮和摇杆可以直接用鼠标操作。",
  caseTitle: "可打印外壳",
  board: "主板",
  showCase: "显示外壳",
  liftLid: "掀起上盖",
  wireRoom: "主板上方留给导线的空间",
  lightPipes: "主板 LED 上方的导光柱",
  buttonHoles: "按键上方的孔",
  cableSlot: "导线出口槽",
  ledHoles: (n) => `上盖上给设计中 ${n} 个 5 mm LED 的孔`,
  making: "正在生成外壳…",
  failed: "外壳生成失败。",
  retry: "重试",
  outside: (l, w, h) => `外形尺寸：${l} × ${w} × ${h} mm（含上盖）。`,
  download: { base: "底壳 (STL)", lid: "上盖 (STL)", pipes: "导光柱 (STL)" },
  noBody: (boards) => `只能为这些主板生成外壳：${boards}。`,
  estimates: "厂家文档没有给出主板的高度，所以高度用的是常见数值，有些尺寸是从图纸上量出来的。打印前请对照实物主板检查外壳。",
  leftOut: ({ kind, label, why }) => {
    const what =
      kind === "led"
        ? `${label}${zhGap(label.slice(-1), "上")}上方没有导光柱`
        : kind === "button"
          ? `${label}${zhGap(label.slice(-1), "上")}上方没有孔`
          : `${label}${zhGap(label.slice(-1), "处")}处的孔下没有支柱`;
    if (why === "edge") return `${what}：离外壳的壁太近。`;
    return why === "crowded" ? `${what}：会和旁边的挤在一起。` : `${what}：主板文档里没有给出它的位置。`;
  },
  ledsLeftOut: (n) => `有 ${n} 个 LED 孔在上盖上放不下。`,
  printNote: "按文件里的摆放打印：底壳底面朝下，上盖倒扣。导光柱用透明耗材打印，从上方插入。用和主板孔一样细的螺丝拧进支柱。",
  look: "外观",
  looks: { real: "写实", cad: "CAD" },
  view: "视角",
  views: { "3d": "3D", front: "正视", top: "俯视", side: "侧视" },
  pickHint: "点击一个元件查看它的尺寸。",
  picked: (name, w, d, h, estimated) => `${name}：${w} × ${d} × ${h} mm${estimated ? "（部分为估计值：它的文档没有给出全部尺寸）" : ""}`,
  dimsTitle: "尺寸",
  dimsHead: { part: "元件", size: "尺寸 (mm)", from: "来源" },
  from: { documents: "厂家文档", someEstimated: "厂家文档，部分为估计值", standIn: "示意方块，不按比例" },
  zoomIn: "放大",
  zoomOut: "缩小",
  focus: "放大到元件",
  turn: "旋转 90°",
  tidy: "整理",
  canvas: "工作台。方向键旋转视角，加号和减号缩放。选中元件后：按住 Shift 加方向键移动它，按 R 旋转它，按 F 放大到它，按 Escape 取消选中，空格键或回车键按下它的按键，向上翻页键和向下翻页键转动它的旋钮。",
  moved: (n) => `你移动了 ${n} 个元件。点“整理”可以放回原位。`,
  wires: "导线",
  wiresNote: (plates) =>
    `只有元件图纸给出引脚位置时，导线才接在引脚的实际位置上。${plates ? "其余导线接在元件前方虚线框的“引脚列表”卡片上，按引脚上印的标签排列；这张卡片不在元件上。" : ""}`,
  artCredit: (works) => `电路板图样（走线、焊盘和丝印）来自厂家自己的布局文件：${works.map((w) => `${w.by} 的 ${w.work}（${w.licence}）`).join("；")}。只绘制了正面。`,
};

export const BENCH: Record<Lang, BenchMessages> = { en, zh };
