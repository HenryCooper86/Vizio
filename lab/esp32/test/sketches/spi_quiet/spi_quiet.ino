// Vizio Lab test: SPI.transfer() one byte at a time to a screen (R210). The
// first byte's reply says no device answered, so the next 999 read 0 at once
// and reach the bridge as one write; selecting the camera (a GPIO call) ends
// that, and its bytes are asked for one by one again.
#include <SPI.h>

const int SCREEN_CS = 4;
const int CAMERA_CS = 6;

void setup() {
  Serial.begin(115200);
  pinMode(SCREEN_CS, OUTPUT);
  pinMode(CAMERA_CS, OUTPUT);
  digitalWrite(CAMERA_CS, HIGH);
  SPI.begin();
  digitalWrite(SCREEN_CS, LOW);
  SPI.beginTransaction(SPISettings(4000000, MSBFIRST, SPI_MODE0));
  unsigned long sum = 0;
  for (int i = 0; i < 1000; i++) sum += SPI.transfer((uint8_t)i);
  SPI.endTransaction();
  digitalWrite(SCREEN_CS, HIGH);
  digitalWrite(CAMERA_CS, LOW);
  SPI.beginTransaction(SPISettings(4000000, MSBFIRST, SPI_MODE0));
  uint8_t a = SPI.transfer(0x10);
  uint8_t b = SPI.transfer(0x20);
  SPI.endTransaction();
  digitalWrite(CAMERA_CS, HIGH);
  Serial.printf("spi-quiet: %lu %u %u\n", sum, a, b);
}

void loop() { delay(100); }
