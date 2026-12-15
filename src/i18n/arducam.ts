// The Arducam Mini 2MP Plus's code comments (R203): the helper every language
// prints (src/sim/devices/arducamCode.ts), in the console's helpers, the
// console sketch and the starter program. The code around them is the same in
// either language.

import type { Lang } from "./lang";
import type { ArducamNotes } from "../sim/devices/arducamCode";

export const ARDUCAM_NOTES: Record<Lang, ArducamNotes> = {
  en: {
    spi: "Arducam Mini 2MP Plus: SPI mode 0, 4 MHz (8 MHz at most); CS stays low for a whole cycle",
    reg: "An ArduChip register: a write sends the address with bit 7 set and then the value; a read sends the address and then one more byte clocks the value out",
    sensor: "An OV2640 register over I2C at 0x30: a write is the register and its value; a read writes the register, then reads one byte",
    setup: "Check the wiring first: the test register echoes what was written, and the OV2640's chip ID (0x26 at register 0x0A) answers on I2C",
    tables: "A real sensor sends nothing until it is set up: after the reset the ArduCAM library writes about 400 register pairs (its OV2640 JPEG tables). They are left out here; the simulated sensor starts after any register write that follows the reset",
    capture: "Clear the FIFO, start a capture, wait for the done flag, read the size from three registers, then read every byte in one burst",
    burst: "The burst: command 0x3C, then one byte per clock for the whole picture, all in one cycle",
  },
  zh: {
    spi: "Arducam Mini 2MP Plus：SPI 模式 0，4 MHz（最高 8 MHz）；整个周期内 CS 保持为低",
    reg: "ArduChip 寄存器：写入时先发地址（第 7 位置 1）再发数值；读取时先发地址，再多发一个字节把数值时钟读出来",
    sensor: "通过 I2C 访问 0x30 处 OV2640 的寄存器：写入是寄存器号加数值；读取是先写寄存器号，再读一个字节",
    setup: "先检查接线：测试寄存器应回显写入的值，OV2640 的芯片 ID（寄存器 0x0A 为 0x26）应能通过 I2C 读到",
    tables: "真实的传感器在设置好之前不会输出任何东西：复位之后 ArduCAM 库会写入约 400 对寄存器（OV2640 的 JPEG 表）。这里省略了它们；模拟的传感器在复位后的任意一次寄存器写入后开始工作",
    capture: "清空 FIFO，开始拍摄，等待完成标志，从三个寄存器读出大小，再一次突发读出所有字节",
    burst: "突发读取：命令 0x3C，之后每个时钟一个字节，整幅图像都在同一个周期内读完",
  },
};
