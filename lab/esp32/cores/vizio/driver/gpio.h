// Vizio Lab: VIZIO_NOT_EMULATED. The lab's native ESP32 core runs the sketch
// on Linux and reaches the diagram's parts through the Arduino API only.
#pragma once
#error "not emulated by Vizio Lab: ESP-IDF's GPIO driver (driver/gpio.h: gpio_set_level and friends). Hint: use pinMode()/digitalWrite()/digitalRead()."
