import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import { noiseFor } from "../noise";
import type { Device, DeviceContext, Level } from "../types";
import { hc05 } from "./hc05";

const ctx = (enFixed: Level | null = null): DeviceContext => ({
  partId: "h",
  part: { id: "h", type: "hc05-bluetooth", name: "", x: 0, y: 0, settings: {} },
  def: getPart("hc05-bluetooth")!,
  random: noiseFor("d", "h"),
  fixedLevel: (pin) => (pin === "en" ? enFixed : null),
  neighbour: () => null,
});

const bytes = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
const text = (b: number[]) => String.fromCharCode(...b);
/** Type a line to the module (as the board's TX would) and read what it answers. */
const say = (d: Device, line: string) => {
  d.serial!.receive(bytes(line), 0);
  return text(d.serial!.transmit(256, 0));
};
const atMode = (): Device => {
  const d = hc05(ctx());
  d.write("en", { kind: "level", level: 1 }, 0);
  return d;
};

describe("HC-05 AT mode", () => {
  it("AT round trips as firmware 2.0 answers them", () => {
    const d = atMode();
    expect(say(d, "AT\r\n")).toBe("OK\r\n");
    expect(say(d, "AT+NAME?\r\n")).toBe("+NAME:HC-05\r\nOK\r\n");
    expect(say(d, "AT+VERSION?\r\n")).toBe("+VERSION:2.0-20100601\r\nOK\r\n");
    expect(say(d, "AT+UART?\r\n")).toBe("+UART:9600,0,0\r\nOK\r\n");
    expect(say(d, "AT+ROLE?\r\n")).toBe("+ROLE:0\r\nOK\r\n");
    expect(say(d, "AT+ADDR?\r\n")).toBe("+ADDR:98d3:31:fc1234\r\nOK\r\n");
    expect(say(d, "AT+PSWD?\r\n")).toBe("+PSWD:1234\r\nOK\r\n");
    expect(say(d, "AT+RESET\r\n")).toBe("OK\r\n");
  });

  it("unknown commands, lower case and bad values answer ERROR:(0)", () => {
    const d = atMode();
    expect(say(d, "AT+FOO\r\n")).toBe("ERROR:(0)\r\n");
    expect(say(d, "at\r\n")).toBe("ERROR:(0)\r\n");
    expect(say(d, "AT+UART=12345,0,0\r\n")).toBe("ERROR:(0)\r\n");
    expect(say(d, "AT+ROLE=7\r\n")).toBe("ERROR:(0)\r\n");
    expect(say(d, "AT+NAME=\r\n")).toBe("ERROR:(0)\r\n");
  });

  it("keeps NAME, UART, ROLE and PSWD for the session; AT+ORGL puts them back", () => {
    const d = atMode();
    expect(say(d, "AT+NAME=Robot\r\n")).toBe("OK\r\n");
    expect(say(d, "AT+UART=115200,1,0\r\n")).toBe("OK\r\n");
    expect(say(d, "AT+ROLE=1\r\n")).toBe("OK\r\n");
    expect(say(d, "AT+PSWD=0000\r\n")).toBe("OK\r\n");
    expect(say(d, "AT+NAME?\r\n")).toBe("+NAME:Robot\r\nOK\r\n");
    expect(say(d, "AT+UART?\r\n")).toBe("+UART:115200,1,0\r\nOK\r\n");
    expect(say(d, "AT+ROLE?\r\n")).toBe("+ROLE:1\r\nOK\r\n");
    expect(say(d, "AT+PSWD?\r\n")).toBe("+PSWD:0000\r\nOK\r\n");
    expect(say(d, "AT+ORGL\r\n")).toBe("OK\r\n");
    expect(say(d, "AT+NAME?\r\n")).toBe("+NAME:HC-05\r\nOK\r\n");
    expect(say(d, "AT+UART?\r\n")).toBe("+UART:9600,0,0\r\nOK\r\n");
  });

  it("joins a command split across sends, and takes a bare LF", () => {
    const d = atMode();
    expect(say(d, "AT+NA")).toBe("");
    expect(say(d, "ME?\r")).toBe("");
    expect(say(d, "\n")).toBe("+NAME:HC-05\r\nOK\r\n");
    expect(say(d, "AT\n")).toBe("OK\r\n");
  });
});

describe("HC-05 modes", () => {
  it("is in data mode at 9600 baud with EN low, AT mode at 38400 with EN high", () => {
    const d = hc05(ctx());
    expect(d.serial).toMatchObject({ baud: 9600, rxPin: "rxd", txPin: "txd" });
    d.write("en", { kind: "level", level: 1 }, 0);
    expect(d.serial!.baud).toBe(38400);
    d.write("en", { kind: "level", level: 0 }, 1);
    expect(d.serial!.baud).toBe(9600);
    // EN tied high to a supply is AT mode from the start.
    expect(hc05(ctx(1)).serial!.baud).toBe(38400);
    expect(hc05(ctx(0)).serial!.baud).toBe(9600);
  });

  it("data mode runs at the baud AT+UART set", () => {
    const d = atMode();
    say(d, "AT+UART=57600,0,0\r\n");
    d.write("en", { kind: "level", level: 0 }, 0);
    expect(d.serial!.baud).toBe(57600);
  });

  it("in data mode AT commands are just text for the phone, not answered", () => {
    const d = hc05(ctx());
    d.setScene("paired", true);
    expect(say(d, "AT\r\n")).toBe("");
    expect(d.visual(0)).toMatchObject({ toPhone: "AT" });
  });
});

describe("HC-05 data mode and the phone", () => {
  it("shows the board's last line to the phone while paired; nothing while unpaired", () => {
    const d = hc05(ctx());
    say(d, "lost\r\n");
    expect(d.visual(0)).toEqual({ kind: "bluetooth", paired: false, toPhone: "", fromPhone: "" });
    d.setScene("paired", true);
    say(d, "hello ");
    expect(d.visual(0)).toMatchObject({ paired: true, toPhone: "hello " }); // the partial line shows
    say(d, "phone\r\nsecond");
    expect(d.visual(0)).toMatchObject({ toPhone: "hello phone" });
  });

  it("the message knob sends the phone's line plus CR LF to the board, only while paired", () => {
    const d = hc05(ctx());
    expect(d.scene).toEqual([
      { id: "paired", kind: "toggle", value: false },
      { id: "message", kind: "text", value: "" },
    ]);
    d.setScene("message", "ignored");
    expect(d.serial!.transmit(64, 0)).toEqual([]);
    d.setScene("paired", true);
    expect(d.scene[0]).toMatchObject({ value: true });
    d.setScene("message", "go");
    expect(d.serial!.transmit(64, 0)).toEqual([0x67, 0x6f, 0x0d, 0x0a]);
    expect(d.serial!.transmit(64, 0)).toEqual([]);
    expect(d.visual(0)).toMatchObject({ fromPhone: "go" });
  });

  it("transmit honours its byte limit", () => {
    const d = hc05(ctx());
    d.setScene("paired", true);
    d.setScene("message", "abcdef");
    expect(d.serial!.transmit(3, 0)).toEqual(bytes("abc"));
    expect(d.serial!.transmit(64, 0)).toEqual(bytes("def\r\n"));
  });

  it("no phone traffic in AT mode", () => {
    const d = atMode();
    d.setScene("paired", true);
    d.setScene("message", "hi");
    expect(d.serial!.transmit(64, 0)).toEqual([]);
  });

  it("STATE follows the paired knob; the other pins are the board's", () => {
    const d = hc05(ctx());
    expect(d.read("state", 0)).toBe(0);
    d.setScene("paired", true);
    expect(d.read("state", 0)).toBe(1);
    d.setScene("paired", false);
    expect(d.read("state", 0)).toBe(0);
    expect(d.read("txd", 0)).toBeNull();
    expect(d.read("en", 0)).toBeNull();
  });

  it("AT+STATE? reports the pairing", () => {
    const d = atMode();
    expect(say(d, "AT+STATE?\r\n")).toBe("+STATE:INITIALIZED\r\nOK\r\n");
    d.setScene("paired", true);
    expect(say(d, "AT+STATE?\r\n")).toBe("+STATE:PAIRED\r\nOK\r\n");
  });
});

describe("HC-05 outgoing queue", () => {
  it("keeps a few KB at most, dropping the oldest", () => {
    const d = hc05(ctx());
    d.setScene("paired", true);
    for (let i = 0; i < 2000; i++) d.setScene("message", `line ${i}`);
    const out = text(d.serial!.transmit(100_000, 0));
    expect(out.length).toBeLessThanOrEqual(4096);
    expect(out.endsWith("line 1999\r\n")).toBe(true);
    expect(out).not.toContain("line 0\r\n");
  });
});
