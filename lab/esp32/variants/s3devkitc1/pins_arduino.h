// Vizio Lab: the ESP32-S3-DevKitC-1 (ESP32-S3-WROOM-1 N16R8) pin map.
//
// Pin numbers are ESP32-S3 GPIO numbers, as in arduino-esp32's variants/esp32s3
// (https://github.com/espressif/arduino-esp32/blob/master/variants/esp32s3/pins_arduino.h)
// and Vizio's part data (src/parts/defs/esp32-s3-devkitc-1.ts, with its sources).
#pragma once

#include <stdint.h>

#define VIZIO_BOARD_ID "esp32-s3-devkitc-1"
#define VIZIO_BOARD_NAME "ESP32-S3-DevKitC-1"
#define VIZIO_CHIP_MODEL "ESP32-S3"
#define VIZIO_CHIP_REVISION 0
// ESP32-S3 datasheet: "LED PWM controller … 8 channels", 14-bit timers; the
// LEDC clock is the 80 MHz APB clock.
#define VIZIO_LEDC_CHANNELS 8
#define VIZIO_LEDC_MAX_BITS 14
// WROOM-1 N16R8: 16 MB flash, 8 MB octal PSRAM.
#define VIZIO_FLASH_BYTES (16u * 1024 * 1024)
#define VIZIO_PSRAM_BYTES (8u * 1024 * 1024)

#define EXTERNAL_NUM_INTERRUPTS 46
#define NUM_DIGITAL_PINS 49
#define NUM_ANALOG_INPUTS 20
#define SOC_GPIO_PIN_COUNT 49

#define analogInputToDigitalPin(p) (((p) < 20) ? (analogChannelToDigitalPin(p)) : -1)
#define digitalPinToInterrupt(p) (((p) < 49) ? (p) : -1)
#define digitalPinHasPWM(p) ((p) < 49)

// The board's RGB LED (a WS2812 on GPIO48 on v1.0; GPIO38 on v1.1). On a real
// board LED_BUILTIN drives it over RMT; the lab has no RMT, so here it is a
// plain pin and rgbLedWrite() drives it high for any colour.
static const uint8_t LED_BUILTIN = 48;
#define BUILTIN_LED LED_BUILTIN
#define LED_BUILTIN LED_BUILTIN
#define PIN_RGB_LED 48
#define RGB_BUILTIN LED_BUILTIN
#define RGB_BRIGHTNESS 64

static const uint8_t TX = 43;
static const uint8_t RX = 44;

static const uint8_t SDA = 8;
static const uint8_t SCL = 9;

static const uint8_t SS = 10;
static const uint8_t MOSI = 11;
static const uint8_t MISO = 13;
static const uint8_t SCK = 12;

// ADC1 channels 0-9 are GPIO1-10, ADC2 channels 0-9 GPIO11-20 (user guide).
static const uint8_t A0 = 1;
static const uint8_t A1 = 2;
static const uint8_t A2 = 3;
static const uint8_t A3 = 4;
static const uint8_t A4 = 5;
static const uint8_t A5 = 6;
static const uint8_t A6 = 7;
static const uint8_t A7 = 8;
static const uint8_t A8 = 9;
static const uint8_t A9 = 10;
static const uint8_t A10 = 11;
static const uint8_t A11 = 12;
static const uint8_t A12 = 13;
static const uint8_t A13 = 14;
static const uint8_t A14 = 15;
static const uint8_t A15 = 16;
static const uint8_t A16 = 17;
static const uint8_t A17 = 18;
static const uint8_t A18 = 19;
static const uint8_t A19 = 20;

static const uint8_t T1 = 1;
static const uint8_t T2 = 2;
static const uint8_t T3 = 3;
static const uint8_t T4 = 4;
static const uint8_t T5 = 5;
static const uint8_t T6 = 6;
static const uint8_t T7 = 7;
static const uint8_t T8 = 8;
static const uint8_t T9 = 9;
static const uint8_t T10 = 10;
static const uint8_t T11 = 11;
static const uint8_t T12 = 12;
static const uint8_t T13 = 13;
static const uint8_t T14 = 14;

// Default pins of Serial1 and Serial2 when begin() is given none.
#define VIZIO_RX1 15
#define VIZIO_TX1 16
#define VIZIO_RX2 19
#define VIZIO_TX2 20

static inline int8_t vizio_adc_channel(uint8_t gpio) {
  if (gpio >= 1 && gpio <= 20) return (int8_t)(gpio - 1);
  return -1;
}

// "The 45 GPIO pins are numbered from 0 ~ 21 and 26 ~ 48. All these pins can
// be configured either as input or output" (ESP32-S3 TRM 6.1).
static inline bool vizio_gpio_valid(int gpio) {
  return (gpio >= 0 && gpio <= 21) || (gpio >= 26 && gpio <= 48);
}

static inline bool vizio_gpio_input_only(int gpio) {
  (void)gpio;
  return false;
}
