// Vizio Lab's native ESP32 core: the C-level API (names and values as in
// arduino-esp32 3.3, so sketches written for a real ESP32 compile unchanged).
// Everything here runs on Linux and reaches the diagram's parts through the
// Vizio Lab board bridge (vizio_bridge.h). Written for Vizio; no code is taken
// from arduino-esp32 beyond its public API names and constant values.
#pragma once

#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <inttypes.h>

#include "esp32-hal-log.h"
#include "esp_err.h"
#include "esp32-hal-timer.h"

#ifndef ESP32
#define ESP32 1
#endif

#define ESP_ARDUINO_VERSION_MAJOR 3
#define ESP_ARDUINO_VERSION_MINOR 3
#define ESP_ARDUINO_VERSION_PATCH 0
#define ESP_ARDUINO_VERSION_VAL(major, minor, patch) (((major) << 16) | ((minor) << 8) | (patch))
#define ESP_ARDUINO_VERSION \
  ESP_ARDUINO_VERSION_VAL(ESP_ARDUINO_VERSION_MAJOR, ESP_ARDUINO_VERSION_MINOR, ESP_ARDUINO_VERSION_PATCH)
#define ESP_ARDUINO_VERSION_STR "3.3.0"

// Attributes that place code or data in a memory region on the chip: no
// meaning on the host.
#define IRAM_ATTR
#define DRAM_ATTR
#define RTC_DATA_ATTR
#define RTC_NOINIT_ATTR
#define RTC_IRAM_ATTR
#define EXT_RAM_ATTR
#define WORD_ALIGNED_ATTR __attribute__((aligned(4)))
#define NOINLINE_ATTR __attribute__((noinline))
#define ARDUINO_ISR_ATTR
#define ARDUINO_ISR_FLAG 0

// ---- digital

#define LOW 0x0
#define HIGH 0x1

#define INPUT 0x01
#define OUTPUT 0x03
#define PULLUP 0x04
#define INPUT_PULLUP 0x05
#define PULLDOWN 0x08
#define INPUT_PULLDOWN 0x09
#define OPEN_DRAIN 0x10
#define OUTPUT_OPEN_DRAIN 0x13
#define ANALOG 0xC0

#define DISABLED 0x00
#define RISING 0x01
#define FALLING 0x02
#define CHANGE 0x03
#define ONLOW 0x04
#define ONHIGH 0x05
#define ONLOW_WE 0x0C
#define ONHIGH_WE 0x0D

#define LSBFIRST 0
#define MSBFIRST 1

#define NOT_A_PIN -1
#define NOT_A_PORT -1
#define NOT_AN_INTERRUPT -1
#define NOT_ON_TIMER 0

#define PI 3.1415926535897932384626433832795
#define HALF_PI 1.5707963267948966192313216916398
#define TWO_PI 6.283185307179586476925286766559
#define DEG_TO_RAD 0.017453292519943295769236907684886
#define RAD_TO_DEG 57.295779513082320876798154814105
#define EULER 2.718281828459045235360287471352

#define SERIAL 0x0
#define DISPLAY 0x1

#define _min(a, b) ((a) < (b) ? (a) : (b))
#define _max(a, b) ((a) > (b) ? (a) : (b))
#define constrain(amt, low, high) ((amt) < (low) ? (low) : ((amt) > (high) ? (high) : (amt)))
#define radians(deg) ((deg) * DEG_TO_RAD)
#define degrees(rad) ((rad) * RAD_TO_DEG)
#define sq(x) ((x) * (x))

#define clockCyclesPerMicrosecond() ((long int)240)
#define clockCyclesToMicroseconds(a) ((a) / clockCyclesPerMicrosecond())
#define microsecondsToClockCycles(a) ((a) * clockCyclesPerMicrosecond())

#define lowByte(w) ((uint8_t)((w) & 0xff))
#define highByte(w) ((uint8_t)((w) >> 8))
#define bitRead(value, bit) (((value) >> (bit)) & 0x01)
#define bitSet(value, bit) ((value) |= (1UL << (bit)))
#define bitClear(value, bit) ((value) &= ~(1UL << (bit)))
#define bitToggle(value, bit) ((value) ^= (1UL << (bit)))
#define bitWrite(value, bit, bitvalue) ((bitvalue) ? bitSet(value, bit) : bitClear(value, bit))
#define bit(b) (1UL << (b))
#define _BV(b) (1UL << (b))

// Interrupts are the bridge poll thread's callbacks (see esp32-hal-gpio.cpp):
// noInterrupts() holds them off until interrupts().
#define interrupts() vizio_interrupts()
#define noInterrupts() vizio_no_interrupts()
#define sei() vizio_interrupts()
#define cli() vizio_no_interrupts()

typedef bool boolean;
typedef uint8_t byte;
typedef unsigned int word;

typedef void (*voidFuncPtr)(void);
typedef void (*voidFuncPtrArg)(void *);

#ifdef __cplusplus
extern "C" {
#endif

void vizio_interrupts(void);
void vizio_no_interrupts(void);

// Register access is not emulated: libraries that take a pin's port register
// for fast bit-banging (Adafruit BusIO's software SPI) compile, but their
// writes land in this memory, not on the pins. Use digitalWrite() instead.
extern volatile uint32_t vizio_gpio_out_reg[2];
extern volatile uint32_t vizio_gpio_in_reg[2];
extern volatile uint32_t vizio_gpio_enable_reg[2];
#define digitalPinToPort(pin) (((pin) > 31) ? 1 : 0)
#define digitalPinToBitMask(pin) (1UL << ((pin) % 32))
#define digitalPinToTimer(pin) (0)
#define portOutputRegister(port) (&vizio_gpio_out_reg[(port) ? 1 : 0])
#define portInputRegister(port) (&vizio_gpio_in_reg[(port) ? 1 : 0])
#define portModeRegister(port) (&vizio_gpio_enable_reg[(port) ? 1 : 0])

void pinMode(uint8_t pin, uint8_t mode);
void digitalWrite(uint8_t pin, uint8_t val);
int digitalRead(uint8_t pin);

void attachInterrupt(uint8_t pin, voidFuncPtr handler, int mode);
void attachInterruptArg(uint8_t pin, voidFuncPtrArg handler, void *arg, int mode);
void detachInterrupt(uint8_t pin);
void enableInterrupt(uint8_t pin);
void disableInterrupt(uint8_t pin);

// ---- analog in

typedef enum {
  ADC_0db,
  ADC_2_5db,
  ADC_6db,
  ADC_11db,
  ADC_ATTENDB_MAX
} adc_attenuation_t;
#define ADC_ATTEN_DB_12 ADC_11db

uint16_t analogRead(uint8_t pin);
uint32_t analogReadMilliVolts(uint8_t pin);
void analogReadResolution(uint8_t bits);
void analogSetAttenuation(adc_attenuation_t attenuation);
void analogSetPinAttenuation(uint8_t pin, adc_attenuation_t attenuation);
#if defined(CONFIG_IDF_TARGET_ESP32)
void analogSetWidth(uint8_t bits);
#endif
void analogSetClockDiv(uint8_t clockDiv);
int8_t digitalPinToAnalogChannel(uint8_t pin);
int8_t analogChannelToDigitalPin(uint8_t channel);
bool adcAttachPin(uint8_t pin);

// ---- LEDC (PWM)

typedef enum {
  NOTE_C, NOTE_Cs, NOTE_D, NOTE_Eb, NOTE_E, NOTE_F, NOTE_Fs, NOTE_G, NOTE_Gs, NOTE_A, NOTE_Bb, NOTE_B, NOTE_MAX
} note_t;

bool ledcAttach(uint8_t pin, uint32_t freq, uint8_t resolution);
bool ledcAttachChannel(uint8_t pin, uint32_t freq, uint8_t resolution, uint8_t channel);
bool ledcWrite(uint8_t pin, uint32_t duty);
bool ledcWriteChannel(uint8_t channel, uint32_t duty);
uint32_t ledcWriteTone(uint8_t pin, uint32_t freq);
uint32_t ledcWriteNote(uint8_t pin, note_t note, uint8_t octave);
uint32_t ledcRead(uint8_t pin);
uint32_t ledcReadFreq(uint8_t pin);
bool ledcDetach(uint8_t pin);
uint32_t ledcChangeFrequency(uint8_t pin, uint32_t freq, uint8_t resolution);
bool ledcOutputInvert(uint8_t pin, bool out_invert);

void analogWrite(uint8_t pin, int value);
void analogWriteFrequency(uint8_t pin, uint32_t freq);
void analogWriteResolution(uint8_t pin, uint8_t bits);

#if defined(CONFIG_IDF_TARGET_ESP32)
void dacWrite(uint8_t pin, uint8_t value);
void dacDisable(uint8_t pin);
#endif

// ---- time

unsigned long millis(void);
unsigned long micros(void);
void delay(uint32_t ms);
void delayMicroseconds(uint32_t us);
void yield(void);
int64_t esp_timer_get_time(void);

// ---- misc

uint32_t esp_random(void);
void esp_fill_random(void *buf, size_t len);
void randomSeed(unsigned long seed);
long map(long x, long in_min, long in_max, long out_min, long out_max);

char *itoa(int value, char *str, int radix);
char *ltoa(long value, char *str, int radix);
char *utoa(unsigned value, char *str, int radix);
char *ultoa(unsigned long value, char *str, int radix);
char *lltoa(long long value, char *str, int radix);
char *ulltoa(unsigned long long value, char *str, int radix);
char *dtostrf(double val, signed char width, unsigned char prec, char *sout);

void shiftOut(uint8_t dataPin, uint8_t clockPin, uint8_t bitOrder, uint8_t val);
uint8_t shiftIn(uint8_t dataPin, uint8_t clockPin, uint8_t bitOrder);

// On a plain pin (the lab has no RMT): any colour drives it high.
void rgbLedWrite(uint8_t pin, uint8_t red_val, uint8_t green_val, uint8_t blue_val);
#define neopixelWrite(p, r, g, b) rgbLedWrite(p, r, g, b)

// Called by the core's main() once; a sketch never calls these.
void initArduino(void);
void setup(void);
void loop(void);

#ifdef __cplusplus
}
#endif
