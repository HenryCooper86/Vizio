// The colour screens' code comments (R198): the helpers every language prints
// (src/sim/devices/screenCode.ts), in the console's helpers, the console
// sketch and the starter program. The code around them is the same in either
// language.

import type { Lang } from "./lang";
import type { ScreenNotes } from "../sim/devices/screenCode";

export const SCREEN_NOTES: Record<Lang, ScreenNotes> = {
  en: {
    command: "One command: CS low, DC low for the command byte, DC high for its data, then CS high",
    start: "Reset the screen, send its start-up table, then wake it: it shows nothing until then",
    window: "The address window the pixels fill, row by row, then the write command and the pixels",
    rect: "A rectangle of one colour (RGB565: 0xF800 red, 0x07E0 green, 0x001F blue), cut to the screen",
    text: "A line of text, each font dot a square of SIZE pixels; characters past the right edge are left out",
    font: "MicroPython's 8x8 font (font_petme128_8x8, MIT): characters 32 to 127, a byte a column, bit 0 at the top",
    table: "The start-up: a command, how many data bytes follow, then the bytes",
    frame: "The picture is kept here, a bit a pixel (1 is white), because the screen is write-only; CS is active HIGH, and each line's address goes out with its bits turned end for end",
  },
  zh: {
    command: "发送一条命令：CS 拉低；命令字节时 DC 为低，后面的数据时 DC 为高；最后 CS 拉高",
    start: "复位屏幕，发送启动表，再唤醒它：在这之前屏幕什么都不显示",
    window: "先设定像素要填满的地址窗口（逐行填写），再发送写入命令和像素",
    rect: "画一个单色矩形（RGB565：0xF800 红、0x07E0 绿、0x001F 蓝），超出屏幕的部分会被裁掉",
    text: "写一行文字，字体的每个点画成边长 SIZE 像素的方块；超出右边缘的字符不画",
    font: "MicroPython 的 8x8 字体（font_petme128_8x8，MIT 许可）：字符 32 到 127，每列一个字节，第 0 位在最上面",
    table: "启动表：一条命令、后面数据字节的个数，然后是这些字节",
    frame: "图像保存在这里，每个像素一位（1 为白），因为屏幕只能写入、不能读回；CS 为高电平有效，每一行的地址要把各位前后颠倒后再发送",
  },
};
