// The small I²C OLED screens (R197): what each one is, how much text its
// glass holds in the console's model, and what a maker's code calls it.
//
// The console treats every OLED as a text screen of 8 x 16 pixel cells (the
// 128x64 SSD1306's 16 characters by 4 rows, kept as it was), so a screen
// holds width / 8 characters on height / 16 rows. The pixels themselves are
// not modelled: the SH1106's 132-column RAM (two columns before the panel,
// page addressing only) and the SSD1315's 64-pixel window in the SSD1306's
// 128 columns matter to the code that writes pixels, and each driver library
// named below does that; the text path hands the lines to the screen as the
// maker's library would have drawn them.

export type OledScreen = {
  /** The controller chip on the module. */
  controller: "ssd1306" | "sh1106" | "ssd1315";
  /** Pixels across and down. */
  width: number;
  height: number;
  /** Characters across and rows down in the model's 8 x 16 pixel cells. */
  columns: number;
  rows: number;
  /** The 7-bit I²C address. */
  address: number;
  /** Arduino: the Adafruit SSD1306 class at this size, or a U8g2 constructor. */
  arduino: { lib: "adafruit" } | { lib: "u8g2"; ctor: string };
  /** MicroPython: the driver module, how it is built, and how it is installed. */
  micropython: { module: string; ctor: string; mip: string; centred?: boolean };
  /** luma.oled: the device class and its size arguments. */
  luma: { cls: string; size: string };
};

const cells = (width: number, height: number) => ({ columns: Math.floor(width / 8), rows: Math.floor(height / 16) });

export const OLED_SCREENS: Record<string, OledScreen> = {
  "ssd1306-oled-i2c": {
    controller: "ssd1306", width: 128, height: 64, ...cells(128, 64), address: 0x3c,
    arduino: { lib: "adafruit" },
    micropython: { module: "ssd1306", ctor: "ssd1306.SSD1306_I2C(128, 64, i2c)", mip: "ssd1306" },
    luma: { cls: "ssd1306", size: "" },
  },
  "ssd1306-oled-128x32-i2c": {
    controller: "ssd1306", width: 128, height: 32, ...cells(128, 32), address: 0x3c,
    arduino: { lib: "adafruit" },
    micropython: { module: "ssd1306", ctor: "ssd1306.SSD1306_I2C(128, 32, i2c)", mip: "ssd1306" },
    luma: { cls: "ssd1306", size: ", width=128, height=32" },
  },
  "sh1106-oled-i2c": {
    controller: "sh1106", width: 128, height: 64, ...cells(128, 64), address: 0x3c,
    arduino: { lib: "u8g2", ctor: "U8G2_SH1106_128X64_NONAME_F_HW_I2C" },
    micropython: { module: "sh1106", ctor: "sh1106.SH1106_I2C(128, 64, i2c)", mip: "github:robert-hh/SH1106" },
    luma: { cls: "sh1106", size: "" },
  },
  "waveshare-oled-049-i2c": {
    controller: "ssd1315", width: 64, height: 32, ...cells(64, 32), address: 0x3c,
    arduino: { lib: "u8g2", ctor: "U8G2_SSD1306_64X32_1F_F_HW_I2C" },
    micropython: { module: "ssd1306", ctor: "ssd1306.SSD1306_I2C(64, 32, i2c)", mip: "ssd1306", centred: true },
    luma: { cls: "ssd1315", size: ", width=64, height=32" },
  },
};

export const OLED_TYPES = Object.keys(OLED_SCREENS);
export const isOledType = (type: string | undefined): boolean => type !== undefined && type in OLED_SCREENS;
/** The screen of an OLED part type; the 128x64 SSD1306's for anything else. */
export const oledScreen = (type: string | undefined): OledScreen => OLED_SCREENS[type ?? ""] ?? OLED_SCREENS["ssd1306-oled-i2c"];

/** MicroPython's line that builds an OLED's driver, with its address where that isn't the driver's own 0x3C (R218). */
export const oledCtor = (type: string | undefined, address: number): string => {
  const { address: usual, micropython } = oledScreen(type);
  return address === usual ? micropython.ctor : `${micropython.ctor.slice(0, -1)}, addr=0x${address.toString(16).toUpperCase()})`;
};
