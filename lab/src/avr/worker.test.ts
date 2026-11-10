// @vitest-environment node
// The AVR worker's logic, driven directly (in the thread it runs in, the
// same handler serves the parent port).

import { afterEach, describe, expect, it } from "vitest";
import { obstacleCar } from "../../../src/examples/obstacleCar";
import { nanoBench, unoBench } from "../fixtures";
import { Asm } from "./asm";
import type { AvrOut } from "./protocol";
import { createAvrHandler, type AvrHandler } from "./worker";

const UBRR0L = 0xc4;
const UCSR0B = 0xc1;
const UDR0 = 0xc6;
const DDRB = 0x04;
const PORTB = 0x05;

/** Says "Hi" on Serial at 9600 baud, sets D13 high, then waits. */
const hello = () => {
  const a = new Asm();
  a.store(UBRR0L, 103).store(UCSR0B, 0x08);
  a.store(UDR0, 0x48);
  a.waitSet(0xc0, 5).store(UDR0, 0x69);
  a.sbi(DDRB, 5).sbi(PORTB, 5);
  return a.halt().hex();
};

let handler: AvrHandler | null = null;
afterEach(() => handler?.dispose());

function setup() {
  const out: AvrOut[] = [];
  handler = createAvrHandler((m) => out.push(m), { reportMs: 5 });
  return { h: handler, out };
}
const boardId = (d: { parts: { id: string; type: string }[] }) =>
  d.parts.find((p) => p.type.startsWith("arduino"))!.id;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("the AVR worker", () => {
  it("builds the board from a design, loads a program and reports Serial bytes, pins and visuals", async () => {
    const { h, out } = setup();
    const d = unoBench();
    h.handle({ type: "design", design: d, boardId: boardId(d) });
    expect(out).toContainEqual({ type: "board", variant: "uno" });
    h.handle({ type: "load", hex: hello() });
    expect(out).toContainEqual({ type: "loaded", bytes: expect.any(Number) });
    h.runner()!.stepCycles(40_000);
    const serial = out
      .filter((m) => m.type === "serial")
      .flatMap((m) => [...(m as { bytes: Uint8Array }).bytes]);
    expect(String.fromCharCode(...serial)).toBe("Hi");
    await wait(30);
    expect(out).toContainEqual({
      type: "pins",
      pins: [["d13", { kind: "level", level: 1 }]],
    });
    expect(out.some((m) => m.type === "visuals")).toBe(true);
  });

  it("keeps the program and the scene across a design update", () => {
    const { h } = setup();
    const d = unoBench();
    h.handle({ type: "design", design: d, boardId: boardId(d) });
    h.handle({ type: "load", hex: hello() });
    const runner = h.runner();
    const sonar = d.parts.find((p) => p.type === "hc-sr04")!.id;
    h.handle({ type: "scene", partId: sonar, id: "distance", value: 120 });
    h.handle({
      type: "design",
      design: { ...d, name: "Renamed" },
      boardId: boardId(d),
    });
    expect(h.runner()).toBe(runner);
    const knob = h.board()!.devices.find((sd) => sd.part.id === sonar)!.device!
      .scene[0];
    expect(knob.value).toBe(120);
  });

  it("starts a Nano for a Nano design and an Uno for the obstacle car", () => {
    const { h, out } = setup();
    const nano = nanoBench();
    h.handle({ type: "design", design: nano, boardId: boardId(nano) });
    const car = obstacleCar();
    h.handle({ type: "design", design: car, boardId: boardId(car) });
    expect(out.filter((m) => m.type === "board")).toEqual([
      { type: "board", variant: "nano" },
      { type: "board", variant: "uno" },
    ]);
  });

  it("answers mistakes with an error message, not a throw", () => {
    const { h, out } = setup();
    h.handle({ type: "load", hex: hello() });
    const d = unoBench();
    h.handle({ type: "design", design: d, boardId: "nope" });
    h.handle({ type: "design", design: d, boardId: boardId(d) });
    h.handle({ type: "load", hex: ":0100000000FE\n:00000001FF\n" });
    expect(out.filter((m) => m.type === "error")).toEqual([
      {
        type: "error",
        during: "load",
        message: expect.stringMatching(/design first/),
      },
      {
        type: "error",
        during: "design",
        message: expect.stringMatching(/not an Uno or a Nano/),
      },
      {
        type: "error",
        during: "load",
        message: expect.stringMatching(/checksum/),
      },
    ]);
  });
});
