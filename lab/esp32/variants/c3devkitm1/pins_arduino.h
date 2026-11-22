// Vizio Lab: the ESP32-C3-DevKitM-1 (ESP32-C3-MINI-1, 4 MB flash) pin map.
//
// Pin numbers are ESP32-C3 GPIO numbers, as in arduino-esp32's variants/esp32c3
// (https://github.com/espressif/arduino-esp32/blob/master/variants/esp32c3/pins_arduino.h)
// and Vizio's part data (src/parts/defs/esp32-c3-devkitm-1.ts, with its sources).
#pragma once

#include <stdint.h>

#define VIZIO_BOARD_ID "esp32-c3-devkitm-1"
#define VIZIO_BOARD_NAME "ESP32-C3-DevKitM-1"
#define VIZIO_CHIP_MODEL "ESP32-C3"
// A stand-in: the chip's revisions run v0.3, v0.4 and v1.1.
#define VIZIO_CHIP_REVISION 4
// ESP32-C3 datasheet: "32-bit RISC-V single-core processor", "Clock speed: up to 160 MHz".
#define VIZIO_CHIP_CORES 1
#define VIZIO_CPU_MHZ 160
// "LED PWM controller, with up to 6 channels" (datasheet); 14-bit timers
// (ESP-IDF's soc_caps.h for the chip: SOC_LEDC_TIMER_BIT_WIDTH 14).
#define VIZIO_LEDC_CHANNELS 6
#define VIZIO_LEDC_MAX_BITS 14
// MINI-1-N4: 4 MB flash, no PSRAM.
#define VIZIO_FLASH_BYTES (4u * 1024 * 1024)
#define VIZIO_PSRAM_BYTES 0u
// "Two UARTs" and one I2C controller (datasheet; soc_caps.h: SOC_UART_NUM 2,
// SOC_I2C_NUM 1): there is no Serial2 and no Wire1 on this chip, as in
// arduino-esp32, where a sketch naming either doesn't compile.
#define VIZIO_UART_COUNT 2
#define VIZIO_I2C_COUNT 1

#define EXTERNAL_NUM_INTERRUPTS 22
#define NUM_DIGITAL_PINS 22
#define NUM_ANALOG_INPUTS 6
#define SOC_GPIO_PIN_COUNT 22

#define analogInputToDigitalPin(p) (((p) < 6) ? (analogChannelToDigitalPin(p)) : -1)
#define digitalPinToInterrupt(p) (((p) < 22) ? (p) : -1)
#define digitalPinHasPWM(p) ((p) < 22)

// The board's RGB LED (an addressable LED on GPIO8). On a real board
// LED_BUILTIN drives it over RMT; the lab has no RMT, so here it is a plain
// pin and rgbLedWrite() drives it high for any colour, as on the S3 board.
static const uint8_t LED_BUILTIN = 8;
#define BUILTIN_LED LED_BUILTIN
#define LED_BUILTIN LED_BUILTIN
#define PIN_RGB_LED 8
#define RGB_BUILTIN LED_BUILTIN
#define RGB_BRIGHTNESS 64

static const uint8_t TX = 21;
static const uint8_t RX = 20;

static const uint8_t SDA = 8;
static const uint8_t SCL = 9;

static const uint8_t SS = 7;
static const uint8_t MOSI = 6;
static const uint8_t MISO = 5;
static const uint8_t SCK = 4;

// ADC1 channels 0-4 are GPIO0-4. A5 (GPIO5) is ADC2's one channel, which the
// lab does not read, as Vizio's part data leaves it out: "ADC2 of some chip
// revisions is not operable" (datasheet §4.2.2.1).
static const uint8_t A0 = 0;
static const uint8_t A1 = 1;
static const uint8_t A2 = 2;
static const uint8_t A3 = 3;
static const uint8_t A4 = 4;
static const uint8_t A5 = 5;

// Default pins of Serial1 when begin() is given none (arduino-esp32's
// HardwareSerial.h for the ESP32-C3: RX1 18, TX1 19). There is no Serial2.
#define VIZIO_RX1 18
#define VIZIO_TX1 19
#define VIZIO_RX2 -1
#define VIZIO_TX2 -1

static inline int8_t vizio_adc_channel(uint8_t gpio) {
  return gpio <= 4 ? (int8_t)gpio : -1;
}

// "22 … GPIO pins" numbered GPIO0-GPIO21 (datasheet; SOC_GPIO_PIN_COUNT 22).
static inline bool vizio_gpio_valid(int gpio) {
  return gpio >= 0 && gpio <= 21;
}

static inline bool vizio_gpio_input_only(int gpio) {
  (void)gpio;
  return false;
}
