// Two head-up display projects for the parts of R196–R201 (ruling R202): a
// helmet HUD on the ESP32-S3-DevKitC-1, which had no example, and AR glasses
// on the Raspberry Pi 4.

import { addCable, addPart, addWire, renamePart, setSetting } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { EXAMPLE_TEXT } from "../i18n/examples";
import type { Lang } from "../i18n/lang";

type Ref = [part: string, pin: string];

/** The small builder the examples use: place, wire, cable, rename, set. */
function start(name: string) {
  let d = newDesign(name);
  return {
    add(type: string, x: number, y: number): string {
      const r = addPart(d, type, { x, y });
      d = r.design;
      return r.partId!;
    },
    wire(a: Ref, b: Ref) {
      d = addWire(d, { part: a[0], pin: a[1] }, { part: b[0], pin: b[1] }).design;
    },
    cable(a: [part: string, port: string], b: [part: string, port: string]) {
      d = addCable(d, { part: a[0], port: a[1] }, { part: b[0], port: b[1] }).design;
    },
    name(part: string, to: string) {
      d = renamePart(d, part, to);
    },
    set(part: string, setting: string, value: boolean | number | string) {
      d = setSetting(d, part, setting, value);
    },
    get design() {
      return d;
    },
  };
}

const HELMET: Record<Lang, { board: string; ring: string; screen: string }> = {
  en: { board: "Boost for the board", ring: "Boost for the ring", screen: "HUD screen" },
  zh: { board: "主板升压模块", ring: "灯环升压模块", screen: "抬头显示屏" },
};

/**
 * A helmet HUD: the ESP32-S3 reads a BNO085 head tracker and writes to a 0.49 inch OLED that a
 * visor's beam splitter reflects, both on its one I²C bus, and lights a 16-LED NeoPixel ring. A 1S
 * LiPo on a TP4056 charger feeds two MT3608 boosts set to 5 V: one for the board, one for the ring,
 * because together they could draw more than one boost gives. The ring's data needs a 3.5 V high at
 * 5 V, so a level shifter lifts the board's 3.3 V signal.
 */
export function s3HelmetHud(lang: Lang = "en"): Design {
  const b = start(EXAMPLE_TEXT[lang]["s3-helmet-hud"].title);

  // Power on the left, the board in the middle, the screen, the tracker and the ring on the right.
  const cell = b.add("lipo-1s", 0, 560);
  const charger = b.add("tp4056-module", 0, 340);
  const boost = b.add("mt3608", 0, 80);
  const ringBoost = b.add("mt3608", 700, 780);
  const esp = b.add("esp32-s3-devkitc-1", 420, 60);
  const oled = b.add("waveshare-oled-049-i2c", 900, 0);
  const imu = b.add("bno085", 900, 200);
  const shifter = b.add("level-shifter-bss138", 700, 560);
  const ring = b.add("neopixel-ring-16", 1000, 560);
  b.name(boost, HELMET[lang].board);
  b.name(ringBoost, HELMET[lang].ring);
  b.name(oled, HELMET[lang].screen);
  b.set(esp, "usb", false);

  // The cell on the charger's B+ and B−; the charger's OUT feeds both boosts. Its IN pads are for a
  // USB supply while charging, so they stay free.
  b.wire([cell, "plus"], [charger, "b_plus"]);
  b.wire([cell, "minus"], [charger, "b_minus"]);
  b.wire([charger, "out_plus"], [boost, "in_plus"]);
  b.wire([charger, "out_minus"], [boost, "in_minus"]);
  b.wire([charger, "out_plus"], [ringBoost, "in_plus"]);
  b.wire([charger, "out_minus"], [ringBoost, "in_minus"]);

  // One boost (its trimmer at 5 V) on the board's 5V pin.
  b.wire([boost, "out_plus"], [esp, "5v"]);
  b.wire([boost, "out_minus"], [esp, "gnd1"]);

  // The screen and the tracker on the board's 3.3 V and its I²C pins.
  b.wire([esp, "3v3_1"], [oled, "vcc"]);
  b.wire([esp, "gnd2"], [oled, "gnd"]);
  b.wire([esp, "gpio8"], [oled, "sda"]);
  b.wire([esp, "gpio9"], [oled, "scl"]);
  b.wire([esp, "3v3_2"], [imu, "vin"]);
  b.wire([esp, "gnd3"], [imu, "gnd"]);
  b.wire([esp, "gpio8"], [imu, "sda"]);
  b.wire([esp, "gpio9"], [imu, "scl"]);

  // The other boost on the ring, and GPIO4's 3.3 V data lifted to 5 V on its way to DIN.
  b.wire([ringBoost, "out_plus"], [ring, "5v"]);
  b.wire([ringBoost, "out_minus"], [ring, "gnd"]);
  b.wire([esp, "3v3_1"], [shifter, "lv"]);
  b.wire([ringBoost, "out_plus"], [shifter, "hv"]);
  b.wire([esp, "gnd4"], [shifter, "gnd1"]);
  b.wire([esp, "gpio4"], [shifter, "lv1"]);
  b.wire([shifter, "hv1"], [ring, "din"]);
  return b.design;
}

const GLASSES: Record<Lang, { boost: string }> = {
  en: { boost: "Boost for the display" },
  zh: { boost: "显示屏升压模块" },
};

/**
 * AR glasses: a Raspberry Pi 4 sends its picture over micro-HDMI to a 0.71 inch micro OLED kit and
 * reads a BNO085 head tracker on its I²C pins. The kit needs a supply that gives 800 mA, more than the
 * Pi's 5 V pins are rated for, so it has its own: a 1S LiPo on a TP4056 charger and an MT3608 boost
 * set to 5 V, its ground joined to the Pi's.
 */
export function pi4ArGlasses(lang: Lang = "en"): Design {
  const b = start(EXAMPLE_TEXT[lang]["pi4-ar-glasses"].title);
  const cell = b.add("lipo-1s", 0, 520);
  const charger = b.add("tp4056-module", 0, 300);
  const boost = b.add("mt3608", 0, 120);
  const kit = b.add("micro-oled-hdmi-kit", 300, 340);
  const pi = b.add("raspberry-pi-4", 620, 0);
  const imu = b.add("bno085", 1060, 40);
  b.name(boost, GLASSES[lang].boost);

  // The picture on a micro-HDMI cable from the Pi's HDMI0.
  b.cable([pi, "hdmi0"], [kit, "hdmi"]);

  // The kit's power on its two leads: the cell through the charger to the boost (its trimmer at 5 V).
  b.wire([cell, "plus"], [charger, "b_plus"]);
  b.wire([cell, "minus"], [charger, "b_minus"]);
  b.wire([charger, "out_plus"], [boost, "in_plus"]);
  b.wire([charger, "out_minus"], [boost, "in_minus"]);
  b.wire([boost, "out_plus"], [kit, "vin"]);
  b.wire([boost, "out_minus"], [kit, "gnd"]);
  b.wire([boost, "out_minus"], [pi, "pin14"]);

  // The tracker on the Pi's 3.3 V and its I²C pins (GPIO2 and GPIO3).
  b.wire([pi, "pin1"], [imu, "vin"]);
  b.wire([pi, "pin6"], [imu, "gnd"]);
  b.wire([pi, "pin3"], [imu, "sda"]);
  b.wire([pi, "pin5"], [imu, "scl"]);
  return b.design;
}

const SMART: Record<Lang, { regulator: string; cameraRegulator: string; screen: string; camera: string }> = {
  en: { regulator: "5 V for the board", cameraRegulator: "3.3 V for the camera", screen: "Colour HUD", camera: "Rear camera" },
  zh: { regulator: "主板 5 V 稳压", cameraRegulator: "摄像头 3.3 V 稳压", screen: "彩色抬头显示屏", camera: "后视摄像头" },
};

/**
 * A smart helmet (R206), the parts of R203–R205 together: the ESP32-S3 draws on a 0.96 inch colour
 * OLED for the visor, takes pictures from an Arducam rear camera, and reads the cell's charge from a
 * MAX17048 fuel gauge. The screen and the camera share the board's SPI lines, each with its own chip
 * select; the camera's sensor and the gauge share its I²C bus. A 1S LiPo on a TP4056 charger feeds a
 * Pololu S9V11F5, which holds the board's 5 V steady while the cell runs down, and an S9V11F3S5 at
 * 3.3 V for the camera: its 70 mA with the screen's would pass the board's 3.3 V budget, and at 5 V its
 * signals would be too high for the board's pins. The gauge measures the cell itself on its Bat pin.
 */
export function s3SmartHelmet(lang: Lang = "en"): Design {
  const b = start(EXAMPLE_TEXT[lang]["s3-smart-helmet"].title);

  // The screen, the camera and the gauge in a column left of the board; the power along the bottom.
  const screen = b.add("ssd1331-oled-96x64", 120, 0);
  const camera = b.add("arducam-mini-2mp-plus", 120, 260);
  const gauge = b.add("max17048-fuel-gauge", 120, 520);
  const esp = b.add("esp32-s3-devkitc-1", 560, 60);
  const cell = b.add("lipo-1s", 0, 840);
  const charger = b.add("tp4056-module", 260, 800);
  const regulator = b.add("pololu-s9v11f5", 520, 760);
  const cameraRegulator = b.add("pololu-s9v11f3s5", 520, 900);
  b.name(regulator, SMART[lang].regulator);
  b.name(cameraRegulator, SMART[lang].cameraRegulator);
  b.name(screen, SMART[lang].screen);
  b.name(camera, SMART[lang].camera);
  b.set(esp, "usb", false);

  // The cell on the charger's B+ and B−; the charger's OUT feeds both regulators. The S9V11F5's 5 V goes to the board.
  b.wire([cell, "plus"], [charger, "b_plus"]);
  b.wire([cell, "minus"], [charger, "b_minus"]);
  b.wire([charger, "out_plus"], [regulator, "vin"]);
  b.wire([charger, "out_minus"], [regulator, "gnd"]);
  b.wire([regulator, "vout"], [esp, "5v"]);
  b.wire([regulator, "gnd"], [esp, "gnd1"]);

  // The screen on the board's 3.3 V; SCK on GPIO15 and MOSI on GPIO16 (the S3 routes SPI to any pin), its own CS, D/C and reset.
  b.wire([esp, "3v3_1"], [screen, "vcc"]);
  b.wire([esp, "gnd2"], [screen, "gnd"]);
  b.wire([esp, "gpio15"], [screen, "sck"]);
  b.wire([esp, "gpio16"], [screen, "mosi"]);
  b.wire([esp, "gpio4"], [screen, "cs"]);
  b.wire([esp, "gpio5"], [screen, "dc"]);
  b.wire([esp, "gpio6"], [screen, "rst"]);

  // The camera's 3.3 V from its own regulator (Output 3.3 V, as shipped), fed from the charger; the same SPI lines
  // plus MISO on GPIO17 and its own CS on GPIO7; its sensor on the I²C pins, GPIO8 and GPIO9.
  b.wire([charger, "out_plus"], [cameraRegulator, "vin"]);
  b.wire([charger, "out_minus"], [cameraRegulator, "gnd"]);
  b.wire([cameraRegulator, "vout"], [camera, "vcc"]);
  b.wire([cameraRegulator, "gnd"], [camera, "gnd"]);
  b.wire([esp, "gpio15"], [camera, "sck"]);
  b.wire([esp, "gpio16"], [camera, "mosi"]);
  b.wire([esp, "gpio17"], [camera, "miso"]);
  b.wire([esp, "gpio7"], [camera, "cs"]);
  b.wire([esp, "gpio8"], [camera, "sda"]);
  b.wire([esp, "gpio9"], [camera, "scl"]);

  // The gauge measures the cell on Bat; its ground is the board's, and its I²C shares the bus with the camera's sensor.
  b.wire([cell, "plus"], [gauge, "bat"]);
  b.wire([esp, "gnd3"], [gauge, "gnd"]);
  b.wire([esp, "3v3_2"], [gauge, "vin"]);
  b.wire([esp, "gpio8"], [gauge, "sda"]);
  b.wire([esp, "gpio9"], [gauge, "scl"]);
  return b.design;
}
