// Vizio Lab test: bytes written to SPI and then a sketch that spins without
// calling anything still reach the bridge, sent by the timed flush.
#include <SPI.h>

void setup() {
  SPI.begin();
  SPI.beginTransaction(SPISettings(4000000, MSBFIRST, SPI_MODE0));
  const uint8_t fill[5] = {1, 2, 3, 4, 5};
  SPI.writeBytes(fill, 5);
  volatile unsigned long n = 0;
  for (;;) n = n + 1;
}

void loop() {}
