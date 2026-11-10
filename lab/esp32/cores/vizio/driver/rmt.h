// Vizio Lab: VIZIO_NOT_EMULATED. The lab's native ESP32 core runs the sketch
// on Linux and reaches the diagram's parts through the Arduino API only.
#pragma once
#error "not emulated by Vizio Lab: the RMT peripheral (driver/rmt.h). Hint: drive the pin with digitalWrite()/ledcWrite(); WS2812 LEDs over RMT can't run here."
