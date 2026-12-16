// Vizio Lab test: hardware SPI over the bridge. Chip select and DC are plain
// GPIO, driven before the bytes as on a real board; writes need no answer
// (batched), a transfer's answer comes back (the fake complements the byte),
// and mode 3 sends nothing and reads 0.
#include <SPI.h>

const int CS = 4;
const int DC = 5;

void setup() {
  Serial.begin(115200);
  pinMode(CS, OUTPUT);
  pinMode(DC, OUTPUT);
  SPI.begin();
  digitalWrite(CS, LOW);
  digitalWrite(DC, LOW);
  SPI.beginTransaction(SPISettings(4000000, MSBFIRST, SPI_MODE0));
  SPI.write(0x15);
  SPI.write16(0x1234);
  SPI.endTransaction();
  digitalWrite(DC, HIGH);
  SPI.beginTransaction(SPISettings(4000000, MSBFIRST, SPI_MODE0));
  const uint16_t px[2] = {0xF800, 0x07E0};
  SPI.writePixels(px, 4);
  const uint8_t pat[2] = {1, 2};
  SPI.writePattern(pat, 2, 3);
  uint8_t answer = SPI.transfer(0x7F);
  uint8_t buf[3] = {1, 2, 3};
  SPI.transfer(buf, 3);
  SPI.endTransaction();
  digitalWrite(CS, HIGH);
  SPI.beginTransaction(SPISettings(1000000, MSBFIRST, SPI_MODE3));
  uint8_t none = SPI.transfer(0x55);
  SPI.endTransaction();
  Serial.printf("spi: %u %u %u %u %u\n", answer, buf[0], buf[1], buf[2], none);
}

void loop() { delay(100); }
