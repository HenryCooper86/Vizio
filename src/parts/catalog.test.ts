import { CATALOG, getPart, searchParts } from "./catalog";
import {
  defaultSettings,
  resolvePins,
  type Figure,
  type PartDef,
  type PinDef,
  type SettingValues,
} from "./types";

// Every settings combination worth checking: booleans both ways, each choice
// option, numbers at their default.
function settingsCombos(part: PartDef): SettingValues[] {
  let combos: SettingValues[] = [{}];
  for (const s of part.settings ?? []) {
    const values: (boolean | number | string)[] =
      s.type === "boolean"
        ? [true, false]
        : s.type === "choice"
          ? s.options.map((o) => o.value)
          : [s.default];
    combos = combos.flatMap((c) => values.map((v) => ({ ...c, [s.id]: v })));
  }
  return combos;
}

function isFigure(v: unknown): v is Figure {
  return (
    typeof v === "object" &&
    v !== null &&
    typeof (v as Figure).value === "number" &&
    typeof (v as Figure).source === "string"
  );
}

function figures(pin: PinDef): [string, Figure][] {
  return Object.entries(pin).filter((e): e is [string, Figure] =>
    isFigure(e[1]),
  );
}

function eachResolved(
  fn: (part: PartDef, pins: PinDef[], s: SettingValues) => void,
) {
  for (const part of CATALOG) {
    for (const s of settingsCombos(part)) fn(part, resolvePins(part, s), s);
  }
}

function unoPin(id: string, settings: SettingValues = {}): PinDef {
  const pin = resolvePins(getPart("arduino-uno-r3")!, settings).find(
    (p) => p.id === id,
  );
  if (!pin) throw new Error(`no uno pin ${id}`);
  return pin;
}

describe("part catalog", () => {
  it("every part has unique id and unique pin ids", () => {
    const ids = CATALOG.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    eachResolved((part, pins, s) => {
      const pinIds = pins.map((p) => p.id);
      expect(new Set(pinIds).size, `${part.id} ${JSON.stringify(s)}`).toBe(
        pinIds.length,
      );
    });
  });

  it("pin ids are identical across settings", () => {
    for (const part of CATALOG) {
      const base = resolvePins(part, defaultSettings(part)).map((p) => p.id);
      for (const s of settingsCombos(part)) {
        expect(
          resolvePins(part, s).map((p) => p.id),
          `${part.id} ${JSON.stringify(s)}`,
        ).toEqual(base);
      }
    }
  });

  it("every figure has an http(s) source listed in part.sources", () => {
    for (const part of CATALOG) {
      for (const url of part.sources) expect(url).toMatch(/^https?:\/\//);
    }
    eachResolved((part, pins) => {
      for (const pin of pins) {
        for (const [field, fig] of figures(pin)) {
          const where = `${part.id} ${pin.id}.${field}`;
          expect(fig.source, where).toMatch(/^https?:\/\//);
          expect(part.sources, where).toContain(fig.source);
        }
      }
    });
  });

  it("ties reference existing pins", () => {
    eachResolved((part, pins) => {
      const ids = new Set(pins.map((p) => p.id));
      for (const tie of part.ties ?? []) {
        for (const id of tie)
          expect(ids.has(id), `${part.id} tie ${id}`).toBe(true);
      }
    });
  });

  it("followsPin references an existing pin", () => {
    eachResolved((part, pins) => {
      const ids = new Set(pins.map((p) => p.id));
      for (const pin of pins) {
        if (pin.logic && "followsPin" in pin.logic) {
          expect(
            ids.has(pin.logic.followsPin),
            `${part.id} ${pin.id} follows ${pin.logic.followsPin}`,
          ).toBe(true);
        }
      }
    });
  });

  it("every io pin has logic and tolerant5V defined", () => {
    eachResolved((part, pins) => {
      for (const pin of pins.filter((p) => p.kind === "io")) {
        expect(pin.logic, `${part.id} ${pin.id}`).toBeDefined();
        expect(pin.tolerant5V, `${part.id} ${pin.id}`).toBeDefined();
      }
    });
  });

  it("uno facts", () => {
    const uno = getPart("arduino-uno-r3")!;
    expect(uno).toBeDefined();
    expect(uno.category).toBe("Boards");

    const pins = resolvePins(uno, {});
    const byCap = (cap: string) =>
      pins
        .filter((p) => p.caps?.includes(cap as never))
        .map((p) => p.label)
        .sort();
    expect(byCap("pwm")).toEqual(["D10", "D11", "D3", "D5", "D6", "D9"]);
    expect(byCap("i2c-sda")).toEqual(["A4"]);
    expect(byCap("i2c-scl")).toEqual(["A5"]);
    expect(byCap("uart-rx")).toEqual(["D0"]);
    expect(byCap("uart-tx")).toEqual(["D1"]);

    const io = pins.filter((p) => p.kind === "io");
    expect(io.map((p) => p.id).sort()).toEqual(
      [
        ...Array.from({ length: 14 }, (_, i) => `d${i}`),
        ...Array.from({ length: 6 }, (_, i) => `a${i}`),
      ].sort(),
    );
    for (const p of io) {
      expect(p.tolerant5V, p.id).toBe(true);
      expect(p.logic && "value" in p.logic && p.logic.value, p.id).toBe(5);
    }

    expect(unoPin("vin").kind).toBe("power-in");
    expect(unoPin("vin").powersPart).toBe(true);
    expect(unoPin("5v").kind).toBe("power-rail");
    expect(unoPin("3v3").kind).toBe("power-out");
    for (const id of ["reset", "aref", "ioref"])
      expect(unoPin(id).kind).toBe("reserved");

    const grounds = pins.filter((p) => p.kind === "ground").map((p) => p.id);
    expect(grounds.sort()).toEqual(["gnd1", "gnd2", "gnd3"]);
    expect(uno.ties?.some((tie) => grounds.every((g) => tie.includes(g)))).toBe(
      true,
    );

    expect(uno.poweredBySetting).toBe("usb");
    expect(defaultSettings(uno).usb).toBe(true);

    // The figures the warning rules read. A wrong value should fail here.
    const fig = (f: Figure | undefined) =>
      f && { value: f.value, estimate: f.estimate ?? false };
    for (const p of io) {
      expect(fig(p.maxCurrentMa), p.id).toEqual({ value: 20, estimate: false });
    }
    expect(fig(unoPin("3v3").volts)).toEqual({ value: 3.3, estimate: false });
    expect(fig(unoPin("3v3").maxCurrentMa)).toEqual({
      value: 50,
      estimate: false,
    });
    expect(fig(unoPin("vin").minInVolts)).toEqual({
      value: 7,
      estimate: false,
    });
    expect(fig(unoPin("vin").maxInVolts)).toEqual({
      value: 12,
      estimate: false,
    });
    expect(fig(unoPin("5v").volts)).toEqual({ value: 5, estimate: false });
    expect(fig(unoPin("5v", { usb: true }).maxCurrentMa)).toEqual({
      value: 450,
      estimate: true,
    });
    expect(fig(unoPin("5v", { usb: false }).maxCurrentMa)).toEqual({
      value: 120,
      estimate: true,
    });
  });

  it("uno 5V budget depends on how the board is powered", () => {
    const usb = unoPin("5v", { usb: true }).maxCurrentMa!;
    const vin = unoPin("5v", { usb: false }).maxCurrentMa!;
    expect(usb.value).toBeGreaterThan(0);
    expect(vin.value).toBeGreaterThan(0);
    expect(usb.value).not.toBe(vin.value);
    expect(unoPin("5v").maxCurrentMa).toEqual(usb); // resolvePins fills defaults
  });
});

describe("searchParts", () => {
  it("matches name and keywords, case-insensitive, every word must match", () => {
    expect(searchParts("uno").map((p) => p.id)).toContain("arduino-uno-r3");
    expect(searchParts("  ARDUINO   Uno ").map((p) => p.id)).toContain(
      "arduino-uno-r3",
    );
    expect(searchParts("arduino zzz")).toEqual([]);
  });

  it("returns every part for an empty query", () => {
    expect(searchParts("")).toEqual(CATALOG);
  });

  it.todo('searchParts("ultrasonic") returns HC-SR04');
});
