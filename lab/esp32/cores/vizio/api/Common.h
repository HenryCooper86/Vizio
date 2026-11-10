// Vizio Lab: stands in for ArduinoCore-API's Common.h, which the vendored
// Print/Stream/String files include. Not taken from ArduinoCore-API: its
// Common.h declares HIGH/LOW, INPUT/OUTPUT and the pin functions as enums,
// while arduino-esp32 (whose API this core follows) uses plain integer
// macros and uint8_t parameters, so `digitalWrite(p, !digitalRead(p))` keeps
// compiling. The ESP32 declarations come from esp32-hal.h instead.
#pragma once

#include "../esp32-hal.h"
#include "../vizio_minmax.h"
