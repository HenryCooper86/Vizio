// Waveshare Bus Servo Adapter (A), jumper on A: a half-duplex bus master. What
// the board sends on TX goes to every STS servo on the bus; the addressed
// servo's status packet comes back on RX at 1 000 000 baud. On B the board's
// header is cut off (only the USB-C port reaches the bus), so `simModel` does
// not build this device for it and says "usb-only".
//
// The bus is followed through the servos' supply net: each servo's two
// sockets are tied inside (so are the adapter's), and a cable carries a socket's
// three lines on to the next, so every servo on a chain shares the net of the
// adapter's `servo1` / `servo2` V lines (the daisy chain). The servos are looked
// up by asking the net for its devices one at a time.
//
// Two servos with the same ID both receive the packet, but only the first to
// answer is heard (a real bus would garble them): the other's reply is dropped.

import type { Device, DeviceFactory, SceneKnob } from "../types";
import { STS_BAUD } from "./sts3215";

const PORT_LINES = ["servo1-vplus", "servo2-vplus"];

export const busServoAdapter: DeviceFactory = (ctx) => {
  const servos = (): Device[] => {
    const seen = new Set<Device>();
    for (const pin of PORT_LINES)
      for (;;) {
        const found = ctx.neighbour(pin, (d) => d.type === "sts3215" && !seen.has(d));
        if (!found) break;
        seen.add(found.device);
      }
    return [...seen];
  };

  return {
    type: "bus-servo-adapter",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [];
    },
    setScene() {},
    write() {},
    read: () => null,
    serial: {
      baud: STS_BAUD,
      // The header is named from the board's side: its TX takes the board's TX,
      // its RX gives to the board's RX.
      rxPin: "tx",
      txPin: "rx",
      receive(bytes, t) {
        for (const s of servos()) s.serial?.receive(bytes, t);
      },
      transmit(max, t) {
        let heard: number[] = [];
        for (const s of servos()) {
          const bytes = s.serial?.transmit(max, t) ?? [];
          if (bytes.length && !heard.length) heard = bytes;
        }
        return heard;
      },
    },
    tick() {},
    visual: () => ({ kind: "none" }),
  };
};
