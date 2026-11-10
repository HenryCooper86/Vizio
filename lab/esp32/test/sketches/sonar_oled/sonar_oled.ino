// Vizio Lab test: an HC-SR04 read with pulseIn() (no NewPing), the distance
// printed and drawn on an SSD1306 OLED over Wire with Adafruit's libraries.
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

const int TRIG_PIN = 5;
const int ECHO_PIN = 18;

Adafruit_SSD1306 display(128, 64, &Wire, -1);
bool haveDisplay = false;

void setup() {
  Serial.begin(115200);
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  Wire.begin(SDA, SCL);
  haveDisplay = display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  Serial.println(haveDisplay ? "SSD1306 ready" : "SSD1306 not found");
  if (haveDisplay) {
    display.clearDisplay();
    display.setTextSize(2);
    display.setTextColor(SSD1306_WHITE);
    display.display();
  }
}

void loop() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);
  unsigned long us = pulseIn(ECHO_PIN, HIGH, 30000UL);
  if (us == 0) {
    Serial.println("distance: no echo");
  } else {
    float cm = us / 58.0;
    Serial.print("distance: ");
    Serial.print(cm, 1);
    Serial.println(" cm");
    if (haveDisplay) {
      display.clearDisplay();
      display.setCursor(0, 0);
      display.print(cm, 1);
      display.print(" cm");
      display.display();
    }
  }
  delay(200);
}
