// Vizio Lab: attachInterrupt() with a std::function (a lambda that captures).
#pragma once

#include <stdint.h>

#include <functional>

void attachInterrupt(uint8_t pin, std::function<void(void)> intRoutine, int mode);
