// The exports' own words, per language: the CSV files' headers and cells,
// and the printable summary's and diagram's words that the on-screen panels
// don't already have (those come from ui.ts). English is moved verbatim from
// src/export/csv.ts, summary.ts and diagramSvg.ts; Chinese follows
// GLOSSARY.md. File names stay English.

import { cn } from "./checks/shared";
import type { Lang } from "./lang";

export interface ExportMessages {
  // Parts list CSV. `currency` is the currency's name ("USD", "¥ RMB").
  csvPart: string;
  csvQty: string;
  csvUnit(currency: string): string;
  csvLine(currency: string): string;
  csvEstimate: string;
  csvBuy: string;
  csvTotal: string;
  /** The Estimate column's mark. */
  csvYes: string;
  // Pin table CSV.
  csvFrom: string;
  csvTo: string;
  csvType: string;
  // Printable summary.
  summaryTitle(name: string): string;
  /** The parts list's line total column. */
  lineTotal: string;
  noBoards: string;
  /** Before a problem's what. */
  problem: string;
  /** Before a to-do's what. */
  toFinish: string;
  /** The diagram of a design with no parts. */
  emptyDiagram: string;
  /** The credit footer's line under the design's name. */
  creditMade(site: string): string;
  /** Beside the QR code. */
  creditScan: string;
}

const en: ExportMessages = {
  csvPart: "Part",
  csvQty: "Quantity",
  csvUnit: (currency) => `Unit price (${currency} approx.)`,
  csvLine: (currency) => `Line total (${currency} approx.)`,
  csvEstimate: "Estimate",
  csvBuy: "Buy link",
  csvTotal: "Total",
  csvYes: "yes",
  csvFrom: "From",
  csvTo: "To",
  csvType: "Type",
  summaryTitle: (name) => `${name} - wiring summary`,
  lineTotal: "Total (approx.)",
  noBoards: "No boards in this design.",
  problem: "Problem: ",
  toFinish: "To finish: ",
  emptyDiagram: "Empty design",
  creditMade: (site) => `Made with Vizio · ${site}`,
  creditScan: "Scan the code to open this design",
};

const zh: ExportMessages = {
  csvPart: "元件",
  csvQty: "数量",
  csvUnit: (currency) => `单价（${currency}，约）`,
  csvLine: (currency) => `小计（${currency}，约）`,
  csvEstimate: "估算",
  csvBuy: "购买链接",
  csvTotal: "合计",
  csvYes: "是",
  csvFrom: "起点",
  csvTo: "终点",
  csvType: "类型",
  summaryTitle: (name) => `${name}：接线摘要`,
  lineTotal: "小计（约）",
  noBoards: "这个设计里没有主板。",
  problem: "问题：",
  toFinish: "待完成：",
  emptyDiagram: "空白设计",
  creditMade: (site) => `使用 Vizio 制作 · ${site}`,
  creditScan: "扫描二维码，打开这个设计",
};

// The pin setup code's comments. Code and identifiers stay ASCII and are not
// here; library calls quoted inside comments are.
export type BusKind = "avr" | "mega" | "esp32" | "esp32-c3" | "pico" | "linux";
export type SetupNote =
  | "both-directions"
  | "shifter"
  | "other-board"
  | "analog-only"
  | "no-internal-pullup"
  | "motor"
  | "pull-down"
  | "switch-over"
  | "switch-far-side"
  | "input-only"
  | "mixed-switch";

export interface PinSetupMessages {
  designLine(name: string): string;
  boardLine(name: string): string;
  madeBy: string;
  /** Only used when the design has problems or to-finish notes (one of them at least). */
  countLine(problems: number, todos: number): string;
  /** A part and one of its pins. */
  connects(part: string, pin: string): string;
  /** A list of connection texts on one line. */
  list(items: string[]): string;
  /**
   * `board` is the other board's pin, `about` the partner pin a note names
   * (both as connection texts); `pullDownMax` the largest pull-down resistor
   * in kΩ that holds the pin low, where a source limits it (RP2350 erratum E9).
   */
  note(note: SetupNote, p: { number: string; board?: string; about?: string; pullDownMax?: number | null }): string;
  unnumbered(pins: string[]): string;
  /** `sda`/`scl` are constant names, or null when they can't be told. */
  i2c(kind: BusKind, sda: string | null, scl: string | null): string;
  /** Raspberry Pi 5: SDA and SCL on a Linux I²C bus with a known number. */
  i2cPi(bus: number): string;
  /** RDK boards: SDA and SCL on one controller, as printed (I2C5); the bus number is looked up. */
  i2cController(controller: string): string;
  /** SDA and SCL on two different controllers. */
  i2cSplit(sda: string, scl: string): string;
  /** One of a board's several serial ports: the constants on it, the overlay that turns it on, its device. */
  uartPort(names: string[], overlay: string, device: string): string;
  /** A part whose serial pins sit on different ports (`ports`: "UART2", "UART3"). */
  uartSplit(part: string, ports: string[]): string;
  /** One line wired, the other (`missing`) not. */
  i2cMissing(missing: "SDA" | "SCL"): string;
  uart(kind: BusKind): string;
  /** SPI lines wired; `pins` are the constant names of SCK, MOSI and MISO, or null when one can't be told. */
  spi(kind: BusKind, pins: { sck: string | null; mosi: string | null; miso: string | null }): string;
  /** Raspberry Pi 5: SPI0 is off until it is turned on. */
  spiPi: string;
  nothingWired: string;
  yourCode: string;
}

const pinEn: PinSetupMessages = {
  designLine: (name) => `Design: ${name}`,
  boardLine: (name) => `Board: ${name}`,
  madeBy: "Made by Vizio from your wiring. Check each pin against your board before running.",
  countLine: (problems, todos) => {
    const parts = [
      problems ? `${problems} ${problems === 1 ? "problem" : "problems"}` : "",
      todos ? `${todos} to finish` : "",
    ].filter(Boolean);
    const it = problems + todos === 1 ? "it" : "them";
    return `This design still has ${parts.join(" and ")}. ${problems ? "Fix" : "Finish"} ${it} first.`;
  },
  connects: (part, pin) => `${part} · ${pin}`,
  list: (items) => items.join(", "),
  note: (note, p) => {
    switch (note) {
      case "both-directions":
        return "this pin's net has both inputs and outputs: set the mode yourself";
      case "shifter":
        return "goes through the level shifter; set the mode for the part on the other side";
      case "other-board":
        return `connects to ${p.board}`;
      case "analog-only":
        return `analog input only: use analogRead(${p.number})`;
      case "no-internal-pullup":
        return "no internal pull-up here: add a 10 kΩ pull-up resistor";
      case "motor":
        return "a motor is wired straight to this pin; see the warning in Vizio";
      case "pull-down":
        return p.pullDownMax
          ? `add a pull-down resistor of ${p.pullDownMax} kΩ or less to GND (RP2350 erratum E9)`
          : "add a 10 kΩ pull-down resistor to GND";
      case "switch-over":
        return "wire the switch's other side to GND instead (then use a pull-up): that supply is more than this pin can take";
      case "switch-far-side":
        return "wire the button's other side to GND (then use a pull-up) or to a supply (then add a pull-down)";
      case "input-only":
        return `input-only pin: it can't drive ${p.about}`;
      case "mixed-switch":
        return "this pin's net mixes a button and other parts: set the mode yourself";
    }
  },
  unnumbered: (pins) => `not in this code (no pin number to use): ${pins.join(", ")}`,
  i2c: (kind, sda, scl) => {
    switch (kind) {
      case "avr":
        return "I2C: Wire.begin() uses A4 (SDA) and A5 (SCL)";
      case "mega":
        return "I2C: Wire.begin() uses D20 (SDA) and D21 (SCL)";
      case "esp32":
      case "esp32-c3":
        return sda && scl
          ? `I2C: Wire.begin(${sda}, ${scl});`
          : "I2C: Wire.begin(sda, scl) takes the pins you wired";
      case "pico":
        return `I2C: machine.I2C(bus, sda=Pin(${sda ?? "sda"}), scl=Pin(${scl ?? "scl"})): check which I2C bus (0 or 1) these pins belong to on the Pico pinout`;
      case "linux":
        return "I2C: run `ls /dev/i2c*` to find the bus";
    }
  },
  i2cPi: (bus) =>
    `I2C: SDA and SCL are on I2C bus ${bus} (i2c_arm). Turn on I2C in raspi-config; the device is /dev/i2c-${bus}. gpiozero has no I2C: use smbus2, e.g. SMBus(${bus})`,
  i2cController: (controller) =>
    `I2C: SDA and SCL are on the board's ${controller} controller; run \`ls /dev/i2c*\` to find its bus number`,
  i2cSplit: (sda, scl) => `SDA is on ${sda} and SCL is on ${scl}: both lines must be on the same bus.`,
  uartPort: (names, overlay, device) =>
    `serial: ${names.join(" and ")} ${names.length === 1 ? "is" : "are"} on the port ${device}. Turn it on by adding the line dtoverlay=${overlay} to /boot/firmware/config.txt, then restart`,
  uartSplit: (part, ports) =>
    `${part} has serial pins on ${ports.join(" and ")}: its TX and RX must be on the same port.`,
  i2cMissing: (missing) =>
    `I2C: ${missing} is not wired yet: an I2C bus needs both SDA and SCL`,
  uart: (kind) => {
    switch (kind) {
      case "avr":
        return "serial: Serial uses D0 and D1; other pins need SoftwareSerial";
      case "mega":
        return "serial: Serial uses D0 and D1; Serial1 is D19 (RX) and D18 (TX), Serial2 is D17 (RX) and D16 (TX), Serial3 is D15 (RX) and D14 (TX)";
      case "esp32-c3":
        return "serial: start Serial1 on the pins you wired, e.g. Serial1.begin(9600, SERIAL_8N1, rxPin, txPin); this chip has no Serial2";
      case "esp32":
        return "serial: start Serial1 or Serial2 on the pins you wired, e.g. Serial2.begin(9600, SERIAL_8N1, rxPin, txPin)";
      case "pico":
        return "serial: machine.UART(bus, tx=Pin(..), rx=Pin(..)): check which UART (0 or 1) these pins belong to on the Pico pinout";
      case "linux":
        return "serial: run `ls /dev/tty*` to find the port";
    }
  },
  spi: (kind, p) => {
    switch (kind) {
      case "avr":
        return "SPI: SPI.begin() uses D11 (MOSI), D12 (MISO) and D13 (SCK); chip select can be any pin set as an output";
      case "mega":
        return "SPI: SPI.begin() uses D51 (MOSI), D50 (MISO) and D52 (SCK); chip select can be any pin set as an output";
      case "esp32":
      case "esp32-c3":
        return p.sck && p.mosi && p.miso
          ? `SPI: SPI.begin(${p.sck}, ${p.miso}, ${p.mosi});`
          : "SPI: SPI.begin(sck, miso, mosi) takes the pins you wired";
      case "pico":
        return `SPI: machine.SPI(bus, sck=Pin(${p.sck ?? "sck"}), mosi=Pin(${p.mosi ?? "mosi"}), miso=Pin(${p.miso ?? "miso"})): check which SPI bus (0 or 1) these pins belong to on the Pico pinout`;
      case "linux":
        return "SPI: run `ls /dev/spidev*` to find the device; open it with the spidev module";
    }
  },
  spiPi:
    "SPI: SPI0 is off by default: turn on SPI in raspi-config, then run `ls /dev/spidev*` to find the device; open it with the spidev module",
  nothingWired: "No pin on this board is wired to another part yet.",
  yourCode: "your code here",
};

const pinZh: PinSetupMessages = {
  designLine: (name) => `设计：${name}`,
  boardLine: (name) => `主板：${name}`,
  madeBy: "由 Vizio 根据你的接线生成。运行前请对照你的主板检查每个引脚。",
  countLine: (problems, todos) => {
    const then = problems ? "请先解决。" : "请先完成。";
    if (problems && todos) return cn`这个设计还有${problems} 个问题和${todos} 项待完成，${then}`;
    return problems ? cn`这个设计还有${problems} 个问题，${then}` : cn`这个设计还有${todos} 项待完成，${then}`;
  },
  connects: (part, pin) => `${part} · ${pin}`,
  list: (items) => items.join("、"),
  note: (note, p) => {
    switch (note) {
      case "both-directions":
        return "这个引脚连接的线路上既有输入也有输出：请自己设置模式";
      case "shifter":
        return "经过电平转换器；请为另一侧的元件设置模式";
      case "other-board":
        return `连接到 ${p.board}`;
      case "analog-only":
        return `只能做模拟输入：请使用 analogRead(${p.number})`;
      case "no-internal-pullup":
        return "这里没有内部上拉：请外接 10 kΩ 上拉电阻";
      case "motor":
        return "电机直接接在这个引脚上；请看 Vizio 里的警告";
      case "pull-down":
        return p.pullDownMax
          ? `请外接不大于 ${p.pullDownMax} kΩ 的下拉电阻到 GND（RP2350 勘误 E9）`
          : "请外接 10 kΩ 下拉电阻到 GND";
      case "switch-over":
        return "请改把开关的另一侧接到 GND（然后使用上拉）：那个电源超出了这个引脚能承受的电压";
      case "switch-far-side":
        return "请把按钮的另一侧接到 GND（然后使用上拉）或接到电源（然后外接下拉电阻）";
      case "input-only":
        return cn`这是只能输入的引脚：它无法驱动${p.about ?? ""}`;
      case "mixed-switch":
        return "这个引脚连接的线路上既有按钮也有其他元件：请自己设置模式";
    }
  },
  unnumbered: (pins) => `不在这份代码里（没有可用的引脚编号）：${pins.join("、")}`,
  i2c: (kind, sda, scl) => {
    switch (kind) {
      case "avr":
        return "I2C：Wire.begin() 使用 A4（SDA）和 A5（SCL）";
      case "mega":
        return "I2C：Wire.begin() 使用 D20（SDA）和 D21（SCL）";
      case "esp32":
      case "esp32-c3":
        return sda && scl
          ? `I2C：Wire.begin(${sda}, ${scl});`
          : "I2C：Wire.begin(sda, scl) 使用你接线的引脚";
      case "pico":
        return `I2C：machine.I2C(bus, sda=Pin(${sda ?? "sda"}), scl=Pin(${scl ?? "scl"}))。请对照 Pico 引脚图，确认这些引脚属于哪条 I2C 总线（0 或 1）。`;
      case "linux":
        return "I2C：运行 `ls /dev/i2c*` 查找总线";
    }
  },
  i2cPi: (bus) =>
    `I2C：SDA 和 SCL 在 I2C 总线 ${bus}（i2c_arm）上。请在 raspi-config 里打开 I2C；设备是 /dev/i2c-${bus}。gpiozero 没有 I2C 功能：请使用 smbus2，例如 SMBus(${bus})`,
  i2cController: (controller) =>
    `I2C：SDA 和 SCL 在主板的 ${controller} 控制器上；运行 \`ls /dev/i2c*\` 查找它的总线编号`,
  i2cSplit: (sda, scl) => `SDA 在 ${sda} 上，SCL 在 ${scl} 上：两条信号线必须在同一条总线上。`,
  uartPort: (names, overlay, device) =>
    `串口：${names.join(" 和 ")} 在端口 ${device} 上。在 /boot/firmware/config.txt 里加上一行 dtoverlay=${overlay}，然后重启，就能打开它`,
  uartSplit: (part, ports) => `${part} 的串口引脚分别在 ${ports.join(" 和 ")} 上：它的 TX 和 RX 必须在同一个端口上。`,
  i2cMissing: (missing) => `I2C：${missing} 还没有连接：I2C 总线需要 SDA 和 SCL 两条信号线`,
  uart: (kind) => {
    switch (kind) {
      case "avr":
        return "串口：Serial 使用 D0 和 D1；其他引脚需要 SoftwareSerial";
      case "mega":
        return "串口：Serial 使用 D0 和 D1；Serial1 是 D19（RX）和 D18（TX），Serial2 是 D17（RX）和 D16（TX），Serial3 是 D15（RX）和 D14（TX）";
      case "esp32-c3":
        return "串口：在你接线的引脚上启动 Serial1，例如 Serial1.begin(9600, SERIAL_8N1, rxPin, txPin)；这款芯片没有 Serial2";
      case "esp32":
        return "串口：在你接线的引脚上启动 Serial1 或 Serial2，例如 Serial2.begin(9600, SERIAL_8N1, rxPin, txPin)";
      case "pico":
        return "串口：machine.UART(bus, tx=Pin(..), rx=Pin(..))。请对照 Pico 引脚图，确认这些引脚属于哪个 UART（0 或 1）。";
      case "linux":
        return "串口：运行 `ls /dev/tty*` 查找端口";
    }
  },
  spi: (kind, p) => {
    switch (kind) {
      case "avr":
        return "SPI：SPI.begin() 使用 D11（MOSI）、D12（MISO）和 D13（SCK）；片选可以用任何设为输出的引脚";
      case "mega":
        return "SPI：SPI.begin() 使用 D51（MOSI）、D50（MISO）和 D52（SCK）；片选可以用任何设为输出的引脚";
      case "esp32":
      case "esp32-c3":
        return p.sck && p.mosi && p.miso
          ? `SPI：SPI.begin(${p.sck}, ${p.miso}, ${p.mosi});`
          : "SPI：SPI.begin(sck, miso, mosi) 使用你接线的引脚";
      case "pico":
        return `SPI：machine.SPI(bus, sck=Pin(${p.sck ?? "sck"}), mosi=Pin(${p.mosi ?? "mosi"}), miso=Pin(${p.miso ?? "miso"}))。请对照 Pico 引脚图，确认这些引脚属于哪条 SPI 总线（0 或 1）。`;
      case "linux":
        return "SPI：运行 `ls /dev/spidev*` 查找设备；用 spidev 模块打开它";
    }
  },
  spiPi: "SPI：SPI0 默认关闭：请在 raspi-config 里打开 SPI，然后运行 `ls /dev/spidev*` 查找设备；用 spidev 模块打开它",
  nothingWired: "这块主板上还没有引脚连接到其他元件。",
  yourCode: "在这里写你的代码",
};

export const pinSetupMessages: Record<Lang, PinSetupMessages> = { en: pinEn, zh: pinZh };

export const exportMessages: Record<Lang, ExportMessages> = { en, zh };

// The KiCad schematic export (src/export/kicad.ts): the note written on the
// sheet and its title block (the Export menu's item is ui.ts's exportMenu.kicad,
// kept out of this module so the menu loads none of it). Part names, pin
// labels, port labels and cable names are passed in as printed.
export interface KicadMessages {
  /** The sheet note's line under the design's name. */
  exported(date: string): string;
  /** Pin numbers are Vizio's pin ids, so a footprint must be checked against them. */
  pinNumbers: string;
  /** How the sheet joins pins. */
  labels: string;
  /** Before the list of cables, when the design has any. */
  cablesHead: string;
  /** One cable: its type's name and its two ends ("<part> <port>"). */
  cable(name: string, a: string, b: string): string;
  /** After a cable whose lines Vizio joins at no pin. */
  cableNoPins: string;
  /** Placed parts Vizio has no data for, left off the sheet. */
  leftOut(names: string[]): string;
  /** The title block's comment. */
  titleComment: string;
}

const kicadEn: KicadMessages = {
  exported: (date) => `Exported from Vizio on ${date}`,
  pinNumbers:
    "Pin numbers are Vizio's pin ids, not footprint pad numbers. Check every pin against the part's datasheet when you give it a footprint.",
  labels: "Pins are joined by net labels: labels with the same name are one net.",
  cablesHead: "Cables (only their power and ground lines are joined here; their signal lines are not on this sheet):",
  cable: (name, a, b) => `${name}: ${a} to ${b}`,
  cableNoPins: " (joins no pin here)",
  leftOut: (names) => `Left out, because Vizio has no data for them: ${names.join(", ")}`,
  titleComment: "Exported from Vizio. Pin numbers are Vizio pin ids, not footprint pads.",
};

const kicadZh: KicadMessages = {
  exported: (date) => `${date} 从 Vizio 导出`,
  pinNumbers: "引脚编号是 Vizio 的引脚 ID，不是封装焊盘编号。给元件指定封装时，请对照元件的数据手册逐个检查引脚。",
  labels: "引脚通过网络标签连接：名称相同的标签属于同一个网络。",
  cablesHead: "线缆（这里只连接了它们的电源线和 GND 线；信号线不在这张原理图上）：",
  cable: (name, a, b) => `${name}：${a} 到 ${b}`,
  cableNoPins: "（这里没有连接任何引脚）",
  leftOut: (names) => `已略去，因为 Vizio 没有这些元件的数据：${names.join("、")}`,
  titleComment: "从 Vizio 导出。引脚编号是 Vizio 的引脚 ID，不是封装焊盘。",
};

export const kicadMessages: Record<Lang, KicadMessages> = { en: kicadEn, zh: kicadZh };
