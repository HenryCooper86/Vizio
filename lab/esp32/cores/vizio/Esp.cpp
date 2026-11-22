// Vizio Lab: the ESP object (see Esp.h).
#include "Esp.h"

#include <sys/stat.h>

#include "Arduino.h"
#include "vizio_bridge.h"
#include "vizio_internal.h"

namespace vizio {
[[noreturn]] void restart();
const char *programPath();
}  // namespace vizio

EspClass ESP;

// Stand-ins, not measurements: the sketch runs on the host's memory. Roughly
// what an empty Arduino sketch has free on each chip.
#if defined(CONFIG_IDF_TARGET_ESP32S3)
static const uint32_t HEAP_SIZE = 390u * 1024;
static const uint32_t FREE_HEAP = 350u * 1024;
#else
static const uint32_t HEAP_SIZE = 320u * 1024;
static const uint32_t FREE_HEAP = 280u * 1024;
#endif

void EspClass::restart() { vizio::restart(); }

uint32_t EspClass::getHeapSize() { return HEAP_SIZE; }
uint32_t EspClass::getFreeHeap() { return FREE_HEAP; }
uint32_t EspClass::getMinFreeHeap() { return FREE_HEAP; }
uint32_t EspClass::getMaxAllocHeap() { return FREE_HEAP / 2; }
uint32_t EspClass::getPsramSize() { return VIZIO_PSRAM_BYTES; }
uint32_t EspClass::getFreePsram() { return VIZIO_PSRAM_BYTES; }
uint32_t EspClass::getMinFreePsram() { return VIZIO_PSRAM_BYTES; }
uint32_t EspClass::getMaxAllocPsram() { return VIZIO_PSRAM_BYTES; }

uint16_t EspClass::getChipRevision() { return VIZIO_CHIP_REVISION; }
const char *EspClass::getChipModel() { return VIZIO_CHIP_MODEL; }
// Two cores at 240 MHz unless the board's variant says otherwise (the ESP32-C3: one at 160 MHz).
#ifndef VIZIO_CHIP_CORES
#define VIZIO_CHIP_CORES 2
#endif
#ifndef VIZIO_CPU_MHZ
#define VIZIO_CPU_MHZ 240
#endif
uint8_t EspClass::getChipCores() { return VIZIO_CHIP_CORES; }
uint32_t EspClass::getCpuFreqMHz() { return VIZIO_CPU_MHZ; }
uint32_t EspClass::getCycleCount() { return (uint32_t)((uint64_t)esp_timer_get_time() * (uint64_t)VIZIO_CPU_MHZ); }
const char *EspClass::getSdkVersion() { return "Vizio Lab native core (not ESP-IDF)"; }
const char *EspClass::getCoreVersion() { return ESP_ARDUINO_VERSION_STR; }

void EspClass::deepSleep(uint64_t time_us) {
  // A deep sleep ends in a reset: the sketch starts again after the time.
  vizio_log('I', "sleep", "deep sleep for %llu us: the sketch starts again after it", (unsigned long long)time_us);
  vizio::releasePins();
  vizio::sleepSeconds(time_us / 1e6);
  vizio::restart();
}

uint32_t EspClass::getFlashChipSize() { return VIZIO_FLASH_BYTES; }
uint32_t EspClass::getFlashChipSpeed() { return 80000000; }

uint32_t EspClass::getSketchSize() {
  struct stat st;
  if (stat(vizio::programPath(), &st) != 0) return 0;
  return (uint32_t)st.st_size;
}

uint32_t EspClass::getFreeSketchSpace() { return 1310720; }
String EspClass::getSketchMD5() { return String(""); }

uint64_t EspClass::getEfuseMac() {
  // A fixed stand-in under Espressif's OUI (24:0A:C4), different per board.
  uint64_t h = 1469598103934665603ULL;
  for (const char *p = VIZIO_BOARD_ID; *p; p++) h = (h ^ (uint8_t)*p) * 1099511628211ULL;
  uint64_t mac = 0x24ULL | (0x0AULL << 8) | (0xC4ULL << 16) | ((h & 0xFFFFFFULL) << 24);
  return mac;
}
