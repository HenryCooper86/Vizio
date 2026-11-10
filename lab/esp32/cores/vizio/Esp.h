// Vizio Lab: the ESP object. Chip facts (model, cores, flash and PSRAM size)
// are the board's; the heap figures are fixed stand-ins, not measurements;
// restart() starts the sketch again from setup(), as a reset does.
#pragma once

#include <stdint.h>

#include "api/String.h"

class EspClass {
 public:
  EspClass() {}
  ~EspClass() {}
  [[noreturn]] void restart();

  uint32_t getHeapSize();
  uint32_t getFreeHeap();
  uint32_t getMinFreeHeap();
  uint32_t getMaxAllocHeap();
  uint32_t getPsramSize();
  uint32_t getFreePsram();
  uint32_t getMinFreePsram();
  uint32_t getMaxAllocPsram();

  uint16_t getChipRevision();
  const char *getChipModel();
  uint8_t getChipCores();
  uint32_t getCpuFreqMHz();
  uint32_t getCycleCount();
  const char *getSdkVersion();
  const char *getCoreVersion();

  void deepSleep(uint64_t time_us);

  uint32_t getFlashChipSize();
  uint32_t getFlashChipSpeed();
  uint32_t getSketchSize();
  uint32_t getFreeSketchSpace();
  String getSketchMD5();

  uint64_t getEfuseMac();
};

extern EspClass ESP;
