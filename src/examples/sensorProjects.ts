// Three projects built on the parts of rulings R175: a plant monitor (soil
// moisture and light on an Arduino Uno), a camera slider (an ESP32 stepping a
// NEMA 17 through a DRV8825 from a 3S LiPo) and a sun tracker (a Pico 2
// turning an MG90S toward the brighter of two photoresistors).

import { addPart, addWire, renamePart, setSetting } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { EXAMPLE_TEXT } from "../i18n/examples";
import type { Lang } from "../i18n/lang";

type Ref = [part: string, pin: string];

/** The small builder every example here uses: place, wire, rename, set. */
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

const PLANT: Record<Lang, { led: string; buzzer: string }> = {
  en: { led: "Dry soil light", buzzer: "Dry soil alarm" },
  zh: { led: "缺水指示灯", buzzer: "缺水蜂鸣器" },
};

/** An Arduino Uno reads soil moisture and light, and lights an LED and sounds a buzzer when the soil is dry. */
export function unoPlantMonitor(lang: Lang = "en"): Design {
  const b = start(EXAMPLE_TEXT[lang]["uno-plant-monitor"].title);

  // The two sensors sit below the Uno, right of its power and analog pins, so their wires drop straight
  // down and turn in; the LED and the buzzer are right of it, by the digital pins.
  const uno = b.add("arduino-uno-r3", 0, 0);
  const soil = b.add("soil-moisture-capacitive", 420, 260);
  const light = b.add("photoresistor-ky018", 420, 500);
  const led = b.add("led-5mm", 860, 0);
  const buzzer = b.add("buzzer-ky006", 860, 220);
  b.name(led, PLANT[lang].led);
  b.name(buzzer, PLANT[lang].buzzer);

  // The Uno runs from its USB port (the default setting): the two sensors together draw a few milliamps of its 5V pin.
  b.wire([soil, "vcc"], [uno, "5v"]);
  b.wire([light, "vcc"], [uno, "5v"]);
  b.wire([soil, "gnd"], [uno, "gnd1"]);
  b.wire([light, "gnd"], [uno, "gnd2"]);

  // Both outputs are voltages, so each goes to an analog pin. The soil sensor's stays at 3.0 V or
  // under whatever its supply; the photoresistor's runs from 0 V to its supply, the Uno's own 5 V.
  b.wire([soil, "aout"], [uno, "a0"]);
  b.wire([light, "s"], [uno, "a1"]);

  // The LED (its resistor is built in) and the buzzer each take one pin; D9 has PWM for the buzzer's tone.
  b.wire([led, "anode"], [uno, "d8"]);
  b.wire([led, "cathode"], [uno, "gnd3"]);
  b.wire([buzzer, "s"], [uno, "d9"]);
  b.wire([buzzer, "gnd"], [uno, "gnd3"]);

  return b.design;
}

const SLIDER: Record<Lang, { motor: string; home: string; button: string }> = {
  en: { motor: "Slider motor", home: "Home sensor", button: "Start button" },
  zh: { motor: "滑轨电机", home: "原点传感器", button: "启动按钮" },
};

/** An ESP32 steps a NEMA 17 through a DRV8825 from a 3S LiPo; an IR obstacle sensor finds the end of the rail. */
export function esp32CameraSlider(lang: Lang = "en"): Design {
  const b = start(EXAMPLE_TEXT[lang]["esp32-camera-slider"].title);

  // Left to right: the home sensor and the button, the ESP32, the driver, then the battery above the motor.
  const home = b.add("ir-obstacle-ky032", 0, 60);
  const button = b.add("push-button-6mm", 0, 420);
  const esp = b.add("esp32-devkitc", 380, 0);
  const driver = b.add("drv8825", 860, 220);
  const pack = b.add("lipo-3s", 1220, 0);
  const motor = b.add("nema17-stepper", 1220, 300);
  b.name(motor, SLIDER[lang].motor);
  b.name(home, SLIDER[lang].home);
  b.name(button, SLIDER[lang].button);
  // A 2200 mAh pack: at the stepper's steady draw a 1000 mAh one lasts under half an hour.
  b.set(pack, "capacityMah", 2200);

  // The ESP32 runs from its USB port (the default setting). The LiPo feeds only the driver's VMOT:
  // 11.1 V, 12.6 V when full, inside its 8.2–45 V. The driver has no logic supply pin.
  b.wire([pack, "plus"], [driver, "vmot"]);
  b.wire([pack, "minus"], [driver, "gnd1"]);
  b.wire([driver, "gnd2"], [esp, "gnd2"]);

  // STEP and DIR from two pins: the driver reads 2.2 V as high, so the ESP32's 3.3 V drives it as it is.
  // RST and SLP are both pulled low on the board; joined, one pin the sketch sets HIGH wakes the driver.
  b.wire([esp, "gpio23"], [driver, "step"]);
  b.wire([esp, "gpio22"], [driver, "dir"]);
  b.wire([driver, "rst"], [driver, "slp"]);
  b.wire([driver, "slp"], [esp, "gpio21"]);

  // The motor: A1/A2 is one coil and B1/B2 the other.
  b.wire([driver, "outa1"], [motor, "a1"]);
  b.wire([driver, "outa2"], [motor, "a2"]);
  b.wire([driver, "outb1"], [motor, "b1"]);
  b.wire([driver, "outb2"], [motor, "b2"]);

  // The home sensor on 3.3 V, so its S output is at the ESP32's own level; its EN jumper stays on.
  b.wire([home, "vcc"], [esp, "3v3"]);
  b.wire([home, "gnd"], [esp, "gnd1"]);
  b.wire([home, "s"], [esp, "gpio32"]);

  // The button: one side to a pin with a pull-up, the other to GND.
  b.wire([button, "p1"], [esp, "gpio33"]);
  b.wire([button, "p3"], [esp, "gnd1"]);

  return b.design;
}

const TRACKER: Record<Lang, { left: string; right: string; servo: string }> = {
  en: { left: "Left light sensor", right: "Right light sensor", servo: "Tracker servo" },
  zh: { left: "左侧光敏传感器", right: "右侧光敏传感器", servo: "追光舵机" },
};

/** A Pico 2 compares two photoresistor modules and turns an MG90S toward the brighter one. */
export function picoSunTracker(lang: Lang = "en"): Design {
  const b = start(EXAMPLE_TEXT[lang]["pico-sun-tracker"].title);

  // The Pico in the middle; its ADC pins are on its right, so the two sensors sit there. The servo and its pack on the left.
  const pack = b.add("aa-pack-4", 0, 0);
  const servo = b.add("mg90s", 0, 300);
  const pico = b.add("pi-pico-2", 400, 0);
  const left = b.add("photoresistor-ky018", 860, 120);
  const right = b.add("photoresistor-ky018", 860, 400);
  b.name(left, TRACKER[lang].left);
  b.name(right, TRACKER[lang].right);
  b.name(servo, TRACKER[lang].servo);
  // Rechargeable cells: 4.8 V, the bottom of the servo's 4.8–6 V.
  b.set(pack, "cells", "nimh");

  // The Pico runs from its USB port (the default setting). The servo has its own pack: it can draw
  // several hundred milliamps, far more than the Pico's 3V3(OUT) gives. The grounds are joined.
  b.wire([pack, "plus"], [servo, "vplus"]);
  b.wire([pack, "minus"], [servo, "gnd"]);
  b.wire([pack, "minus"], [pico, "pin18"]);
  b.wire([pico, "pin20"], [servo, "signal"]);

  // Both sensors on 3V3(OUT), so their outputs stay within the Pico's 3.3 V; S to ADC0 (GP26) and ADC1 (GP27).
  b.wire([left, "vcc"], [pico, "pin36"]);
  b.wire([right, "vcc"], [pico, "pin36"]);
  b.wire([left, "gnd"], [pico, "pin38"]);
  b.wire([right, "gnd"], [pico, "pin23"]);
  b.wire([left, "s"], [pico, "pin31"]);
  b.wire([right, "s"], [pico, "pin32"]);

  return b.design;
}
