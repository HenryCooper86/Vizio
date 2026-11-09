// An RDK X5 with its camera turns a bus servo through a bus servo adapter.

import { addCable, addPart, addWire } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import type { Lang } from "../i18n/lang";
import { EXAMPLE_TEXT } from "../i18n/examples";

export function rdkX5Vision(lang: Lang = "en"): Design {
  let d = newDesign(EXAMPLE_TEXT[lang]["rdk-x5-vision"].title);
  const add = (type: string, x: number, y: number): string => {
    const r = addPart(d, type, { x, y });
    d = r.design;
    return r.partId!;
  };
  const wire = (a: [string, string], b: [string, string]) => {
    d = addWire(d, { part: a[0], pin: a[1] }, { part: b[0], pin: b[1] }).design;
  };
  const cable = (a: [string, string], b: [string, string]) => {
    d = addCable(d, { part: a[0], port: a[1] }, { part: b[0], port: b[1] }).design;
  };

  // Left to right: the X5's power adapter and camera, the X5, the servo
  // adapter with its battery, then the two servos.
  const adapter = add("rdk-x5-power-adapter", 0, 0);
  const camera = add("rdk-x5-camera-rs800w", 0, 300);
  const x5 = add("rdk-x5", 300, 0);
  const battery = add("lipo-2s", 700, 450);
  const bus = add("bus-servo-adapter", 800, 0);
  const pan = add("sts3215", 1250, 0);

  // The X5 runs from its USB-C power port (the default setting).
  cable([adapter, "usb"], [x5, "usb"]);
  // The camera's ribbon goes from its 15-pin socket to the X5's CAM1 socket.
  cable([camera, "cam"], [x5, "cam1"]);

  // The adapter's jumper stays on A (UART ~ SERVO), so the X5 drives the
  // servos through TX and RX. The X5's TXD (pin 8) goes to the adapter's TX
  // and its RXD (pin 10) to the adapter's RX; GND to the X5's GND pin 6.
  wire([x5, "pin8"], [bus, "tx"]);
  wire([x5, "pin10"], [bus, "rx"]);
  wire([x5, "pin6"], [bus, "gnd"]);

  // The servo has its own power, a 2S LiPo (7.4 V) into DC+ and DC−, which
  // the adapter passes to the servo sockets. One STS3215 fits one pack's
  // 5 A rating; two stalling together (5.4 A) would not, and rule 4 would say
  // so, so this head carries one servo (R119).
  wire([battery, "plus"], [bus, "dc-plus"]);
  wire([battery, "minus"], [bus, "dc-minus"]);

  // The servo on the adapter's first socket.
  cable([bus, "servo1"], [pan, "bus1"]);

  return d;
}
