// Vizio Lab: SPI over the board bridge's spi.transfer (R209). Bytes clocked out
// on the SCK and MOSI pins reach the simulated devices wired to them (the SPI
// colour screens, the Arducam), each while its own chip select is low; the
// sketch drives CS and a screen's DC as GPIO, as on a real board. Mode 0, MSB
// first only, as in the browser's simulator: another mode or bit order sends
// nothing and reads zeros, and says so once. Writes that need no answer wait
// in a buffer until anything else reaches the bridge or the program sleeps, so
// a screen fill is a few requests, never one per byte; the order of GPIO and
// SPI is exactly the sketch's. So are transfers whose answer the bridge has
// said is zeros: after a `quiet` reply, until the next other bridge call (R210).
#pragma once

#include <stdint.h>

#include "Arduino.h"

#define SPI_LSBFIRST 0
#define SPI_MSBFIRST 1

#define SPI_MODE0 0
#define SPI_MODE1 1
#define SPI_MODE2 2
#define SPI_MODE3 3

#define SPI_CLOCK_DIV2 0x00101001
#define SPI_CLOCK_DIV4 0x00241001
#define SPI_CLOCK_DIV8 0x004c1001
#define SPI_CLOCK_DIV16 0x009c1001
#define SPI_CLOCK_DIV32 0x013c1001
#define SPI_CLOCK_DIV64 0x027c1001

// Bus numbers as arduino-esp32 3.3.0 gives them (cores/esp32/esp32-hal-spi.h): the ESP32 has FSPI 1, HSPI 2 and VSPI 3;
// every other chip FSPI 0 and HSPI 1, with no VSPI. The global SPI is VSPI on the ESP32 and FSPI elsewhere
// (libraries/SPI/src/SPI.cpp, last lines).
#if defined(CONFIG_IDF_TARGET_ESP32)
#define FSPI 1
#define HSPI 2
#define VSPI 3
#else
#define FSPI 0
#define HSPI 1
#endif
class SPISettings {
 public:
  SPISettings() : _clock(1000000), _bitOrder(MSBFIRST), _dataMode(SPI_MODE0) {}
  SPISettings(uint32_t clock, uint8_t bitOrder, uint8_t dataMode)
      : _clock(clock), _bitOrder(bitOrder), _dataMode(dataMode) {}
  uint32_t _clock;
  uint8_t _bitOrder;
  uint8_t _dataMode;
};

class SPIClass {
 public:
  SPIClass(uint8_t spi_bus = HSPI);
  ~SPIClass();
  bool begin(int8_t sck = -1, int8_t miso = -1, int8_t mosi = -1, int8_t ss = -1);
  void end();

  void setHwCs(bool use);
  void setBitOrder(uint8_t bitOrder);
  void setDataMode(uint8_t dataMode);
  void setFrequency(uint32_t freq);
  void setClockDivider(uint32_t clockDiv);
  uint32_t getClockDivider();

  void beginTransaction(SPISettings settings);
  void endTransaction(void);
  void transfer(void *data, uint32_t size);
  uint8_t transfer(uint8_t data);
  uint16_t transfer16(uint16_t data);
  uint32_t transfer32(uint32_t data);
  void transferBytes(const uint8_t *data, uint8_t *out, uint32_t size);
  void transferBits(uint32_t data, uint32_t *out, uint8_t bits);
  void write(uint8_t data);
  void write16(uint16_t data);
  void write32(uint32_t data);
  void writeBytes(const uint8_t *data, uint32_t size);
  void writePixels(const void *data, uint32_t size);
  void writePattern(const uint8_t *data, uint8_t size, uint32_t repeat);

  int8_t pinSS() { return _ss; }

 private:
  bool live();
  void put(const uint8_t *data, size_t n);
  void exchange(const uint8_t *out, uint8_t *in, size_t n);
  void csLow();
  void csHigh();
  uint8_t _bus;
  int8_t _sck = -1, _miso = -1, _mosi = -1;
  int8_t _ss = -1;
  uint32_t _div = 0;
  uint32_t _freq = 1000000;
  uint8_t _bitOrder = MSBFIRST;
  uint8_t _dataMode = SPI_MODE0;
  bool _begun = false;
  bool _hwCs = false;
  bool _inTx = false;
  bool _saidMode = false;
};

extern SPIClass SPI;
