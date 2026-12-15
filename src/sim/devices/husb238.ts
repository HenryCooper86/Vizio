// HUSB238 USB-C PD "dummy" breakout (Adafruit, product 5807) on I²C at 0x08.
// The registers are Adafruit's library's (see husb238Math.ts). The board asks
// an unseen USB-C charger for the voltage its jumpers say (the `volts` and
// `amps` settings) and "the jumper settings apply at startup until I²C
// commands arrive"; this model starts with that contract, and a host can
// then choose another offered voltage (write SRC_PDO, then GO_COMMAND = 1).
// The simulated charger offers all six voltages (5, 9, 12, 15, 18, 20 V) at
// the part's current setting; real chargers offer fewer, which is not
// modelled. The checks stay on the jumper voltage: the V+ pin's figure is the
// setting, so a contract the code changes is shown on the part and read back,
// but rule 2 and rule 4 are not re-run for it.
// A real part answers the request after a delay; here it is at once.

import type { DeviceFactory } from "../types";
import { HUSB238_ADDRESS, HUSB238_GO, HUSB238_REG, HUSB238_VOLTS, SELECT_CODE, currentCode, voltCode } from "./husb238Math";

export const husb238: DeviceFactory = (ctx) => {
  const volts0 = Number(ctx.part.settings?.volts ?? 5);
  const amps = Number(ctx.part.settings?.amps ?? 1);
  const code = currentCode(amps);
  const jumper = Math.max(0, HUSB238_VOLTS.indexOf(volts0 as (typeof HUSB238_VOLTS)[number]));
  let contract = jumper;
  let select = contract; // the SRC_PDO choice, an index into HUSB238_VOLTS
  let pointer = 0;

  const byteAt = (reg: number): number => {
    if (reg === HUSB238_REG.status0) return (voltCode(HUSB238_VOLTS[contract]) << 4) | code;
    if (reg === HUSB238_REG.status1) return (1 << 6) | (1 << 3); // attached; PD response 1 = success
    if (reg >= HUSB238_REG.pdo5 && reg <= HUSB238_REG.pdo20) return 0x80 | code; // detected, at the part's current
    if (reg === HUSB238_REG.srcPdo) return SELECT_CODE[select] << 4;
    return 0;
  };

  return {
    type: "husb238-pd",
    partId: ctx.partId,
    scene: [],
    setScene() {},
    write() {},
    read: () => null,
    i2c: {
      address: HUSB238_ADDRESS,
      write(bytes) {
        if (!bytes.length) return;
        pointer = bytes[0];
        if (bytes.length < 2) return;
        if (pointer === HUSB238_REG.srcPdo) {
          const i = SELECT_CODE.indexOf((bytes[1] >> 4) as (typeof SELECT_CODE)[number]);
          if (i >= 0) select = i;
        } else if (pointer === HUSB238_REG.go) {
          if (bytes[1] & HUSB238_GO.request) contract = select;
          if (bytes[1] & HUSB238_GO.reset) contract = jumper; // a hard reset: back to what the jumpers ask for
        }
      },
      read(count, register) {
        if (register !== undefined) pointer = register;
        const out = Array.from({ length: Math.min(count, 64) }, (_, i) => byteAt(pointer + i));
        pointer += out.length;
        return out;
      },
    },
    tick() {},
    visual: () => ({ kind: "power", volts: HUSB238_VOLTS[contract], amps: Math.round(((ctx.loadMa?.() ?? 0) / 1000) * 100) / 100, charge: null }),
  };
};
