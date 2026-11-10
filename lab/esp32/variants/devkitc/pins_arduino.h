// Vizio Lab: the ESP32 DevKitC (ESP32-WROOM-32E) pin map.
//
// Pin numbers are ESP32 GPIO numbers, as in arduino-esp32's variants/esp32
// (https://github.com/espressif/arduino-esp32/blob/master/variants/esp32/pins_arduino.h)
// and Vizio's part data (src/parts/defs/esp32-devkitc.ts, with its sources).
#pragma once

#include <stdint.h>

#define VIZIO_BOARD_ID "esp32-devkitc"
#define VIZIO_BOARD_NAME "ESP32 DevKitC"
#define VIZIO_CHIP_MODEL "ESP32-D0WD-V3"
#define VIZIO_CHIP_REVISION 3
// ESP32 datasheet: "Up to 16 channels" of LED PWM (8 high-speed, 8 low-speed),
// 20-bit timers; the LEDC clock is the 80 MHz APB clock.
#define VIZIO_LEDC_CHANNELS 16
#define VIZIO_LEDC_MAX_BITS 20
// WROOM-32E: 4 MB flash, no PSRAM.
#define VIZIO_FLASH_BYTES (4u * 1024 * 1024)
#define VIZIO_PSRAM_BYTES 0u

#define EXTERNAL_NUM_INTERRUPTS 16
#define NUM_DIGITAL_PINS 40
#define NUM_ANALOG_INPUTS 16
#define SOC_GPIO_PIN_COUNT 40

#define analogInputToDigitalPin(p) (((p) < 20) ? (analogChannelToDigitalPin(p)) : -1)
#define digitalPinToInterrupt(p) (((p) < 40) ? (p) : -1)
#define digitalPinHasPWM(p) ((p) < 34)

// Not a user LED on Espressif's DevKitC V4 (it has only a power LED), but most
// DevKitC-style boards sold put one on GPIO2, and sketches expect it there.
static const uint8_t LED_BUILTIN = 2;
#define BUILTIN_LED LED_BUILTIN
#define LED_BUILTIN LED_BUILTIN

static const uint8_t TX = 1;
static const uint8_t RX = 3;

static const uint8_t SDA = 21;
static const uint8_t SCL = 22;

static const uint8_t SS = 5;
static const uint8_t MOSI = 23;
static const uint8_t MISO = 19;
static const uint8_t SCK = 18;

// ADC1 channels 0-7 are GPIO36, 37, 38, 39, 32, 33, 34, 35; ADC2 channels
// 0-9 are GPIO4, 0, 2, 15, 13, 12, 14, 27, 25, 26 (ESP32 datasheet, pin list).
// GPIO37 and GPIO38 aren't brought out on the module, so A1/A2 don't exist.
static const uint8_t A0 = 36;
static const uint8_t A3 = 39;
static const uint8_t A4 = 32;
static const uint8_t A5 = 33;
static const uint8_t A6 = 34;
static const uint8_t A7 = 35;
static const uint8_t A10 = 4;
static const uint8_t A11 = 0;
static const uint8_t A12 = 2;
static const uint8_t A13 = 15;
static const uint8_t A14 = 13;
static const uint8_t A15 = 12;
static const uint8_t A16 = 14;
static const uint8_t A17 = 27;
static const uint8_t A18 = 25;
static const uint8_t A19 = 26;

static const uint8_t T0 = 4;
static const uint8_t T1 = 0;
static const uint8_t T2 = 2;
static const uint8_t T3 = 15;
static const uint8_t T4 = 13;
static const uint8_t T5 = 12;
static const uint8_t T6 = 14;
static const uint8_t T7 = 27;
static const uint8_t T8 = 33;
static const uint8_t T9 = 32;

static const uint8_t DAC1 = 25;
static const uint8_t DAC2 = 26;

// Default pins of Serial1 and Serial2 when begin() is given none.
#define VIZIO_RX1 26
#define VIZIO_TX1 27
#define VIZIO_RX2 16
#define VIZIO_TX2 17

// GPIO channel -> ADC channel number as arduino-esp32 counts them (ADC1 0-9,
// ADC2 10-19), -1 for none.
static inline int8_t vizio_adc_channel(uint8_t gpio) {
  static const int8_t ch[40] = {
      /* 0 */ 11, -1, 12, -1, 10, -1, -1, -1, -1, -1,
      /* 10 */ -1, -1, 15, 14, 16, 13, -1, -1, -1, -1,
      /* 20 */ -1, -1, -1, -1, -1, 18, 19, 17, -1, -1,
      /* 30 */ -1, -1, 4, 5, 6, 7, 0, 1, 2, 3};
  return gpio < 40 ? ch[gpio] : -1;
}

// "34 GPIOs (0-19, 21-23, 25-27, 32-39)" (ESP32 TRM 6.2.1).
static inline bool vizio_gpio_valid(int gpio) {
  return (gpio >= 0 && gpio <= 19) || (gpio >= 21 && gpio <= 23) || (gpio >= 25 && gpio <= 27) ||
         (gpio >= 32 && gpio <= 39);
}

// "GPIO pins 34-39 are input-only. These pins do not feature an output driver
// or internal pull-up/pull-down circuitry" (ESP32 datasheet).
static inline bool vizio_gpio_input_only(int gpio) { return gpio >= 34 && gpio <= 39; }
