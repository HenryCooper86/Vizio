// The Arducam Mini 2MP Plus's protocol, the one copy (R203): the registers the
// ArduChip answers on SPI, the sensor's chip ID on I²C, the picture the
// simulator hands back, and the steps a host takes to get one. The device
// model answers these; the Serial Monitor shell and the scripted helpers run
// `arducamCapture`; the sketch and the Python helper source carry the same
// steps as code (arducamCode.ts).
//
// Sources. Arducam's hardware page for the Mini 2MP Plus: SPI "mode 0 with POL =
// 0 and PHA = 1" (as the page writes it), 8 MHz at most, "a command phase with
// variable data phase" with CS held low for the whole cycle; the OV2640's I²C
// address "0x60 for write and 0x61 for read" (7-bit 0x30), "writing value 0x01
// to the OV2640 register 0xFF", "reading value 0x26 from the OV2640 register
// 0x0A"; "It should be well initialized before normal operation, or else there
// is no output from the sensor"; single capture mode: "After issuing a capture
// command via SPI port, the ArduCAM will wait for a new frame and buffer the
// one entire image data to the frame buffer, and then assert the completion
// flag bit in the register" which the user polls; burst read: "only need to send
// a read command then read multiple image data in one SPI read operation cycle".
// The register numbers are the maker's library (ArduCAM/Arduino, ArduCAM.h and
// ov2640_regs.h, MIT): a write sets bit 7 of the address (RWBIT 0x80), a read
// sends the address with bit 7 clear and then one more byte clocks the value
// out; ARDUCHIP_TEST1 0x00, ARDUCHIP_FIFO 0x04 (FIFO_CLEAR_MASK 0x01,
// FIFO_START_MASK 0x02, FIFO_RDPTR_RST_MASK 0x10, FIFO_WRPTR_RST_MASK 0x20),
// ARDUCHIP_TRIG 0x41 (CAP_DONE_MASK 0x08), the FIFO's size in FIFO_SIZE1-3
// 0x42-0x44 (the library keeps 7 bits of the third, 23 bits in all),
// BURST_FIFO_READ 0x3C, SINGLE_FIFO_READ 0x3D; OV2640_CHIPID_HIGH 0x0A and
// OV2640_CHIPID_LOW 0x0B, which the library's example checks as 0x26 and 0x41 or
// 0x42 (the simulator answers 0x42).
//
// What is the simulation's own, and said so: the picture is a small synthetic
// JPEG of the scene (160 x 120, 8 x 8 flat blocks, grey), not what the sensor
// sees and not its size (a real frame is tens of kilobytes); the sensor's ~400
// setup registers are not modelled beyond "it has been reset and then set up",
// which is when it starts sending a frame; registers the library names but the
// simulator does not use (ARDUCHIP_MODE, TIM, GPIO) hold what was written; the
// ArduChip's revision register and the rest read 0.

export const ARDUCAM_SENSOR_ADDRESS = 0x30;
/** The OV2640's chip ID: PIDH 0x26 at register 0x0A, PIDL 0x42 at 0x0B, in the sensor's register bank 1 (0xFF = 0x01). */
export const OV2640 = { bank: 0xff, chipIdHigh: 0x0a, chipIdLow: 0x0b, pidHigh: 0x26, pidLow: 0x42, reset: 0x12, resetValue: 0x80, clock: 0x15 } as const;

export const ARDUCHIP = {
  test: 0x00,
  mode: 0x02,
  fifo: 0x04,
  gpio: 0x06,
  burst: 0x3c,
  single: 0x3d,
  rev: 0x40,
  trig: 0x41,
  size1: 0x42,
  size2: 0x43,
  size3: 0x44,
  writeBit: 0x80,
  clear: 0x01,
  start: 0x02,
  rdPtrReset: 0x10,
  wrPtrReset: 0x20,
  capDone: 0x08,
} as const;

/** The value the library's example writes to the test register and expects back. */
export const ARDUCAM_TEST_VALUE = 0x55;
/** How long the sensor takes to come out of its reset in the library's setup (delay(100)). */
export const SENSOR_RESET_MS = 100;
/** The longest a host waits for the capture-done flag, in the simulation's milliseconds. */
export const CAPTURE_TIMEOUT_MS = 2000;

// ---- The picture --------------------------------------------------------------

export const JPEG_WIDTH = 160;
export const JPEG_HEIGHT = 120;
const BLOCKS_X = JPEG_WIDTH / 8;
const BLOCKS_Y = JPEG_HEIGHT / 8;

/** The scene a frame is made of: the camera knob's brightness and the frame counter at the moment of capture. */
export type JpegScene = { light: number; counter: number };

/** Standard luminance DC Huffman table (ITU T.81 Annex K.3): code lengths 1..16 and the symbols in order. */
const DC_COUNTS = [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
const DC_SYMBOLS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
/** The AC table is one code, "0" for end-of-block (symbol 0x00): every block here is only its DC value. */
const AC_COUNTS = [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const AC_SYMBOLS = [0x00];

/** The canonical Huffman codes of a table (T.81 Annex C): symbol -> [code, length]. */
function codes(counts: number[], symbols: number[]): Map<number, [number, number]> {
  const out = new Map<number, [number, number]>();
  let code = 0;
  let k = 0;
  for (let len = 1; len <= 16; len++) {
    for (let i = 0; i < counts[len - 1]; i++) out.set(symbols[k++], [code++, len]);
    code <<= 1;
  }
  return out;
}

/** A grey level 0..255 for the block at (bx, by): the scene's light across a gentle ramp, and a bright block that moves with the frame counter. */
export function blockLevel(scene: JpegScene, bx: number, by: number): number {
  const light = Math.min(100, Math.max(0, scene.light)) / 100;
  const ramp = 0.55 + 0.35 * (bx / (BLOCKS_X - 1)) - 0.1 * (by / (BLOCKS_Y - 1));
  const bar = by === Math.floor(BLOCKS_Y / 2) && bx === ((scene.counter % BLOCKS_X) + BLOCKS_X) % BLOCKS_X ? 1.4 : 1;
  return Math.min(255, Math.max(0, Math.round(255 * light * ramp * bar)));
}

/**
 * A baseline JPEG of the scene: 160 x 120, one grey component, every 8 x 8
 * block a flat level (its DC value alone), quantised by 8 so the level rounds
 * to the nearest integer. A decoder reads it as an ordinary JPEG.
 */
export function sceneJpeg(scene: JpegScene): number[] {
  const out: number[] = [0xff, 0xd8];
  const seg = (marker: number, body: number[]) => out.push(0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 0xff, ...body);
  seg(0xe0, [0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 0, 0, 1, 0, 1, 0, 0]); // JFIF 1.1, no density, no thumbnail
  seg(0xdb, [0x00, ...new Array<number>(64).fill(8)]); // one quantisation table: all 8
  seg(0xc0, [8, JPEG_HEIGHT >> 8, JPEG_HEIGHT & 0xff, JPEG_WIDTH >> 8, JPEG_WIDTH & 0xff, 1, 1, 0x11, 0]);
  seg(0xc4, [0x00, ...DC_COUNTS, ...DC_SYMBOLS]);
  seg(0xc4, [0x10, ...AC_COUNTS, ...AC_SYMBOLS]);
  seg(0xda, [1, 1, 0x00, 0, 63, 0]);
  const dc = codes(DC_COUNTS, DC_SYMBOLS);
  const ac = codes(AC_COUNTS, AC_SYMBOLS);
  let acc = 0;
  let nbits = 0;
  const put = (value: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      acc = (acc << 1) | ((value >> i) & 1);
      if (++nbits === 8) {
        out.push(acc);
        if (acc === 0xff) out.push(0x00); // a data byte of 0xFF is followed by a stuffed 0x00
        acc = 0;
        nbits = 0;
      }
    }
  };
  let last = 0;
  for (let by = 0; by < BLOCKS_Y; by++)
    for (let bx = 0; bx < BLOCKS_X; bx++) {
      const q = blockLevel(scene, bx, by) - 128; // level-shifted DC, divided by the quantiser 8 and multiplied by the block's 8
      const diff = q - last;
      last = q;
      const cat = diff === 0 ? 0 : 32 - Math.clz32(Math.abs(diff));
      const [code, len] = dc.get(cat)!;
      put(code, len);
      if (cat) put(diff < 0 ? diff + (1 << cat) - 1 : diff, cat);
      const [eob, eobLen] = ac.get(0x00)!;
      put(eob, eobLen);
    }
  if (nbits) put((1 << (8 - nbits)) - 1, 8 - nbits); // pad the last byte with ones
  out.push(0xff, 0xd9);
  return out;
}

// ---- The host's steps ---------------------------------------------------------

/** What a host reaches the camera through: a CS-framed SPI transaction, the sensor's I²C, and the clock. */
export type ArduCamLink = {
  /** One SPI cycle with CS held low: the bytes sent, the bytes clocked back (the same count). */
  spi(bytes: number[]): number[];
  /** The sensor's I²C: bytes written, then bytes read from where the last write pointed. */
  i2cWrite(bytes: number[]): boolean;
  i2cRead(count: number): number[];
  /** Lets `ms` of the simulation's time pass. */
  wait(ms: number): void;
};

export type ArduCamResult =
  | { ok: true; bytes: number[] }
  | { ok: false; why: "spi" | "sensor" | "timeout" | "empty" };

const regWrite = (link: ArduCamLink, reg: number, value: number) => void link.spi([reg | ARDUCHIP.writeBit, value]);
const regRead = (link: ArduCamLink, reg: number): number => link.spi([reg & 0x7f, 0])[1] ?? 0;
const sensorWrite = (link: ArduCamLink, reg: number, value: number) => link.i2cWrite([reg, value]);
const sensorRead = (link: ArduCamLink, reg: number): number => {
  link.i2cWrite([reg]);
  return link.i2cRead(1)[0] ?? 0;
};

/**
 * One picture, step for step as the sketch and the Python helper do it: the
 * test register echoes 0x55 (the SPI wiring works), the OV2640's chip ID reads
 * 0x26 0x42 (the I²C wiring works), the sensor is reset and set up, the FIFO is
 * cleared and a capture started, the done flag polled, the length read from the
 * three size registers and every byte burst-read in one SPI cycle.
 */
export function arducamCapture(link: ArduCamLink): ArduCamResult {
  regWrite(link, ARDUCHIP.test, ARDUCAM_TEST_VALUE);
  if (regRead(link, ARDUCHIP.test) !== ARDUCAM_TEST_VALUE) return { ok: false, why: "spi" };
  sensorWrite(link, OV2640.bank, 0x01);
  if (sensorRead(link, OV2640.chipIdHigh) !== OV2640.pidHigh) return { ok: false, why: "sensor" };
  const low = sensorRead(link, OV2640.chipIdLow);
  if (low !== 0x41 && low !== OV2640.pidLow) return { ok: false, why: "sensor" };
  // The library's own reset and, after its register tables, the one write that follows them.
  sensorWrite(link, OV2640.reset, OV2640.resetValue);
  link.wait(SENSOR_RESET_MS);
  sensorWrite(link, OV2640.bank, 0x01);
  sensorWrite(link, OV2640.clock, 0x00);
  regWrite(link, ARDUCHIP.fifo, ARDUCHIP.clear);
  regWrite(link, ARDUCHIP.fifo, ARDUCHIP.clear);
  regWrite(link, ARDUCHIP.fifo, ARDUCHIP.start);
  let waited = 0;
  while ((regRead(link, ARDUCHIP.trig) & ARDUCHIP.capDone) === 0) {
    if (waited >= CAPTURE_TIMEOUT_MS) return { ok: false, why: "timeout" };
    link.wait(1);
    waited++;
  }
  const length = regRead(link, ARDUCHIP.size1) | (regRead(link, ARDUCHIP.size2) << 8) | ((regRead(link, ARDUCHIP.size3) & 0x7f) << 16);
  if (length === 0) return { ok: false, why: "empty" };
  const got = link.spi([ARDUCHIP.burst, ...new Array<number>(length).fill(0)]);
  regWrite(link, ARDUCHIP.fifo, ARDUCHIP.clear);
  return { ok: true, bytes: got.slice(1) };
}

/** What the Python code raises, and the scripted helpers with it, for each way a capture can fail. */
export const ARDUCAM_ERRORS = {
  spi: "no echo from the camera on SPI: check CS, MOSI, MISO, SCK and GND",
  sensor: "no OV2640 answered on I2C: check SDA, SCL and power",
  timeout: "the capture never finished: is the sensor set up?",
  empty: "the capture finished but the FIFO is empty",
} as const;

/** Whether a picture's bytes are a JPEG as the library's own loop tells it: they start FF D8 and end FF D9. */
export const isJpeg = (b: readonly number[]): boolean => b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[b.length - 2] === 0xff && b[b.length - 1] === 0xd9;
