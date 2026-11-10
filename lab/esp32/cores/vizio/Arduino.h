// Vizio Lab's native ESP32 core (vizio:esp32): Arduino.h.
//
// The API of arduino-esp32 3.3 (names, signatures and constant values), so a
// sketch written for a real ESP32 DevKitC or ESP32-S3 compiles unchanged; it
// runs as a Linux program whose pins, I2C, PWM, ADC and UARTs are the parts
// in Vizio's diagram, reached through the Vizio Lab board bridge. Not real
// firmware: ESP-IDF calls, registers, Wi-Fi and Bluetooth are not emulated,
// and timing is the host's.
//
// Print, Printable, Stream, String, WCharacter and IPAddress are
// ArduinoCore-API's (api/, LGPL-2.1, see api/LICENSE).
#ifndef Arduino_h
#define Arduino_h

#include <stdint.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <inttypes.h>

#include "pins_arduino.h"
#include "esp32-hal.h"
#include "esp_err.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "freertos/semphr.h"
#include "freertos/queue.h"
#include "pgmspace.h"

#define F_CPU 240000000L

#ifdef __cplusplus
#include <algorithm>
#include <cmath>
#include <functional>

#include "vizio_minmax.h"
#include "api/WCharacter.h"
#include "WString.h"
#include "Stream.h"
#include "Printable.h"
#include "Print.h"
#include "IPAddress.h"
#include "HardwareSerial.h"
#include "Esp.h"
#include "FunctionalInterrupt.h"

using namespace arduino;

unsigned long pulseIn(uint8_t pin, uint8_t state, unsigned long timeout = 1000000L);
unsigned long pulseInLong(uint8_t pin, uint8_t state, unsigned long timeout = 1000000L);

long random(long howbig);
long random(long howsmall, long howbig);

uint16_t makeWord(uint16_t w);
uint16_t makeWord(uint8_t h, uint8_t l);
#define word(...) makeWord(__VA_ARGS__)

void tone(uint8_t pin, unsigned int frequency, unsigned long duration = 0);
void noTone(uint8_t pin);
#endif

#endif  // Arduino_h
