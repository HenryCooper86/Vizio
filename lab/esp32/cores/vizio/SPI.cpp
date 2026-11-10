// Vizio Lab: SPI that compiles and says it isn't emulated (see SPI.h).
#include "SPI.h"

SPIClass SPI(VSPI);

SPIClass::SPIClass(uint8_t spi_bus) : _bus(spi_bus) {}
SPIClass::~SPIClass() {}

void SPIClass::notEmulated() {
  static bool said = false;
  if (said) return;
  said = true;
  vizio_log('W', "spi", "SPI is not emulated by Vizio Lab: transfers send nothing and read 0");
}

bool SPIClass::begin(int8_t sck, int8_t miso, int8_t mosi, int8_t ss) {
  (void)sck;
  (void)miso;
  (void)mosi;
  _ss = ss < 0 ? (int8_t)SS : ss;
  notEmulated();
  return true;
}

void SPIClass::end() {}
void SPIClass::setHwCs(bool) {}
void SPIClass::setBitOrder(uint8_t) {}
void SPIClass::setDataMode(uint8_t) {}
void SPIClass::setFrequency(uint32_t) {}
void SPIClass::setClockDivider(uint32_t clockDiv) { _div = clockDiv; }
uint32_t SPIClass::getClockDivider() { return _div; }
void SPIClass::beginTransaction(SPISettings) { notEmulated(); }
void SPIClass::endTransaction(void) {}

void SPIClass::transfer(void *data, uint32_t size) {
  notEmulated();
  memset(data, 0, size);
}

uint8_t SPIClass::transfer(uint8_t) {
  notEmulated();
  return 0;
}

uint16_t SPIClass::transfer16(uint16_t) {
  notEmulated();
  return 0;
}

uint32_t SPIClass::transfer32(uint32_t) {
  notEmulated();
  return 0;
}

void SPIClass::transferBytes(const uint8_t *, uint8_t *out, uint32_t size) {
  notEmulated();
  if (out) memset(out, 0, size);
}

void SPIClass::transferBits(uint32_t, uint32_t *out, uint8_t) {
  notEmulated();
  if (out) *out = 0;
}

void SPIClass::write(uint8_t) { notEmulated(); }
void SPIClass::write16(uint16_t) { notEmulated(); }
void SPIClass::write32(uint32_t) { notEmulated(); }
void SPIClass::writeBytes(const uint8_t *, uint32_t) { notEmulated(); }
void SPIClass::writePixels(const void *, uint32_t) { notEmulated(); }
void SPIClass::writePattern(const uint8_t *, uint8_t, uint32_t) { notEmulated(); }
