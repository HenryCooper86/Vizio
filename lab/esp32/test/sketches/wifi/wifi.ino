// Vizio Lab test: WiFi compiles, and the lab says it has no radio.
#include <WiFi.h>

void setup() {
  Serial.begin(115200);
  WiFi.mode(WIFI_STA);
  WiFi.begin("vizio-lab", "not-a-real-network");
  delay(300);
  wl_status_t status = WiFi.status();
  Serial.print("WiFi.status(): ");
  Serial.println(status);
  if (status == WL_NO_SHIELD) Serial.println("WL_NO_SHIELD: no Wi-Fi in the lab");
  Serial.print("localIP: ");
  Serial.println(WiFi.localIP());
}

void loop() {
  delay(1000);
}
