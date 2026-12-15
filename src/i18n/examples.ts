// The example projects' titles and one-line blurbs, in both languages. The
// title is also the design's name when an example is opened (names.ts keeps
// the car's, which the first visit uses too).

import type { ExampleId } from "../examples";
import { CAR_DESIGN_NAME } from "./names";
import type { Lang } from "./lang";

export type ExampleText = { title: string; blurb: string };

export const EXAMPLE_TEXT: Record<Lang, Record<ExampleId, ExampleText>> = {
  en: {
    "obstacle-car": { title: CAR_DESIGN_NAME.en, blurb: "An Arduino Uno drives two motors through an L298N and stops for what the HC-SR04 sees. Battery powered." },
    "esp32-radar": { title: "Servo radar", blurb: "An ESP32 sweeps an HC-SR04 on a servo and draws the range on an OLED; a level shifter keeps the 5 V Echo off the 3.3 V pin." },
    "nano-turntable": { title: "Stepper turntable", blurb: "An Arduino Nano steps a NEMA 17 through an A4988 one press of a button at a time, from a 6×AA pack." },
    "uno-line-follower": { title: "Line follower", blurb: "An Arduino Uno reads two TCRT5000 line sensors and steers two motors through a TB6612FNG." },
    "pico-tilt-display": { title: "Tilt display", blurb: "A Raspberry Pi Pico 2 reads an MPU-6050 over I²C and shows the tilt on an OLED; a button zeroes it." },
    "pi5-lidar": { title: "LiDAR scanner", blurb: "A Raspberry Pi 5 takes LD19 scans over UART and a Camera Module 3 picture over its camera cable." },
    "rdk-x5-vision": { title: "Vision robot head", blurb: "An RDK X5 with its camera and power adapter turns a bus servo through the bus servo adapter, from a 2S LiPo." },
    "uno-bluetooth-car": { title: "Bluetooth car", blurb: "An Arduino Uno takes drive commands from a phone through an HC-05 and steers two motors through a TB6612FNG; a level shifter keeps the Uno's 5 V TX off the radio's 3.3 V RXD." },
    "pi5-pan-tilt": { title: "Pan-tilt camera", blurb: "A Raspberry Pi 5 points its Camera Module 3 with two SG90 servos, one to pan and one to tilt, on their own pack of four rechargeable AA cells." },
    "pico-weather-station": { title: "Weather station", blurb: "A Raspberry Pi Pico 2 reads temperature, humidity and air pressure from a BME280 over I²C and shows them on an OLED on the same two wires." },
    "esp32-robot-arm": { title: "Robot arm", blurb: "An ESP32 sets four SG90 servos through a PCA9685 servo driver over I²C: base, shoulder, elbow and gripper. Two packs of rechargeable AA cells power the servos, two each." },
    "esp32-bus-arm": { title: "Six-servo bus arm", blurb: "An ESP32 moves the six STS3215 bus servos of an SO-ARM100 arm, chained on one bus servo adapter and fed by one 12 V 5 A supply. Open the 3D tab to watch the arm follow your code." },
    "pi5-humanoid": { title: "Twenty-servo humanoid", blurb: "A Raspberry Pi 5 moves twenty STS3215 bus servos laid out as the first twenty joints of the Menlo Asimov 1 humanoid (its legs, waist, left arm and neck), in four groups: each group has its own bus servo adapter on one of the Pi's serial ports and its own 12 V 5 A supply. Open the 3D tab to watch the Asimov 1 follow your code." },
    "pi5-robot-dog": { title: "Robot dog", blurb: "A Raspberry Pi 5 moves twelve STS3215 bus servos, one for each leg joint of a robot dog, in two groups of six, each with its own bus servo adapter, serial port and 12 V 5 A supply. Open the 3D tab to watch the DEEP Robotics Lite3 follow your code." },
    "pi5-wheeled-dog": { title: "Wheel-legged robot dog", blurb: "A Raspberry Pi 5 moves sixteen STS3215 bus servos, one for each leg joint and wheel of a wheel-legged robot dog, in three groups, each with its own adapter, serial port and 12 V 5 A supply. Open the 3D tab to watch the DEEP Robotics M20 follow your code." },
    "pi5-dual-arm": { title: "Two-armed robot", blurb: "A Raspberry Pi 5 moves fourteen STS3215 bus servos, seven for each of two arms, in three groups, each with its own adapter, serial port and 12 V 5 A supply. Open the 3D tab to watch the Franka FR3 Duo follow your code." },
    "pi5-g2": { title: "Two-armed mobile robot", blurb: "A Raspberry Pi 5 moves twenty-four STS3215 bus servos, laid out as the AgiBot G2's body, head, two arms and grippers, in four groups of six, each with its own adapter, serial port and 12 V 5 A supply. Open the 3D tab to watch the AgiBot G2 follow your code." },
    "uno-plant-monitor": { title: "Plant monitor", blurb: "An Arduino Uno reads a capacitive soil moisture sensor and a photoresistor module on two analog pins, and lights an LED and sounds a buzzer when the soil is dry." },
    "esp32-camera-slider": { title: "Camera slider", blurb: "An ESP32 steps a NEMA 17 along a rail through a DRV8825 from a 3S LiPo; an IR obstacle sensor finds the end of the rail and a button starts the move." },
    "pico-sun-tracker": { title: "Sun tracker", blurb: "A Raspberry Pi Pico 2 compares two photoresistor modules on its ADC pins and turns an MG90S servo toward the brighter one; the servo has its own pack of four rechargeable AA cells." },
    "mega-gps-rover": { title: "GPS rover", blurb: "An Arduino Mega 2560 drives two motors through an L298N and talks to an HC-05 Bluetooth radio and a NEO-6M GPS module, each on a hardware serial port of its own, with an OLED display on its I²C pins." },
    "pi4-motion-camera": { title: "Motion camera", blurb: "A Raspberry Pi 4 with a Camera Module 3 takes a picture when its PIR sensor sees movement or its button is pressed, with a light and a buzzer to say so." },
    "picow-matrix-sign": { title: "Matrix sign", blurb: "A Raspberry Pi Pico W draws on a MAX7219 LED matrix through a level shifter, since the matrix reads 3.5 V as high; the matrix has its own pack of four rechargeable AA cells and a button changes the message." },
    "c3-distance-gauge": { title: "Distance gauge", blurb: "An ESP32-C3-DevKitM-1 reads a VL53L0X distance sensor and shows the distance on an OLED display, both on its one I²C bus, with a light and a buzzer for when something is too close." },
    "s3-helmet-hud": { title: "Helmet HUD", blurb: "An ESP32-S3 reads a BNO085 head tracker and writes to a 0.49 inch OLED for a visor to reflect, and lights a 16-LED ring. A 1S LiPo on a TP4056 charger feeds two 5 V boosts, one for the board and one for the ring." },
    "pi4-ar-glasses": { title: "AR glasses", blurb: "A Raspberry Pi 4 sends its picture over micro-HDMI to a 0.71 inch micro OLED kit and reads a BNO085 head tracker on its I²C pins. The kit needs more current than the Pi's 5 V pins give, so it has its own 1S LiPo, TP4056 charger and 5 V boost." },
    "s3-smart-helmet": { title: "Smart helmet", blurb: "An ESP32-S3 draws on a 0.96 inch colour OLED for the visor, takes pictures from an Arducam rear camera and reads the battery's charge from a MAX17048 fuel gauge. A 1S LiPo on a TP4056 charger feeds a Pololu regulator that holds the board at 5 V." },
  },
  zh: {
    "obstacle-car": { title: CAR_DESIGN_NAME.zh, blurb: "Arduino Uno 通过 L298N 驱动两个电机，并在 HC-SR04 测到障碍时停下。电池供电。" },
    "esp32-radar": { title: "舵机雷达", blurb: "ESP32 用舵机带动 HC-SR04 扫描，并把距离画在 OLED 上；电平转换器把 5 V 的 Echo 挡在 3.3 V 引脚之外。" },
    "nano-turntable": { title: "步进转台", blurb: "Arduino Nano 通过 A4988 驱动 NEMA 17，每按一次按钮走一步，由 6 节 AA 电池供电。" },
    "uno-line-follower": { title: "循线小车", blurb: "Arduino Uno 读取两个 TCRT5000 循线传感器，通过 TB6612FNG 控制两个电机转向。" },
    "pico-tilt-display": { title: "倾斜显示器", blurb: "Raspberry Pi Pico 2 通过 I²C 读取 MPU-6050，把倾斜角显示在 OLED 上；按钮用来归零。" },
    "pi5-lidar": { title: "激光雷达扫描仪", blurb: "Raspberry Pi 5 通过 UART 接收 LD19 的扫描数据，并通过摄像头线缆接入 Camera Module 3。" },
    "rdk-x5-vision": { title: "视觉云台", blurb: "RDK X5 接上它的摄像头和电源适配器，通过总线舵机适配板转动一个总线舵机，由 2S 锂电池供电。" },
    "uno-bluetooth-car": { title: "蓝牙小车", blurb: "Arduino Uno 通过 HC-05 接收手机发来的行驶指令，再通过 TB6612FNG 控制两个电机；电平转换器把 Uno 的 5 V TX 挡在蓝牙模块 3.3 V 的 RXD 之外。" },
    "pi5-pan-tilt": { title: "摄像头云台", blurb: "Raspberry Pi 5 用两个 SG90 舵机转动它的 Camera Module 3，一个负责水平，一个负责俯仰，舵机由单独的 4 节 AA 充电电池供电。" },
    "pico-weather-station": { title: "气象站", blurb: "Raspberry Pi Pico 2 通过 I²C 从 BME280 读取温度、湿度和气压，并显示在接在同一对线上的 OLED 上。" },
    "esp32-robot-arm": { title: "机械臂", blurb: "ESP32 通过 I²C 控制 PCA9685 舵机驱动板，带动四个 SG90 舵机：底座、肩部、肘部和夹爪。两盒 AA 充电电池给舵机供电，每盒带两个。" },
    "esp32-bus-arm": { title: "六舵机总线机械臂", blurb: "ESP32 驱动 SO-ARM100 机械臂的六个 STS3215 总线舵机，它们串接在一块总线舵机适配板上，由一个 12 V 5 A 电源供电。打开 3D 标签页，可以看到机械臂跟着你的代码运动。" },
    "pi5-humanoid": { title: "二十舵机人形机器人", blurb: "Raspberry Pi 5 驱动二十个 STS3215 总线舵机，按 Menlo Asimov 1 人形机器人前二十个关节（双腿、腰部、左臂和颈部）排布，分成四组：每组有自己的总线舵机适配板，接在树莓派的一个串口上，并有自己的 12 V 5 A 电源。打开 3D 标签页，可以看到 Asimov 1 跟着你的代码运动。" },
    "pi5-robot-dog": { title: "机器狗", blurb: "Raspberry Pi 5 驱动十二个 STS3215 总线舵机，机器狗的每个腿部关节一个，分成两组，每组六个，各有自己的总线舵机适配板、串口和 12 V 5 A 电源。打开 3D 标签页，可以看到 DEEP Robotics Lite3 跟着你的代码运动。" },
    "pi5-wheeled-dog": { title: "轮腿机器狗", blurb: "Raspberry Pi 5 驱动十六个 STS3215 总线舵机，轮腿机器狗的每个腿部关节和轮子各一个，分成三组，各有自己的适配板、串口和 12 V 5 A 电源。打开 3D 标签页，可以看到 DEEP Robotics M20 跟着你的代码运动。" },
    "pi5-dual-arm": { title: "双臂机器人", blurb: "Raspberry Pi 5 驱动十四个 STS3215 总线舵机，两条手臂各七个，分成三组，各有自己的适配板、串口和 12 V 5 A 电源。打开 3D 标签页，可以看到 Franka FR3 Duo 跟着你的代码运动。" },
    "pi5-g2": { title: "双臂移动机器人", blurb: "Raspberry Pi 5 驱动二十四个 STS3215 总线舵机，按 AgiBot G2 的躯干、头部、双臂和夹爪排布，分成四组，每组六个，各有自己的适配板、串口和 12 V 5 A 电源。打开 3D 标签页，可以看到 AgiBot G2 跟着你的代码运动。" },
    "uno-plant-monitor": { title: "植物监测器", blurb: "Arduino Uno 用两个模拟引脚读取电容式土壤湿度传感器和光敏电阻模块，土壤变干时点亮 LED 并让蜂鸣器发声。" },
    "esp32-camera-slider": { title: "相机滑轨", blurb: "ESP32 通过 DRV8825 驱动 NEMA 17 沿滑轨移动，由 3S 锂电池供电；红外避障传感器检测滑轨的尽头，按钮用来启动。" },
    "pico-sun-tracker": { title: "追光器", blurb: "Raspberry Pi Pico 2 用它的模拟输入引脚比较两个光敏电阻模块，并把 MG90S 舵机转向更亮的一侧；舵机由单独的 4 节 AA 充电电池供电。" },
    "mega-gps-rover": { title: "GPS 小车", blurb: "Arduino Mega 2560 通过 L298N 驱动两个电机，并用各自独立的硬件串口连接 HC-05 蓝牙模块和 NEO-6M GPS 模块，I²C 引脚上接一块 OLED 显示屏。" },
    "pi4-motion-camera": { title: "移动侦测相机", blurb: "Raspberry Pi 4 配 Camera Module 3，在人体红外传感器检测到有人移动或按下按钮时拍照，并用指示灯和蜂鸣器提示。" },
    "picow-matrix-sign": { title: "点阵显示牌", blurb: "Raspberry Pi Pico W 通过电平转换器驱动 MAX7219 LED 点阵，因为点阵要到 3.5 V 才算高电平；点阵由单独的 4 节 AA 充电电池供电，按钮用来切换显示的信息。" },
    "c3-distance-gauge": { title: "测距仪", blurb: "ESP32-C3-DevKitM-1 读取 VL53L0X 测距传感器，并把距离显示在 OLED 显示屏上，两者共用它唯一的 I²C 总线；物体过近时指示灯亮起、蜂鸣器发声。" },
    "s3-helmet-hud": { title: "头盔抬头显示", blurb: "ESP32-S3 读取 BNO085 头部姿态传感器，把内容写到 0.49 英寸 OLED 上，由面罩反射出来，并点亮 16 灯的灯环。1S 锂电池接在 TP4056 充电模块上，为两个 5 V 升压模块供电：一个给主板，一个给灯环。" },
    "pi4-ar-glasses": { title: "AR 眼镜", blurb: "树莓派 4 通过 Micro HDMI 把画面送到 0.71 英寸 micro OLED 套件，并通过 I²C 引脚读取 BNO085 头部姿态传感器。套件需要的电流超过树莓派 5 V 引脚能提供的，所以它有自己的 1S 锂电池、TP4056 充电模块和 5 V 升压模块。" },
    "s3-smart-helmet": { title: "智能头盔", blurb: "ESP32-S3 在 0.96 英寸彩色 OLED 上绘制面罩画面，从 Arducam 后视摄像头拍照，并通过 MAX17048 电量计读取电池电量。1S 锂电池接在 TP4056 充电模块上，为 Pololu 稳压模块供电，让主板稳定在 5 V。" },
  },
};

export const exampleText = (lang: Lang, id: ExampleId): ExampleText => EXAMPLE_TEXT[lang][id];
