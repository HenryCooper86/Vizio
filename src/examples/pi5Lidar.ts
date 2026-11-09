// A Raspberry Pi 5 takes LD19 scans over UART and a Camera Module 3 picture.

import { addCable, addPart, addWire } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import type { Lang } from "../i18n/lang";
import { EXAMPLE_TEXT } from "../i18n/examples";

export function pi5Lidar(lang: Lang = "en"): Design {
  let d = newDesign(EXAMPLE_TEXT[lang]["pi5-lidar"].title);
  const add = (type: string, x: number, y: number): string => {
    const r = addPart(d, type, { x, y });
    d = r.design;
    return r.partId!;
  };
  const wire = (a: [string, string], b: [string, string]) => {
    d = addWire(d, { part: a[0], pin: a[1] }, { part: b[0], pin: b[1] }).design;
  };

  // The LiDAR and the camera sit left of the Pi, the sides their wires and
  // cable come in on.
  const lidar = add("ld19-lidar", 0, 0);
  const camera = add("pi-camera-module-3", 0, 400);
  const pi = add("raspberry-pi-5", 400, 0);

  // The Pi runs from its USB-C power supply (the default setting), so the
  // supply is not drawn and nothing is wired to its power pins.

  // Power: the LiDAR's P5V takes 5 V from the Pi's 5V pin 2, and its GND goes
  // to GND pin 6.
  wire([lidar, "p5v"], [pi, "pin2"]);
  wire([lidar, "gnd"], [pi, "pin6"]);

  // Data: the LiDAR's Tx sends 3.3 V UART data to GPIO15 (pin 10), the Pi's
  // UART RX. The Pi never sends anything back.
  wire([lidar, "tx"], [pi, "pin10"]);

  // PWM is not driven, and the LD19 datasheet says to ground it then, so the
  // motor runs at its own speed. Pin 9 is another of the Pi's GND pins.
  wire([lidar, "pwm"], [pi, "pin9"]);

  // The camera's ribbon runs from its 15-pin socket to the Pi's 22-pin
  // CAM/DISP 0 socket, which also powers it.
  d = addCable(d, { part: camera, port: "cam" }, { part: pi, port: "cam0" }).design;

  return d;
}
