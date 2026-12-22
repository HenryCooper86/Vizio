// Chinese text for every catalog part, keyed by part id: the description,
// each setting's label, help and option labels, each port's label, socket
// nouns, pin to-do fixes and tie names. Part names, pin labels and port type
// labels stay as printed, so they are not here. Every figure is copied from
// the English as written there; brand, chip and product names stay as
// printed. The English is the part's own data in src/parts/defs.
//
// Number settings: the English label carries its unit ("Capacity (mAh)")
// and the card adds the unit again. The Chinese label leaves the unit to the
// card ("容量" → "容量（mAh）"), since the value is always shown with it.

import type { Category } from "../parts/types";

export type PartZh = {
  description: string;
  /** By setting id; `options` by option value, for choice settings only. */
  settings?: Record<string, { label: string; help: string; options?: Record<string, string> }>;
  /** Port labels by port id. */
  ports?: Record<string, string>;
  /** By port id, for ports with a `socketNoun`. */
  socketNouns?: Record<string, { kind: string; takes: string }>;
  /** By pin id, for pins with a `todoFix`; "{pins}" stays for the pin list. */
  todoFix?: Record<string, string>;
  /** By the tie group's first pin id, as in `tieNames`. */
  tieNames?: Record<string, string>;
};

export const CATEGORIES_ZH: Record<Category, string> = {
  Boards: "主板",
  Motors: "电机",
  Drivers: "驱动板",
  Sensors: "传感器",
  Displays: "显示屏",
  Power: "电源",
  Helpers: "辅助模块",
};

// Shared by boards with the same "Powered by USB" setting and the same help.
/** 地址设置的八种焊法：A0、A1、A2 哪几个焊上了。 */
const jumperedZh = (base: number, step: 1 | -1, chip = "") =>
  Object.fromEntries(
    Array.from({ length: 8 }, (_, n) => {
      const a = `0x${(base + step * n).toString(16).toUpperCase()}`;
      const on = ["A0", "A1", "A2"].filter((_, i) => n & (1 << i));
      return [a, `${a}（${chip}${on.length ? `焊接 ${on.join("、")}` : "跳线都不焊"}）`];
    }),
  );
const usbFromBatteryOrVin = {
  usb: { label: "由 USB 供电", help: "当主板由电池或 VIN 引脚供电时，请关闭此项。" },
};
const usbFromBatteryOrRegulator = {
  usb: { label: "由 USB 供电", help: "当主板由连接到其 5V 或 3V3 引脚的电池或稳压器供电时，请关闭此项。" },
};
const usbOrHeader = (board: string) => ({
  usb: {
    label: "由 USB 供电",
    help: `${board} 由其 USB-C 电源供电时请打开。通过排针上的 5V 引脚供电时请关闭。`,
  },
});

// Shared by the AA packs (src/parts/defs/aa-cells.ts).
const AA_SETTINGS = {
  cells: {
    label: "电池类型",
    help: "可充电 NiMH 电池每节 1.2 V，而不是 1.5 V，所以电池组的电压更低。",
    options: { alkaline: "碱性（1.5 V）", nimh: "可充电 NiMH（1.2 V）" },
  },
  capacityMah: {
    label: "容量",
    help: "请填写单节电池的 mAh：电池串联时电压相加，mAh 不相加。NiMH 电池请按电池上印的容量填写。碱性电池在机器人的工作电流下大约只有 1,700 mAh，远低于印的数值，所以碱性电池请保持 1,700。",
  },
};

const CAMERA_CONNECTOR = { cam: "摄像头连接器" };
const GMSL_SOCKET = { kind: "GMSL", takes: "摄像头" };

export const PARTS_ZH: Record<string, PartZh> = {
  "arduino-uno-r3": {
    description: "官方 Arduino Uno Rev3，采用 ATmega328P 芯片，5 V 逻辑电平，带一个 USB-B 接口。",
    settings: usbFromBatteryOrVin,
  },
  "esp32-devkitc": {
    description:
      "Espressif 的 ESP32-DevKitC V4（即 DevKitC-32E，搭载 ESP32-WROOM-32E 模组；引脚与较早的 WROOM-32 版本相同），3.3 V 逻辑电平，带一个 micro-USB 接口。它的引脚不耐受 5 V。",
    settings: usbFromBatteryOrRegulator,
  },
  "raspberry-pi-5": {
    description:
      "Raspberry Pi 5（任意内存容量），带 40 针 GPIO 排针、USB-C 电源接口、两个 22 针摄像头/显示屏接口（CAM/DISP 0 和 1）和两个 Micro HDMI 接口（HDMI0 和 HDMI1）。它的 GPIO 引脚为 3.3 V，不耐受 5 V。",
    settings: {
      usb: {
        label: "由 USB 供电",
        help: "Pi 由其 USB-C 电源供电时请打开。通过排针上的 5V 引脚供电时请关闭。",
      },
    },
    ports: { usb: "USB-C 电源接口", cam0: "CAM/DISP 0", cam1: "CAM/DISP 1", hdmi0: "HDMI0", hdmi1: "HDMI1" },
  },
  "rdk-x5": {
    description:
      "D-Robotics RDK X5 开发板（Sunrise 5 芯片；4GB 或 8GB），带 40 针排针、USB-C 电源接口（5 V、5 A 电源适配器）、两个 22 针 MIPI 摄像头接口（CAM1 和 CAM2）、4 针 PoE 排针和 HDMI 接口。它的 GPIO 引脚为 3.3 V，不耐受 5 V。价格为 4GB 版本。",
    settings: usbOrHeader("RDK X5"),
    ports: { usb: "USB-C 电源接口", cam1: "CAM1", cam2: "CAM2", poe: "PoE", hdmi: "HDMI" },
  },
  "rdk-x3": {
    description:
      "D-Robotics RDK X3 开发板（2.0 版硬件，Sunrise 3 芯片；2GB 或 4GB），带 40 针排针、USB-C 电源接口（5 V、3 A 电源适配器）、24 针 MIPI CSI 摄像头接口和 HDMI 接口。它的 GPIO 引脚为 3.3 V，不耐受 5 V。价格为 2GB 版本。",
    settings: usbOrHeader("RDK X3"),
    ports: { usb: "USB-C 电源接口", cam: "MIPI CSI", hdmi: "HDMI" },
  },
  "rdk-x3-module": {
    description:
      "D-Robotics RDK X3 Module（Sunrise 3 芯片），装在它的官方载板 RDK X3 MD Carrier Board 上，带载板的 40 针排针、12 V DC 输入（12 V、2 A 电源适配器）、三个摄像头接口（CAM0 和 CAM2 为 15 针，CAM1 为 24 针）和 HDMI 接口。排针的 GPIO 引脚默认为 3.3 V，插上电平跳线帽并使用 1.8 V 启动固件时为 1.8 V，都不耐受 5 V。价格为 2GB、32GB eMMC 无线版模组（RDK X3 MD 102032），含载板。",
    settings: {
      io: {
        label: "排针逻辑电平",
        help: "载板上的 IO 电平选择排针把 40 针排针的信号设为 3.3 V（出厂设置）或 1.8 V。1.8 V 需要 1.8 V 启动固件，并把跳线帽插在 VREF 和 1.8V 上。",
        options: { "3.3": "3.3 V", "1.8": "1.8 V" },
      },
      supply: {
        label: "由独立电源供电",
        help: "载板由它自带的 12 V DC 电源适配器供电时请打开。由本设计中的电源连接它的 DC+ 和 DC− 引脚供电时请关闭。",
      },
      u112: {
        label: "U112 已插跳线帽",
        help: "U112 上插有跳线帽时请打开，这样 40 针排针的 5V 引脚可以用 5 V 电源给主板供电。使用 12 V 电源适配器之前，请先拔掉这个跳线帽。",
      },
    },
    ports: { cam0: "CAM0", cam1: "CAM1", cam2: "CAM2", hdmi: "HDMI" },
  },
  "rdk-s100": {
    description:
      "D-Robotics RDK S100 开发者套件（S100 芯片；80 TOPS、12GB 版本，或排针相同的 24GB 版 S100P），带 40 针主排针、16 针 MCU 排针（实时 MCU 域的引脚）、12–20 V DC 输入（6.0 × 2.5 mm DC 插座）、摄像头扩展接口（J25，可接 RDK S100 Camera Expansion Board）和 HDMI 接口（J21）。所有排针信号都是 3.3 V，不耐受 5 V。价格为 80 TOPS 套件，含它的电源 12 V Power Supply。",
    settings: {
      sw: {
        label: "40PIN 开关（SW6）",
        help: "SW6 拨码开关的 40PIN 位。拨到左边（出厂设置）时，I2C5 接到 3 号和 5 号引脚；拨到右边时，UART2 接到 8 号和 10 号引脚，这还需要在设备树中启用 UART2。此时另一对引脚不连接。",
        options: { i2c: "I2C5 在 3 号和 5 号引脚", uart: "UART2 在 8 号和 10 号引脚" },
      },
      pcm: {
        label: "PCM0 开关（SW6）",
        help: "SW6 拨码开关的 PCM0 位。拨到左边（视为出厂设置）时，PCM0 交给 Wi-Fi 模块的蓝牙音频；拨到右边时，它接到排针的 12、35、38 和 40 号引脚，否则这些引脚不连接。",
        options: { wifi: "M.2 E Key（Wi-Fi 模块）", header: "40PIN（12、35、38、40 号引脚）" },
      },
      supply: {
        label: "由独立电源供电",
        help: "RDK S100 由不在本设计中的自带 12–20 V DC 电源适配器供电时请打开。由本设计中的电源接入它的 DC 插座，或连接它的 DC+ 和 DC− 引脚供电时，请关闭。",
      },
    },
    ports: { jack: "DC 插座", j25: "摄像头接口（J25）", hdmi: "HDMI" },
  },
  "pi-pico-2": {
    description:
      "Raspberry Pi Pico 2（RP2350，不是 Pico 2 W），带 40 个边缘引脚和一个 micro-USB 接口。它的 GPIO 引脚为 3.3 V；请按不耐受 5 V 对待。",
    settings: {
      usb: { label: "由 USB 供电", help: "当主板由连接到其 VSYS 或 VBUS 引脚的电池或电源供电时，请关闭此项。" },
    },
  },
  "esp32-s3-devkitc-1": {
    description:
      "Espressif 的 ESP32-S3-DevKitC-1 v1.1，搭载 ESP32-S3-WROOM-1-N16R8 模组（16 MB 闪存、8 MB 八线 PSRAM，PSRAM 占用 GPIO35–37），3.3 V 逻辑电平，带两个 micro-USB 接口。它的引脚不耐受 5 V。",
    settings: usbFromBatteryOrRegulator,
  },
  "arduino-nano": {
    description:
      "经典款 Arduino Nano（SKU A000005，Nano 3.x），采用 ATmega328P 芯片，5 V 逻辑电平，带一个 Mini-B USB 接口。A6 和 A7 只能作模拟输入。",
    settings: usbFromBatteryOrVin,
  },
  "arduino-mega-2560-r3": {
    description:
      "官方 Arduino Mega 2560 Rev3，采用 ATmega2560 芯片，5 V 逻辑电平，有 54 个数字引脚、16 个模拟输入、四个硬件串口和一个 USB-B 接口。",
    settings: usbFromBatteryOrVin,
  },
  "raspberry-pi-4": {
    description:
      "Raspberry Pi 4 Model B（任意内存容量），带 40 针 GPIO 排针、USB-C 电源接口、一个 15 针摄像头接口（CAMERA）和两个 Micro HDMI 接口（HDMI0 和 HDMI1）。它的 GPIO 引脚为 3.3 V，不耐受 5 V。主串口被蓝牙芯片占用，所以引脚设置代码会关闭蓝牙（dtoverlay=disable-bt），把这个串口放到 GPIO14 和 GPIO15 上。",
    settings: {
      usb: {
        label: "由 USB 供电",
        help: "Pi 由其 USB-C 电源供电时请打开。通过排针上的 5V 引脚供电时请关闭。",
      },
    },
    ports: { usb: "USB-C 电源接口", cam: "CAMERA (CSI)", hdmi0: "HDMI0", hdmi1: "HDMI1" },
  },
  "pi-pico-w": {
    description:
      "Raspberry Pi Pico W（RP2040，带 Wi-Fi 和蓝牙，不是 Pico 2 W），带 40 个边缘引脚和一个 micro-USB 接口。它的 GPIO 引脚为 3.3 V；请按不耐受 5 V 对待。GP23、GP24、GP25 和 GP29 被无线芯片占用，没有引到边缘，板上的 LED 也由无线芯片驱动。",
    settings: {
      usb: { label: "由 USB 供电", help: "当主板由连接到其 VSYS 或 VBUS 引脚的电池或电源供电时，请关闭此项。" },
    },
  },
  "esp32-c3-devkitm-1": {
    description:
      "Espressif 的 ESP32-C3-DevKitM-1，搭载 ESP32-C3-MINI-1 模组（4 MB 闪存，RISC-V，Wi-Fi 和低功耗蓝牙），3.3 V 逻辑电平，带一个 micro-USB 接口。它的引脚不耐受 5 V。",
    settings: usbFromBatteryOrRegulator,
  },
  "tt-gear-motor": {
    description:
      "常见的黄色塑料 TT 减速直流电机（减速比约 1:48），额定 3–6 V。堵转时电流可达约 1.5 A，所以需要电机驱动板。",
  },
  sg90: {
    description: "Tower Pro SG90 9 g 微型舵机（及其常见仿制品），棕-红-橙三色引线，转动范围 180°，适用 4.8–6 V。",
  },
  mg90s: {
    description:
      "Tower Pro MG90S 9 g 金属齿轮微型舵机（及其常见仿制品），棕-红-橙三色引线，转动范围约 180°，适用 4.8–6 V。棕色是 GND，红色是 V+，橙色是信号。电机转动或堵转时电流可达几百毫安，所以要给它单独的电源，不要接主板的 5 V 引脚。",
  },
  mg996r: {
    description: "Tower Pro MG996R 大扭矩金属齿轮标准舵机，适用 4.8–7.2 V。堵转时电流可达 2.5 A，所以需要单独的电源。",
  },
  sts3215: {
    description:
      "Feetech STS3215 串行总线舵机，12 V 30 kg·cm 版本（ST-3215-C018；Waveshare 以 ST3215 Servo 的名称销售）。输入 4–14 V，堵转时电流可达 2.7 A。它的两个 3 针接口可以把多个舵机级联（菊花链）起来，每个舵机的线缆把电源传给下一个。",
    settings: {
      id: { label: "总线 ID", help: "这个舵机在总线上响应的 ID。同一条总线上的舵机 ID 必须各不相同；新舵机的 ID 为 1。" },
    },
    ports: { bus1: "总线 1", bus2: "总线 2" },
  },
  l298n: {
    description:
      "常见的红色 L298N 双 H 桥模块，板载 78M05 稳压器、一个 5V-EN 跳线帽和 ENA/ENB 跳线帽。它的输入为 5 V 逻辑电平，但 3.3 V 主板通常也能正常驱动。只有在电源不超过 12 V 时才保留 5V 跳线帽。",
    settings: {
      reg5v: {
        label: "已插 5V 稳压跳线帽",
        help: "插上时，+5V 端子是 5 V 输出（仅当 +12V 端的电源不超过 12 V 时）。拔掉时，+5V 需要单独的 5 V 电源。",
      },
      enJumpers: {
        label: "已插 ENA/ENB 跳线帽",
        help: "插上时，两个电机全速运转，ENA/ENB 不用接线。拔掉时，把 ENA 和 ENB 连接到 PWM 引脚来调速。",
      },
    },
  },
  tb6612fng: {
    description:
      "SparkFun 布局（16 针）的双路 TB6612FNG 电机驱动板，电机电压 4.5–13.5 V，逻辑电压 2.7–5.5 V。STBY 必须拉高，电机才会转。搭配 3.3 V 主板时，请用 3.3 V 给 VCC 供电——输入要达到 0.7 × VCC 才算高电平。",
  },
  "bus-servo-adapter": {
    description:
      "Waveshare Bus Servo Adapter (A)：用主板的 TX 和 RX 引脚（跳线帽插在 A）或电脑的 USB（跳线帽插在 B）驱动 Feetech ST/SC 串行总线舵机。舵机电源（ST 舵机为 9–12.6 V）接到它的 DC+/DC− 接线端子或旁边的 DC 插座（两者是同一个输入），再直接送到它的两个舵机接口。",
    settings: {
      jumper: {
        label: "跳线帽",
        help: "两个跳线帽插在哪里。插在 A 时，主板通过 TX 和 RX 驱动舵机。插在 B 时，电脑通过 USB-C 接口驱动舵机，TX 和 RX 不连接。",
        options: { a: "A：UART ~ SERVO", b: "B：USB ~ SERVO" },
      },
    },
    ports: { servo1: "舵机 1", servo2: "舵机 2" },
    todoFix: {
      "dc-plus": "插在它的 5.5 × 2.1 mm DC 插座上的电源与 DC+ 和 DC− 相通。在 Vizio 中，请画出这个电源，并把它连接到 {pins}。",
      "dc-minus": "插在它的 5.5 × 2.1 mm DC 插座上的电源与 DC+ 和 DC− 相通。在 Vizio 中，请画出这个电源，并把它连接到 {pins}。",
    },
  },
  "hc-sr04": {
    description:
      "经典的 5 V HC-SR04 超声波测距传感器（2–400 cm）。不是可用于 3.3 V 的 HC-SR04P：这款的 Echo 输出为 5 V，对 3.3 V 主板的引脚来说太高。",
  },
  "push-button-6mm": {
    description:
      "6x6 mm 4 脚轻触按键。每一侧的两个引脚（1 和 2、3 和 4）在内部始终相通；按下时两侧接通。把一侧接到主板引脚，另一侧接到 GND，并在代码里使用 INPUT_PULLUP（或另加一个 10 kΩ 电阻）。ESP32 的 GPIO34–39 没有内部上拉：请加一个 10 kΩ 电阻接到 3.3 V，或换用其他引脚。",
  },
  "limit-switch": {
    description:
      "带滚轮摇臂和三个焊接端子的超小型微动限位开关，常用作限位和碰撞检测：欧姆龙的 SS-01GL2，是 SS 系列中用于小信号的型号，常见的 KW12 微动开关与它相仿。摇臂松开时 COM 与 NC 相通，压下时 COM 与 NO 相通。作为主板输入时，把 COM 接到 GND，把 NO 接到开启了内部上拉（INPUT_PULLUP）的引脚；如果希望摇臂松开时引脚读到低电平，就改接 NC。欧姆龙给它的额定值是直流 30 V、0.1 A，所以它只用来传信号，不能用来开关电机。",
  },
  "ssd1306-oled-i2c": {
    description:
      "常见的 0.96 英寸 128x64 SSD1306 OLED 模块，4 个引脚，通过 I²C 通信，地址为 0x3C（个别为 0x3D）。大多数带 3.3 V 稳压器和 I²C 上拉电阻，可用 3.3 V 或 5 V 供电；请查看你手上的这块，因为有些板子只能用 3.3 V。SDA 和 SCL 接主板的 I²C 引脚（Uno 上是 A4 和 A5）。有些板子的 VCC 和 GND 位置相反，请按板上印的标记接线。",
    settings: {
      address: { label: "I²C 地址", help: "你的显示屏应答的地址：大多数是 0x3C，个别是 0x3D，扫描 I²C 就能知道。同一条总线上的两块要用不同的地址。", options: { "0x3C": "0x3C（大多数）", "0x3D": "0x3D（个别）" } },
    },
  },
  "ssd1306-oled-128x32-i2c": {
    description:
      "Waveshare 的 0.91 英寸 OLED 模块：128x32 像素，SSD1306 控制器，四个引脚，只支持 I²C，可用 3.3 V 或 5 V 供电（自带 3.3 V 稳压器）。地址是 SSD1306 的 0x3C（SA0 为高电平时是 0x3D），Waveshare 的页面没有写出这个地址。它的屏幕只有 0.96 英寸模块的一半高，所以程序必须把高度设为 32（只用控制器 64 行中的一半）。引脚按 Waveshare 资料页列出的顺序排列：VCC、GND、SDA、SCL（插座本身的顺序是 VCC、SDA、SCL、GND）；请按板上印的标记接线。",
  },
  "sh1106-oled-i2c": {
    description:
      "DisplayModule 的 DM-OLED13-637：1.3 英寸 128x64 单色 OLED，SH1106 控制器，四个引脚，通过 I²C 通信，地址为 0x3C（数据手册允许把控制器的 D/C# 引脚接高电平，此时为 0x3D）。供电 2.8 V 到 5.5 V；模块自带稳压器和 I²C 上拉电阻。SH1106 不是 SSD1306：它的显存有 132 列，所以显示的 128 列从第 2 列开始，而且只有页寻址。请使用 SH1106 的驱动（U8g2 的 SH1106、Adafruit 的 SH110X、luma.oled 的 sh1106），否则用 SSD1306 驱动画面会偏两个像素。请按板上印的标记接线。",
    settings: {
      address: { label: "I²C 地址", help: "显示屏应答的地址：出厂是 0x3C；把屏的 D/C# 线接高电平后是 0x3D。同一条总线上的两块要用不同的地址。", options: { "0x3C": "0x3C（出厂）", "0x3D": "0x3D（D/C# 接高电平）" } },
    },
  },
  "waveshare-oled-049-i2c": {
    description:
      "Waveshare 的 0.49 英寸 OLED 模块：64x32 像素，SSD1315 控制器（命令与 SSD1306 相同），15.5 x 13 mm 的小板，带四针 MX1.25 接口，只支持 I²C。它可用 3.3 V（Waveshare 的默认值）或 5 V 供电；板上有稳压器和电平转换开关，其 10 kΩ 上拉电阻接到 VCC，所以 SDA 和 SCL 空闲时的电平就是你给它供电的电压：3.3 V 主板请用 3.3 V 供电。它的 64 列位于控制器 128 列的中间，所以驱动必须加 32 列的偏移（MicroPython 的 ssd1306 对 64 宽的屏幕会这样做，luma.oled 的 ssd1315 也一样）。引脚按 Waveshare 的顺序排列：VCC、GND、SDA、SCL。地址默认是 SSD1315 的 0x3C（SA0 为高电平时是 0x3D）。",
  },
  "lcd-1602-i2c": {
    description:
      "背面焊好 I²C 转接板的 16x2 字符液晶屏（HD44780 型），只需四根线：GND、VCC、SDA、SCL。工作电压为 5 V。转接板是 PCF8574 端口扩展芯片，地址为 0x27（PCF8574AT 的板子是 0x3F；焊盘 A0–A2 可以改地址）。请转动背面的蓝色电位器，直到字符显示出来。用 5 V 供电时，它的输入要 3.5 V 才读作高电平，所以 3.3 V 主板需要电平转换器。",
    settings: {
      address: { label: "I²C 地址", help: "转接板的地址：0x27；如果芯片上写着 PCF8574AT，则是 0x3F。焊接 A0、A1、A2 焊盘会分别减去 1、2、4。同一条总线上的两块要用不同的地址。", options: { ...jumperedZh(0x27, -1), ...jumperedZh(0x3f, -1, "PCF8574AT，") } },
    },
  },
  ds3231: {
    description:
      "Adafruit 的 DS3231 实时时钟模块：带温度补偿的时钟，通过 I²C 保存日期和时间（地址 0x68，与 MPU-6050 的默认地址相同），供电范围 2.3 V 到 5.5 V；Vin 断电后由 CR1220 纽扣电池维持计时。SCL 和 SDA 上有接到 Vin 的 10 kΩ 上拉电阻。32K、SQW 和 RST 是开漏输出：要读取它们需要上拉电阻，而且都可以不接。",
  },
  "max7219-matrix": {
    description:
      "MAX7219 驱动模块上的 8x8 红色 LED 点阵，五个引脚：VCC、GND、DIN、CS、CLK。任意三个数字引脚都能驱动它。工作电压为 5 V：它的输入要 3.5 V 才读作高电平，所以 3.3 V 主板需要电平转换器。所有 LED 以最大亮度点亮时，电流可达 330 mA，主板的 5V 引脚再带上其他器件就不够了，所以请把亮度设低一些，或给它单独的 5 V 电源。另一侧的第二排排针把信号传给级联的下一个模块。",
  },
  "tm1637-display": {
    description:
      "Seeed 的 Grove 4 位数码管模块：四个 7 段数码管（带冒号），由 TM1637 驱动，四个引脚：GND、VCC、DIO、CLK。它不是 I²C：任意两个数字引脚就能传时钟和数据。工作电压 3.3 V 到 5.5 V，典型电流 27 mA，所有段点亮时最大 80 mA。亮度分 8 级。",
  },
  "max7219-digits": {
    description:
      "MAX7219 驱动的 8 位红色 7 段数码管模块，五个引脚：VCC、GND、DIN、CS、CLK。任意三个数字引脚都能驱动它。请用 5 V 供电：芯片需要 4.0 V 到 5.5 V，并且从 3.5 V 起才读作高电平，所以 3.3 V 主板的信号需要电平转换器（模块厂家给出的 3.3 V 低于芯片自己的范围）。所有段以最大亮度点亮时，电流可达 330 mA，主板的 5V 引脚再带上其他器件就不够了，所以请把亮度设低一些，或给它单独的电源。芯片可以自己译码（Code B：0 到 9、短横线、E、H、L、P），也可以直接接收段码。另一侧的第二排排针把信号传给级联的下一个模块。",
  },
  "ht16k33-alphanumeric": {
    description:
      "Adafruit 的 0.54 英寸四位字母数字显示屏及其 I²C 背板（产品 1911）：四个 14 段红色数码管，由 HT16K33 驱动，地址 0x70（A0、A1、A2 跳线分别加 1、2、4，最高 0x77）。VCC 供电 3 V 到 5 V；SCL 和 SDA 做了电平转换，可接 3 到 5 V 的逻辑电平，并带 10 kΩ 上拉电阻。亮度可分 16 级调节。板上的 VHi 引脚（STEMMA QT 版本上专给显示屏供 5 V）没有收录。没有 STEMMA QT 的旧版板子还要把 Vi2c 引脚接到主板的逻辑电平：Adafruit 说 Vi2c 和 VCC 都必须接上。3 V 的最低电压是 Adafruit 给出的板子数值；HT16K33 芯片自己的规格书给的是 4.5 V 到 5.5 V。",
    settings: {
      address: { label: "I²C 地址", help: "由背面的焊接跳线决定的地址：A0、A1、A2 分别给 0x70 加 1、2、4。同一条总线上的两块显示屏要用不同的地址。", options: jumperedZh(0x70, 1) },
    },
  },
  "epaper-2in13-v4": {
    description:
      "微雪的 2.13 英寸电子墨水屏 V4 版（250 x 122 像素，黑白，控制器为 SSD1680），使用 8 针接口：VCC、GND、DIN、CLK、CS、DC、RST、BUSY。DIN 和 CLK 接主板的 SPI 引脚（SPI 模式 0）；CS、DC、RST 接任意能输出信号的引脚；BUSY 由主板读取，芯片工作时为高电平。刷新一次约需 2 秒，断电后画面仍然保留。VCC 可接 3.3 V 或 5 V。",
  },
  "arducam-mini-2mp-plus": {
    description:
      "Arducam 的 Mini 2MP Plus（B0067）：OV2640 的 2 MP 传感器，带 8 MB 帧缓存，由一颗 SPI 芯片（ArduChip）接出，适合没有摄像头接口的主板。8 针排针依次为 CS、MOSI、MISO、SCLK、GND、VCC、SDA、SCL。SPI（模式 0，最高 8 MHz）传摄像头的命令和图像；I²C（传感器地址为 0x30，写地址 0x60）用来设置传感器，传感器必须先设置好才会输出图像。CS 接任意能输出信号的引脚；MOSI、MISO、SCLK 接主板的 SPI 引脚；SDA、SCL 接 I²C 引脚。VCC 接 3.3 V 到 5 V（约 70 mA）。所有引脚都能承受 5 V 逻辑电平。Vizio 的模拟器给出的是场景的一幅很小的合成图像，不是照片。",
  },
  "micro-oled-hdmi-kit": {
    description:
      "DisplayModule 的 0.71 英寸 micro OLED HDMI 套件，单屏，用于 AR 眼镜和头盔抬头显示：DM-OLEDC070-661 显示屏（Sony ECX335SN-6，1920 × 1080、60 Hz，亮度最高 3000 cd/m²）装在 DM-ADTTR-028-1 HDMI 转 LVDS 转接板上。它显示主板送到它 Micro HDMI 输入口的画面，例如 Raspberry Pi 的桌面；Raspberry Pi 4 或 5 需要一条 Micro HDMI 转 Micro HDMI 线缆，RDK 主板需要一条 Micro HDMI 转 HDMI 线缆。它的红色（+）和黑色（−）电源引线接 3.6–5 V，电源至少要能提供 800 mA。价格为显示屏和转接板合计。",
    ports: { hdmi: "Micro HDMI 输入" },
  },
  "st7735r-tft-128x160": {
    description:
      "Adafruit 的 1.8 英寸彩色液晶屏（ST7735R，128x160 像素），带 microSD 卡座，通过 SPI 连接，共十个引脚：Lite、MISO、SCLK、MOSI、TFT_CS、Card CS、D/C、RST、Vcc、GND。SCLK 和 MOSI 接主板的 SPI 引脚；TFT_CS、D/C 和 RST 接任意能输出信号的引脚。Vcc 供电 3–5 V：板上有电平转换器，所以 3.3 V 和 5 V 主板都能直接驱动它。Lite 是背光：把它接到一个在代码中设为高电平的主板引脚就会点亮，用 PWM 驱动可以调光（背光全亮时约 50 mA）。MISO 和 Card CS 只用于 microSD 卡，Vizio 用不到，请留空。",
    todoFix: {
      lite: "把 Lite 接到一个在代码中设为高电平的主板引脚来点亮背光，或接到 PWM 引脚来调光。",
    },
  },
  "st7789-tft-240x240": {
    description:
      "Adafruit 的 1.54 英寸 240x240 广视角彩色液晶屏（ST7789），带 microSD 卡座，通过 SPI 连接，共十二个引脚：Vin、3Vo、GND、SCK、MISO、MOSI、TFTCS、RST、DC、SDCS、Lite、TE。SCK 和 MOSI 接主板的 SPI 引脚；TFTCS 和 DC 接任意能输出信号的引脚。Vin 供电 3.3–5 V：板上有 3.3 V 稳压器（3Vo）和电平转换器，所以 3.3 V 和 5 V 主板都能直接驱动它。RST 可以不接（板子上电时会自己复位），背光（Lite）默认点亮：把 Lite 拉低可关闭背光，用 PWM 驱动可以调光。MISO 和 SDCS 只用于 microSD 卡，TE 是撕裂效应输出。Vizio 都用不到，请留空。",
  },
  "gc9a01-tft-round": {
    description:
      "微雪的 1.28 英寸圆形彩色液晶模块（GC9A01，240x240 像素，直径 32.4 mm），通过 SPI 连接，PH2.0 接口上有八个引脚：VCC、GND、DIN、CLK、CS、DC、RST、BL。DIN（MOSI）和 CLK（SCK）接主板的 SPI 引脚；CS、DC 和 RST 接任意能输出信号的引脚。VCC 供电 3.3–5 V：板上有 3.3 V 稳压器和电平转换器，所以 3.3 V 和 5 V 主板都能直接驱动它。BL 是背光，悬空时背光是亮的：用 PWM 引脚驱动可以调光。这个模块没有 MISO，也没有触摸。",
  },
  "ili9341-tft-touch": {
    description:
      "Adafruit 的 2.8 英寸彩色液晶屏（ILI9341，240x320 像素），带电阻式触摸屏和 microSD 卡座，使用 20 针排针（JP2）上的 SPI 模式：GND、Vin、3Vo、CLK、MISO、MOSI、CS、D/C、RST、Lite、Y+、X+、Y-、X-、IM3–IM0、CCS、CD。CLK 和 MOSI 接主板的 SPI 引脚；CS 和 D/C 接任意能输出信号的引脚。Vin 供电 3–5 V：板上有 3.3 V 稳压器（3Vo）和电平转换器，所以 3.3 V 和 5 V 主板都能直接驱动它。RST 可以不接（板子会自己复位），背光（Lite）默认点亮：把它拉低可关闭背光，用 PWM 驱动可以调光。MISO、CCS 和 CD 用于 microSD 卡。板子出厂设为 8 位接口：要用 SPI，就把 IM1、IM2 和 IM3 跳线焊上（不要焊 IM0），或者把这三个引脚接到 3Vo（不要接 5 V）；IM0 不用动。触摸引脚 Y+、X+、Y-、X- 是没有控制器的 4 线电阻屏：其中 Y+ 和 X- 接模拟输入，X+ 和 Y- 接数字引脚，照 Adafruit 的接线表。Vizio 的模拟器不模拟触摸。另一侧的 8 位排针不在这个元件里。",
    settings: {
      spiJumpers: {
        label: "IM1–IM3 跳线已焊上",
        help: "板子出厂设为 8 位接口。把 IM1、IM2 和 IM3 跳线焊上改为 SPI 后打开此项；不焊的话就保持关闭，把这三个引脚接到 3Vo。",
      },
    },
    todoFix: {
      im1: "把背面的 IM1、IM2 和 IM3 跳线焊上（不要焊 IM0）并在这个元件的设置里打开，或者把 {pins} 接到 3Vo。",
      im2: "把背面的 IM1、IM2 和 IM3 跳线焊上（不要焊 IM0）并在这个元件的设置里打开，或者把 {pins} 接到 3Vo。",
      im3: "把背面的 IM1、IM2 和 IM3 跳线焊上（不要焊 IM0）并在这个元件的设置里打开，或者把 {pins} 接到 3Vo。",
    },
  },
  "ssd1351-oled-128x128": {
    description:
      "Adafruit 的 1.5 英寸 128x128 16 位彩色 OLED（SSD1351），带 microSD 卡座，通过 SPI 连接，共十一个引脚：MOSI、SCK、DC、RESET、OLEDCS、SDCS、MISO、CD、3Vo、Vin、GND。SCK 和 MOSI 接主板的 SPI 引脚；OLEDCS、DC 和 RESET 接任意能输出信号的引脚。Vin 供电 3–5 V：板上有 3.3 V 稳压器（3Vo）、给屏幕升压的升压电路和电平转换器，所以 3.3 V 和 5 V 主板都能直接驱动它。OLED 没有背光；它的电流约 30 mA，点亮的像素越多电流越大。MISO、SDCS 和 CD 只用于 microSD 卡，Vizio 用不到，请留空。",
  },
  "ssd1331-oled-96x64": {
    description:
      "Adafruit 的 0.96 英寸 96x64 16 位彩色 OLED（SSD1331），带 microSD 卡座，通过 SPI 连接，共十个引脚：CD、MISO、MOSI、SCK、D/C、RST、OCS、SDCS、VCC、GND。SCK 和 MOSI 接主板的 SPI 引脚；OCS、D/C 和 RST 接任意能输出信号的引脚。VCC 供电 3.3–5 V：板上有 3.3 V 稳压器、给屏幕升压的升压电路和电平转换器，所以 3.3 V 和 5 V 主板都能直接驱动它。RST 在板上没有上拉，所以必须接线。OLED 没有背光；它的电流最大约 25 mA，点亮的像素越多电流越大。MISO、SDCS 和 CD 只用于 microSD 卡，Vizio 用不到，请留空。",
  },
  "sharp-memory-lcd-144x168": {
    description:
      "Adafruit 的 1.3 英寸夏普 Memory LCD 模块（LS013B7DH05，144 x 168 像素，黑白）：反射式屏幕，阳光下清晰可读，没有背光，耗电只有微安级（厂家页面给出：仅屏幕、以 1 Hz 刷新时为 12 µW，3.3 V 下 4 µA）。共九个引脚：Vin、3V3、GND、CLK、DI、CS、EMD、DISP、EIN。只有 CLK、DI 和 CS 传送图像：CLK 和 DI 接主板的 SPI 引脚，CS 是普通输出引脚，并且是高电平有效（与大多数 SPI 器件相反）。Vin 供电 3.3–5 V：板上有 3.3 V 稳压器（3V3）和电平转换器，所以 3.3 V 和 5 V 主板都能驱动它。屏幕只能写入、不能读回，所以程序要把整幅图像（3,024 字节）保存在内存里：Arduino Uno 和 Arduino Nano 的内存不够。DISP 在板上被上拉到 3.3 V（屏幕点亮；拉低则显示空白），EMD 和 EIN 被下拉；每次写入中的 VCOM 位会翻转液晶的极性，只有要接外部 60 Hz 的 EXTCOMIN 信号时才需要接 EMD 和 EIN。",
  },
  a4988: {
    description:
      "Pololu 风格的 A4988 步进电机驱动板及其常见仿制品（16 针），适用于 8–35 V 的电机和 3–5.5 V 的逻辑电平。请在 VMOT 和 GND 之间并联一个至少 47 µF 的电容，并在连接电机之前用电位器设定电流限值：不加散热片时每相约 1 A。1A/1B 是一个线圈，2A/2B 是另一个线圈。驱动板通电时，切勿插拔电机。RST 是悬空的，所以要把它接到 SLP。3.3 V 主板请把 VDD 接 3.3 V：输入脚需要 0.7 × VDD 才能读为高电平。",
    todoFix: {
      rst: "把 RST 接到 SLP 所在的网络，或者把两者都接到一个在代码中设为高电平的主板引脚。",
      slp: "把 RST 接到 SLP 所在的网络，或者把两者都接到一个在代码中设为高电平的主板引脚。",
    },
  },
  drv8825: {
    description:
      "Pololu 风格的 DRV8825 步进电机驱动板及其常见仿制品（16 针），适用于 8.2–45 V 的电机，不加散热片时每相约 1.5 A（加强散热时 2.2 A）。它没有逻辑电源引脚：逻辑部分由电机电源供电，可读取 2.2–5.25 V 的信号，所以 3.3 V 和 5 V 主板都能驱动它。请在 VMOT 和 GND 之间并联一个至少 47 µF 的电容，并在连接电机之前用电位器设定电流限值（限值的安培数 = 2 × VREF）。A1/A2 是一个线圈，B1/B2 是另一个线圈。驱动板通电时，切勿插拔电机。RST 和 SLP 在板上都被下拉，所以要把两者接到 3.3 V 或 5 V 引脚，或者接到一个设为高电平的主板引脚，否则电机不会动。FLT 是输出，出现故障时变为低电平；不读取它就不用接。M0、M1 和 M2 设定细分（全部悬空为整步）。",
    todoFix: {
      rst: "把 RST 和 SLP 接到 3.3 V 或 5 V 引脚，或者接到一个在代码中设为高电平的主板引脚；两者可以共用一个引脚。",
      slp: "把 RST 和 SLP 接到 3.3 V 或 5 V 引脚，或者接到一个在代码中设为高电平的主板引脚；两者可以共用一个引脚。",
    },
  },
  pca9685: {
    description:
      "Adafruit 的 16 路 12 位 PWM/舵机驱动板，基于 NXP PCA9685。主板通过 I²C（地址 0x40）控制它，它自己产生最多 16 路舵机信号，所有通道使用同一个频率。VCC 是它的逻辑电源，接 3.3 V 或 5 V，与主板的电平一致；V+ 是舵机电源（5–6 V），直通到每一路输出接口，芯片本身不使用它。",
    settings: {
      address: { label: "I²C 地址", help: "由板边的焊接跳线决定的地址：A0、A1、A2 分别给 0x40 加 1、2、4。同一条总线上的两块板要用不同的地址。", options: jumperedZh(0x40, 1) },
    },
  },
  drv8833: {
    description:
      "Adafruit 的 TI DRV8833 双 H 桥驱动板，可驱动两个小型直流电机（或一个步进电机），电压 2.7 到 10.8 V。板上的采样电阻把每个电机的电流限制在约 1 A。AIN1/AIN2 控制电机 A 的方向，BIN1/BIN2 控制电机 B 的方向；在为高电平的那个引脚上加 PWM 来调速。SLP 在板上被下拉，所以要把它接到一个设为高电平的引脚（或主板的逻辑电源），否则电机不会动。",
  },
  "nema17-stepper": {
    description:
      "4 线双极 NEMA 17 步进电机（17HS4401 一类），每个线圈约 1.7 A（2.8 V），每个线圈 1.65 Ω。A+ 和 A− 是一个线圈，B+ 和 B− 是另一个线圈。线的颜色因卖家而异，请用万用表找出每一对：同一个线圈的两根线之间读数为几欧姆，不同线圈的线之间不通。它需要步进电机驱动板，不能接到主板引脚上。请核对你那台电机上的标签。",
  },
  "n20-encoder-motor": {
    description:
      "小型 N20 金属减速电机（额定 6 V，1:50），尾部带磁编码器：两个霍尔传感器随电机转动输出脉冲，电机轴每转一圈 14 个计数，主板据此计算转速并判断方向。两根电机引线要接到电机驱动板，绝不能接到主板引脚。用主板自身的逻辑电压（3.3 V 或 5 V）给编码器供电，A 和 B 各接一个数字引脚。",
  },
  "hc05-bluetooth": {
    description:
      "HC-05 蓝牙串口模块，常见的 6 脚模块板（STATE、RXD、TXD、GND、VCC、EN）。供电 3.6–6 V（通常 5 V）。它的 RXD 和 TXD 是 3.3 V：5 V 主板的 TX 接到 RXD 前需要电平转换器，而它的 TXD 在 5 V 主板上可以直接读取。Uno 的 D0 和 D1 与 USB 共用；其他引脚可以用 SoftwareSerial。交叉连接：主板 TX 接 RXD，TXD 接主板 RX。",
  },
  nrf24l01: {
    description:
      "常见的 8 脚 nRF24L01+ 2.4 GHz 无线模块，天线印在板上，没有稳压器（GND、VCC、CE、CSN、SCK、MOSI、MISO、IRQ）。VCC 接 1.9–3.6 V，也就是主板的 3.3 V 引脚：VCC 接 5 V 会损坏它。VCC 为 3.3 V 时，它的输入能承受 5 V 信号，所以 5 V 主板可以直接驱动它。SCK、MOSI 和 MISO 接主板的 SPI 引脚，CE 和 CSN 接任意两个能发送信号的引脚；IRQ 可以不接。在靠近模块的 VCC 和 GND 之间加一个 10 µF 电容，可以让它传得更远。",
  },
  "relay-module-5v-1ch": {
    description:
      "常见的蓝色 1 路 5 V 继电器模块，使用 Songle SRD-05VDC-SL-C 继电器：一侧是 IN、VCC、GND，另一侧是 COM、NO、NC 接线端子。多数为低电平触发（IN 接 GND 时继电器吸合），“低”大约指 2 V 以下。在 3.3 V 主板上，用 5 V 供电的低电平触发模块可能无法可靠断开。继电器的转换触点额定值为 30 V 直流下 7 A。Vizio 只用于低压接线：请勿接入市电。",
  },
  "neopixel-ring-16": {
    description:
      "Adafruit 的 NeoPixel 圆环：十六颗 RGB 灯珠（WS2812B 或 SK6812，都从供电电压的 0.7 倍起读作高电平）排在直径 44.5 mm 的圆周上，可以做头盔或徽章的灯环。接法和灯带一样：+5V、GND 和一根接到 DIN 的数据线（板上印着 Power 5V DC、Ground、Data IN 和 Data Out，电源和地各有两个焊盘）；DOUT 把数据传给第二个灯环。每颗灯珠全白时最多 60 mA，所以一个灯环最多可达 960 mA。用 5 V 供电时，它的数据输入要 3.5 V 才读作高电平，所以 3.3 V 主板的信号要经过电平转换器。",
  },
  "ws2812b-strip": {
    description:
      "一条（或一根、一圈）WS2812B 可寻址 RGB 灯珠，也就是常说的 NeoPixel：三根线，+5V、GND 和接到 DIN 的一根数据线。每颗灯珠全白时最多 60 mA，所以请设置灯带上有多少颗灯珠。用 5 V 供电时，它的数据输入要 3.5 V 才读作高电平，所以 3.3 V 主板的信号要经过电平转换器。请在 +5V 和 GND 之间并联一个 500–1000 µF 的电容。",
    settings: { leds: { label: "灯珠数量", help: "灯带上有多少颗灯珠。每颗全白时最多 60 mA，平常使用约 20 mA。" } },
  },
  "led-5mm": {
    description:
      "普通的 5 mm 指示 LED，串联一个 330 Ω 电阻，作为一个零件。较长的引脚是 +（阳极）：把它接到一个主板引脚，设为高电平时点亮。较短的引脚是 −（阴极），接 GND。切勿不加电阻就把 LED 直接接在电源两端。",
  },
  "buzzer-ky006": {
    description:
      "KY-006 无源压电蜂鸣器模块：S 是信号，− 是地，中间的引脚没有连接。它自己没有振荡器，所以只有主板在 S 上送出方波时才会响（草图里用 tone()，Python 里用 PWM），在 2 kHz 附近最响。3.3 V 或 5 V 的引脚都能驱动它。",
  },
  "joystick-ky023": {
    description:
      "KY-023 双轴摇杆模块：两个 10 kΩ 电位器和一个按压开关。VRx 和 VRy 各输出一个在地和电源之间的电压，摇杆居中时是电源的一半，所以要接到模拟引脚。用主板自身的逻辑电压（3.3 V 或 5 V）供电。按下摇杆时 SW 接到地：读取时请打开主板的内部上拉。",
  },
  "potentiometer-10k": {
    description:
      "当作旋钮用的 10 kΩ 旋转电位器：1 脚接主板的逻辑电源，3 脚接 GND，2 脚（滑动端）接模拟引脚。转动旋钮时，滑动端的电压从 0 V 变到电源电压，所以要用主板自身的 3.3 V 或 5 V 供电，绝不能接更高的电压。",
  },
  "rotary-encoder-ky040": {
    description:
      "KY-040 式旋转编码器：一个可以一直转下去、带段落感的旋钮，下面还有一个按压开关。CLK 和 DT 是两路相差四分之一周期的信号，主板据此判断旋钮的转向；各接一个数字引脚。用主板自身的逻辑电压（3.3 V 或 5 V）给 + 供电。按下旋钮时 SW 接到地：读取时请打开主板的内部上拉。",
  },
  tcrt5000: {
    description:
      "4 针 TCRT5000 红外循迹传感器模块，带 LM393 比较器和阈值调节电位器（VCC、GND、DO、AO），适用 3.3–5 V。它的输出最高可到 VCC。",
  },
  "mpu6050-gy521": {
    description:
      "MPU-6050 6 轴陀螺仪和加速度计的 GY-521 模块，板载 3.3 V 稳压器，I²C 上拉到 3.3 V。用 5 V 给它供电；SDA 和 SCL 接到主板的 I²C 引脚。",
  },
  bno085: {
    description:
      "Adafruit 的 BNO085 九轴（9-DOF）模块：加速度计、陀螺仪和磁力计，芯片自带传感器融合，以四元数报告模块朝向（偏航、俯仰和横滚由它算出），是头部追踪用的传感器。I²C 地址 0x4A（DI 为高电平时是 0x4B），供电 3 V 到 5 V；SCL 和 SDA 带电平转换和 10 kΩ 上拉。P0 和 P1 引脚（以及它们的焊接跳线）决定接口，默认被下拉，也就是 I²C，请不要改动。排针上的 BT、P0、P1 和 CS 引脚用于其他接口，这里没有列出，也不用接。INT（低电平有效，数据就绪）和 RST（低电平有效）可以不接。芯片使用 SHTP 协议而不是寄存器，所以需要库，或者用控制台提供的辅助函数。",
  },
  bme280: {
    description:
      "Adafruit 的 Bosch BME280 模块，通过 I²C 测量温度、相对湿度和气压（地址 0x77；把 SDO 接到 GND 时为 0x76）。板上有 3.3 V 稳压器和电平转换，所以用主板自身的逻辑电压（3.3 V 或 5 V）给 Vin 供电。SCK 接主板的 SCL，SDI 接主板的 SDA。",
  },
  bh1750: {
    description:
      "带 ROHM BH1750 环境光传感器的 GY-302 模块，通过 I²C 测量光照度（单位为勒克斯；地址 0x23，ADDR 电压达到 0.7 × VCC 或更高时为 0x5C）。AZ-Delivery 的数据手册给出该模块的供电范围为 3.3 V 到 5 V。SCL 接主板的 SCL，SDA 接主板的 SDA。",
  },
  vl53l0x: {
    description:
      "Adafruit 的 ST VL53L0X 飞行时间测距模块，用一束小激光测量距离，通过 I²C 通信（地址 0x29）。板上有 2.8 V 稳压器，所以用主板自身的逻辑电压（3.3 V 或 5 V）给 Vin 供电。SCL 和 SDA 接主板的 I²C 引脚；GPIO 和 SHDN 可以不接。",
  },
  "pir-hc-sr501": {
    description:
      "带白色透镜罩的 HC-SR501 人体红外感应模块。用 5 V 给 VCC 供电（至少需要 4.5 V）；在约 7 m 内有人或动物移动时，OUT 输出 3.3 V 的高电平，并保持一段时间，这段时间用一个电位器调节（1 秒到 3 分钟）。另一个电位器调节灵敏度。上电后要等 30 到 60 秒才能稳定。",
  },
  dht22: {
    description:
      "白色四脚外壳的 DHT22（AM2302）温湿度传感器：−40 到 80 °C、0 到 100 % 湿度，通过一根数据线读取，最快每 2 秒一次。1 脚是电源（3 到 5 V），2 脚是数据，3 脚不用，4 脚是地。请在 VCC 和数据脚之间接一个 10 kΩ 电阻，并用主板自身的逻辑电压供电。",
  },
  "ir-obstacle-ky032": {
    description:
      "KY-032 红外避障模块（GND、+、S、EN），适用 3.3–5 V。有障碍物在范围内（约 2 到 40 cm，用电位器调节）时 S 为低电平，否则为高电平。EN 用来开启检测：出厂时上面插着跳线帽，所以不用接 EN；也可以拔掉跳线帽，用主板引脚控制 EN（高电平开启，低电平关闭）。",
  },
  "photoresistor-ky018": {
    description:
      "KY-018 光敏电阻模块：一个光敏电阻和一个 10 kΩ 固定电阻组成分压电路，适用 3.3–5 V。S 输出一个在地和电源之间的电压，光线越亮电压越高，所以要接到模拟引脚。中间的引脚是电源，− 是地。",
  },
  "soil-moisture-capacitive": {
    description:
      "DFRobot 的 Gravity 模拟电容式土壤湿度传感器（SEN0193），众多“v1.2”仿制品仿的就是它，使用 3 针 PH2.0 接口。供电 3.3–5.5 V（板上有稳压器），电流约 5 mA。无论电源电压是多少，AOUT 都输出 0–3.0 V 的电压，探头周围的土壤越湿电压越低，所以要接到模拟引脚。请像 DFRobot 的示例那样，分别在空气中和水中校准。电路部分要保持在土面以上。",
  },
  "gps-neo6m": {
    description:
      "常见的 u-blox NEO-6M GPS 模块，带陶瓷贴片天线和 3.3 V 稳压器。用 5 V 给 VCC 供电。TxD 以 9600 波特率每秒发送一次定位语句，是 3.3 V 的信号，接到主板的串口 RX 引脚；RxD 用来接收命令，只有修改设置时才需要。它要在开阔的天空下才能定位。",
  },
  "pi-camera-module-3": {
    description:
      "Raspberry Pi Camera Module 3 标准视场角、带红外滤光片的版本：12 MP 的 Sony IMX708 自动对焦摄像头。它用排线连接到主板的摄像头接口；Raspberry Pi 5 需要 22 针转 15 针的摄像头线缆。",
    ports: CAMERA_CONNECTOR,
  },
  "rdk-x5-camera-rs800w": {
    description:
      "D-Robotics RDK X5 Camera RS800W（RDK X5 Camera Module）：8 MP 的 Sony IMX219 卷帘快门摄像头，配 120° 定焦镜头，仅适用于 RDK X5。附带一根 15 针转 22 针排线，用于 X5 的摄像头接口。",
    ports: CAMERA_CONNECTOR,
  },
  "rdk-x3-camera-rs400w": {
    description:
      "D-Robotics RDK X3 Camera RS400W：4 MP 的 GC4663 卷帘快门摄像头（2560×1440，60 FPS），镜头对角视场角 113°，适用于 RDK X3 和 RDK X3 Module 的 24 针 CAM1。附带一根 24 针排线。",
    ports: CAMERA_CONNECTOR,
  },
  "rdk-x3-camera-rs800w": {
    description:
      "D-Robotics RDK X3 Camera RS800W：8 MP 的 Sony IMX219 卷帘快门摄像头，配对角视场角 77° 的定焦镜头，适用于 RDK X3 和 RDK X3 Module 的 24 针 CAM1。附带一根 150 mm 的 24 针排线。",
    ports: CAMERA_CONNECTOR,
  },
  "rdk-stereo-camera": {
    description:
      "D-Robotics RDK Stereo Camera Module（SC230AI 型号，不是 GS130W）：两个同步的 2 MP SmartSens SC230AI 卷帘快门摄像头，镜头对角视场角 178°，仅适用于 RDK X5。它占用 X5 的两个摄像头接口，附带两根 22 针排线。",
    ports: { j1: "J1", j2: "J2" },
  },
  "yahboom-imx219-camera": {
    description:
      "Yahboom RDK MIPI HD Camera Module 77° 版本：8 MP 的 Sony IMX219 摄像头，专为 D-Robotics RDK X5 和 RDK S100 设计。在 S100 上，它插在 RDK S100 Camera Expansion Board 的 MIPI 接口上（把扩展板的 SW2201 设为 1.8 V）。附带它的 22 针排线；另有 120° 和 160° 版本出售。",
    ports: CAMERA_CONNECTOR,
  },
  "realsense-d457": {
    description:
      "Intel RealSense Depth Camera D457：IP65 主动双目深度摄像头，带一个 RGB 摄像头，通过一根带蓝色 FAKRA（C 型）连接器的 GMSL2 同轴线传输数据流，并从这根线取得 12 V 电源。附带一根 1 m 的 GMSL 线缆。D-Robotics 列出它可用于 RDK S100 Camera Expansion Board 的 GMSL 接口，这个接口是 mini-FAKRA：用 Seeed Mini-Fakra 4-in-1 Cable（第三方产品，需另购）最多可以把四台 D457 接到它上面。D-Robotics 要求使用它推荐的线缆，而这根线缆不在它的推荐列表里。",
    ports: { gmsl: "GMSL（FAKRA）" },
  },
  "ld19-lidar": {
    description:
      "LDROBOT LD19 360° DTOF 激光雷达（12 m），使用它的 4 针 ZH1.5 连接器。Tx 把 3.3 V UART 数据（波特率 230400）发送到主板的 RX。除非用 20–50 kHz 的 PWM 信号设定电机转速，否则请把 PWM 连接到 GND。",
    todoFix: {
      pwm: "如果不驱动 PWM，请把它接地：LD19 的数据手册要求它必须接地。",
    },
  },
  "aa-pack-4": {
    description:
      "装四节 AA 电池串联的塑料电池盒，带红色（+）和黑色（−）引线：用碱性电池时为 6 V，用 NiMH 电池时为 4.8 V。",
    settings: AA_SETTINGS,
  },
  "aa-pack-6": {
    description:
      "装六节 AA 电池串联的塑料电池盒，带红色（+）和黑色（−）引线：用碱性电池时为 9 V，用 NiMH 电池时为 7.2 V。",
    settings: AA_SETTINGS,
  },
  "lipo-1s": {
    description:
      "带 JST-PH 插头和保护电路的单节（1S）锂聚合物电池，例如 Adafruit 的 1200 mAh 电池：标称 3.7 V，充满时 4.2 V，3.0 V 时切断。它是小型可穿戴设备和 Pico 常用的电池；请用单节充电器充电，充电电流不要超过厂家给出的值（Adafruit 的 1200 mAh 电池为 500 mA），不要用 2S 或 3S 平衡充电器。TP4056 模块以 1 A 充电，除非把它的 RPROG 电阻换成 2.4 kΩ，即设为 500 mA。引线的额定电流是 2 A。",
    settings: { capacityMah: { label: "容量", help: "你的电池上印的 mAh 数。" } },
  },
  "lipo-2s": {
    description:
      "小型两节（2S）锂聚合物电池组，例如 1000 mAh 20C 的航模电池：标称 7.4 V，充满时 8.4 V。需要用 LiPo 平衡充电器充电。",
    settings: { capacityMah: { label: "容量", help: "你的电池组上印的 mAh 数。" } },
  },
  "lipo-3s": {
    description:
      "小型三节（3S）锂聚合物电池组，例如 1000 mAh 20C 的航模电池：标称 11.1 V，充满时 12.6 V。需要用 LiPo 平衡充电器充电。",
    settings: { capacityMah: { label: "容量", help: "你的电池组上印的 mAh 数。" } },
  },
  "battery-9v": {
    description:
      "带电池扣的 9 V 碱性电池（6LR61，也叫 PP3），标称 9 V。它在 50 mA 时只有约 450 mAh，数据表里没有更大电流的数据，所以适合给主板和小型传感器供电，不适合电机和舵机。",
    settings: {
      capacityMah: {
        label: "容量",
        help: "9 V 碱性电池在 10 mA 时约有 600 mAh，在 50 mA 时只有约 450 mAh，所以除非你的电池数据表另有说明，请保持 450。",
      },
    },
  },
  lm2596: {
    description:
      "常见的蓝色可调 LM2596S 降压模块，带调节电位器和 IN+/IN−/OUT+/OUT− 焊盘。连接任何东西之前，先用万用表把输出调好；输入必须比输出至少高 2 V。",
    settings: { outVolts: { label: "输出电压", help: "你用电位器调好的电压。连接输出之前请先测量。" } },
  },
  "tp4056-module": {
    description:
      "常见的带 DW01A 和 FS8205A 保护电路的 TP4056 1S 单节锂电池充电模块：5 V 输入接 IN+/IN−（USB 插座或焊盘），电池接 B+/B−，负载接 OUT+/OUT−，这是受保护的一侧。它以 1 A（估计值：很多模块是这样设置的）充到 4.2 V；OUT 焊盘给出的是电池电压，不是 5 V。请把负载接在 OUT+/OUT− 上，不要接在 B+/B− 上，否则保护电路不起作用。只能充一节电池，千万不要接 2S 电池组。如果电池厂家给出的充电电流更低，就要调低设置：RPROG 为 2.4 kΩ 时是 500 mA，Adafruit 的 1200 mAh 电池就要求这样。",
  },
  mt3608: {
    description:
      "常见的 2 A 升压模块，使用 MT3608 芯片，带调节电位器和 VIN+/VIN−/VOUT+/VOUT− 焊盘：把 2 V 到 24 V 升到 5 V 到 28 V（比如把 3.7 V 的电池升到 5 V）。输出总是高于输入，大多数模块没有短路保护。连接任何东西之前，先用万用表调好电位器：输入接 5 V、输出什么都不接，转动电位器直到万用表读到你想要的电压；电位器调得太高会烧坏芯片或它供电的设备。",
    settings: { outVolts: { label: "输出电压", help: "你用电位器调好的电压。连接输出之前请先测量。" } },
  },
  "pololu-s9v11f5": {
    description:
      "Pololu 的 S9V11F5（2836 号）：固定 5 V 稳压器（+5/−3%），输入 3 V 到 16 V，可以高于也可以低于 5 V，所以一节 1S 锂电池（3.0 V 到 4.2 V）在整个放电过程中都能得到稳定的 5 V。三个连接：VIN、GND 和 VOUT；板上没有反接保护，也没有 PG 引脚（S9V11F3S5 有）。它要 3 V 才能启动，启动后可以工作到 2 V，启动电流限制在约 700 mA，并有短路和过热保护。输出电流取决于输入电压：输入 3 V 时约 0.8 A，3.6 V 时 1.05 A，4.2 V 时 1.3 A，4.8 V 到 12 V 时 1.5 A，到 16 V 时降为 1.25 A（Pololu 的曲线图）。纯电阻负载可能让它无法启动（5 Ω 会把输出压在约 3.5 V），工作时烫到能烫伤人。Pololu 还提到一个 EN 输入（低于 0.7 V 时休眠，经 100 kΩ 上拉到 VIN），但它的引脚图只画了这三个，所以这里没有列出 EN。",
    settings: {
      input: {
        label: "输入电压",
        help: "它能给出的输出电流取决于输入电压。请选你的电源所处的范围；默认是电池，因为头盔用一节电池供电。",
        options: { cell: "1S 电池，3 到 4.2 V", mid: "4.8 到 12 V", high: "12 到 16 V" },
      },
    },
  },
  "pololu-s9v11f3s5": {
    description:
      "Pololu 的 S9V11F3S5（2872 号）：3.3 V 稳压器，用 SEL 输入可以切换为 5 V，输入 3 V 到 16 V，可以高于也可以低于输出，所以一节 1S 锂电池在整个放电过程中都能得到稳定的 3.3 V 或 5 V。同一条边上有五个连接：VOUT、GND、VIN、EN 和 PG，SEL 单独在一边。EN 默认为高电平（经 100 kΩ 上拉到 VIN）；低于 0.7 V 时稳压器休眠，高于 0.8 V 时唤醒。PG 是开漏输出，输出低于标称值约 90% 时拉低；使用时需要外接上拉电阻。这里没有把 SEL 做成引脚：“输出电压”设置为 3.3 V 表示 SEL 悬空或为低，为 5 V 表示 SEL 接高电平（Pololu 的做法是在 SEL 和旁边的焊盘之间焊一根线）。启动电流限制在约 700 mA，没有反接保护。输出电流取决于输入电压：输入从 4.8 V 起为 1.5 A；用电池供电时，输入 3 V 时 3.3 V 输出约 1.15 A，5 V 输出约 0.9 A（Pololu 的曲线图）。",
    settings: {
      output: {
        label: "输出电压",
        help: "SEL 悬空或为低电平时输出 3.3 V；SEL 高于 1.1 V 时（Pololu 是在它旁边的焊盘上焊一根线）输出 5 V。",
        options: { "3.3": "3.3 V（SEL 悬空或为低）", "5": "5 V（SEL 接高电平）" },
      },
      input: {
        label: "输入电压",
        help: "它能给出的输出电流取决于输入电压。默认是电池，因为头盔用一节电池供电。",
        options: { cell: "1S 电池，3 到 4.2 V", mid: "4.8 到 16 V" },
      },
    },
  },
  "husb238-pd": {
    description:
      "Adafruit 的 USB Type C 供电（PD）诱骗模块（5807 号），使用 Hynetek 的 HUSB238：把 USB-C 快充充电器或移动电源插到它的插座上，它向充电器索取 5、9、12、15、18 或 20 V，然后在 V+ 和 GND（以及接线端子）上给出这个电压。在这里它就是电源：它所插的充电器不是一个元件，这个元件总是有电。不需要单片机：由跳线决定索取的电压和电流，出厂为 5 V 和 1 A（剪断 5 V 跳线，再焊上 9、12、15 或 18 V 跳线；所有电压跳线都不焊则是 20 V，或充电器能给的最高电压；焊上 2 A 跳线，或两个电流跳线都不焊，则是 3 A）。通过 I²C（地址 0x08，SDA 和 SCL，板上没有上拉电阻，需要按你的逻辑电平自行上拉）程序可以读出充电器能提供什么并改选电压；跳线决定上电时的索取值。V+ 输出所选的电压，最高 20 V，所以接任何耐压更低的东西之前先检查电压。芯片实际索取的电流比跳线名称略高（1.25、2.25 或 3.25 A）；如果充电器在所选电压下给不了所索取的电流，芯片会退到充电器能以足够电流提供的较低电压。D+ 和 D− 数据焊盘没有列出。",
    settings: {
      volts: {
        label: "电压跳线",
        help: "焊上的电压跳线：出厂为 5 V。更高的电压需要充电器能提供；全部不焊时，模块索取 20 V 或充电器的最高电压。",
        options: { "5": "5 V", "9": "9 V", "12": "12 V", "15": "15 V", "18": "18 V", "20": "20 V（全部不焊：充电器的最高电压）" },
      },
      amps: {
        label: "电流跳线",
        help: "向充电器索取的电流：出厂为 1 A，焊上对应的跳线为 2 A，两个都不焊为 3 A。充电器在该电压下给不了所索取的电流（1.25、2.25 或 3.25 A）时，芯片会退到充电器能以足够电流提供的较低电压。",
        options: { "1": "1 A（索取 1.25 A）", "2": "2 A（索取 2.25 A）", "3": "3 A，两个都不焊（索取 3.25 A：3 A 的充电器不够）" },
      },
    },
  },
  "max17048-fuel-gauge": {
    description:
      "Adafruit 的 MAX17048 锂电池电量计模块（5580 号）：通过 I²C（地址 0x36）报告单节电池的电压和电量百分比，电量或电压越过阈值时可以把 INT 拉低。芯片由电池供电，不是由 VIN 供电：Bat 上没有电池（或电池低于 2.5 V）时，它在总线上完全不应答。VIN（3 V 到 5 V，按你的逻辑电平）只给 SCL、SDA 和 INT 的 10 kΩ 上拉电阻以及电源指示灯供电。芯片自己的 VDD 由背面的一个跳线选择，出厂接 Bat；若改接 Vin 并供 5 V，会超过 VDD 的 4.5 V 最大值。Bat 是电池的正极：两个 JST-PH 插座和 Bat 焊盘是同一个连接，所以电池插一个插座，负载或充电器插另一个（不是 Adafruit 的电池要看清极性）。INT 是开漏输出，上拉到 VIN；QStart 接高电平时复位芯片的电量计（板上把它下拉到低电平）。请使用单节（1S）电池，标称 3.7 V，充满 4.2 V。",
  },
  "rdk-x5-power-adapter": {
    description:
      "D-Robotics RDK X5 Power Adapter：27 W USB PD 快充电源适配器（输入 100–240 V AC），自带 USB-C 线，有 CN、US、EU 和 UK 插头版本。它给 RDK X5 提供 5 V、最大 5 A（插头处 5.1 V）；它的 9、12 和 15 V 输出只给请求这些电压的设备使用。",
    ports: { usb: "USB-C" },
  },
  "rdk-x5-poe-module": {
    description:
      "D-Robotics RDK X5 PoE Module（Waveshare 生产）：一块带风扇的板子，插在 RDK X5 的 40 针排针和 4 针 PoE 排针上。它的电源来自 PoE 交换机（IEEE 802.3af/at，38–57 V），经网线送来，并给 X5 提供 5 V、最大 4.5 A。实际板子上，它的 5 V 经它插着的 40 针排针送到 X5；在 Vizio 中，请把它的 5V 连接到 2 号或 4 号引脚，把 GND 连接到一个 GND 引脚。它的 12 V 2 针输出没有画出。",
    ports: { poe: "PoE" },
  },
  "dc-power-supply-12v": {
    description:
      "D-Robotics RDK S100 用的 12 V DC 电源适配器：12 V、最大 5.5 A（70 W），是 D-Robotics 推荐的常规使用电源，自带电源线和 6.0 × 2.5 mm 圆形插头。RDK S100 套件里附带一个，所以这里价格为零；第二个（例如给摄像头扩展板用）需要另购。",
    ports: { dc: "DC 插头" },
  },
  "power-supply-12v-5a": {
    description:
      "12 V DC 插电电源，最大 5 A（60 W），电源线末端是 5.5 × 2.1 mm 圆形插头，例如 Adafruit 的 12 V 5 A 电源（352 号产品）。它的插头可以插进 Bus Servo Adapter (A) 的 DC 插座；在 Vizio 里，把 + 和 − 连到驱动板的 DC+ 和 DC−，它们是同一个输入。",
  },
  "level-shifter-bss138": {
    description:
      "4 通道双向逻辑电平转换器，使用 BSS138 MOSFET 和 10 kΩ 上拉电阻（Adafruit 757 / SparkFun BOB-12009 款式）。可以安全地把 5 V 元件连接到 3.3 V 主板：HV 接 5 V 一侧，LV 接 3.3 V 一侧。",
  },
  "rdk-x3-camera-adapter": {
    description:
      "D-Robotics RDK X3 Camera Adapter（资料版本 V1.1.0；Waveshare 以 X3 Pi CSI Adapter 的名称销售同一块板）：它的 24 针柔性尾排插到 RDK X3 的摄像头接口上，它的 15 针接口接 Raspberry Pi 式摄像头的排线（2 条数据通道）。不附带排线。",
    ports: { csi24: "24PIN", csi15: "15PIN" },
  },
  "rdk-s100-camera-board": {
    description:
      "D-Robotics RDK S100 Camera Expansion Board（V1.1，型号 ES1XC1Y），仅适用于 RDK S100：它装在 S100 的摄像头扩展接口（J25）上，提供两个 22 针 MIPI 摄像头接口（与 Raspberry Pi 5 的摄像头接口相同，所以 Pi 5 的摄像头排线可以直接用）和一个 4 合 1 mini-Fakra GMSL 接口，可接四个 GMSL2 摄像头（MAX96712）。S100 在 12 V 下最多给 GMSL 摄像头提供 700 mA；超过这个电流时，请把 12 V 电源插到它的 DC 插座上。请把它的 SW2201 电平开关设为每个 MIPI 摄像头的 1.8 V 或 3.3 V 逻辑电平。",
    ports: {
      j25: "S100 接口（J2000）",
      cam0: "MIPI 1",
      cam1: "MIPI 2",
      gmsl1: "GMSL 1",
      gmsl2: "GMSL 2",
      gmsl3: "GMSL 3",
      gmsl4: "GMSL 4",
      jack: "DC 插座",
    },
    socketNouns: { gmsl1: GMSL_SOCKET, gmsl2: GMSL_SOCKET, gmsl3: GMSL_SOCKET, gmsl4: GMSL_SOCKET },
    tieNames: { "gmsl1-12v": "GMSL 12 V 供电", "cam0-3v3": "MIPI 3.3 V 供电" },
  },
};
