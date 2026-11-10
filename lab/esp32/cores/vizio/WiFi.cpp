// Vizio Lab: WiFi without a radio (see WiFi.h).
#include "WiFi.h"

WiFiClass WiFi;

wl_status_t WiFiClass::begin(const char *ssid, const char *passphrase, int32_t channel, const uint8_t *bssid,
                             bool connect) {
  (void)ssid;
  (void)passphrase;
  (void)channel;
  (void)bssid;
  (void)connect;
  return WL_NO_SHIELD;
}

wl_status_t WiFiClass::begin(const String &ssid, const String &passphrase, int32_t channel, const uint8_t *bssid,
                             bool connect) {
  return begin(ssid.c_str(), passphrase.c_str(), channel, bssid, connect);
}

wl_status_t WiFiClass::begin() { return WL_NO_SHIELD; }

bool WiFiClass::config(IPAddress, IPAddress, IPAddress, IPAddress, IPAddress) { return false; }
bool WiFiClass::disconnect(bool, bool) { return false; }
bool WiFiClass::reconnect() { return false; }
bool WiFiClass::isConnected() { return false; }
wl_status_t WiFiClass::status() { return WL_NO_SHIELD; }
uint8_t WiFiClass::waitForConnectResult(unsigned long) { return WL_NO_SHIELD; }

bool WiFiClass::mode(wifi_mode_t m) {
  _mode = m;
  return m == WIFI_MODE_NULL;
}

wifi_mode_t WiFiClass::getMode() { return _mode; }

bool WiFiClass::setHostname(const char *hostname) {
  _hostname = hostname ? hostname : "";
  return true;
}

const char *WiFiClass::getHostname() { return _hostname.c_str(); }
bool WiFiClass::setAutoReconnect(bool) { return false; }
bool WiFiClass::getAutoReconnect() { return false; }
bool WiFiClass::setSleep(bool) { return false; }
bool WiFiClass::setTxPower(wifi_power_t) { return false; }
wifi_power_t WiFiClass::getTxPower() { return WIFI_POWER_MINUS_1dBm; }

IPAddress WiFiClass::localIP() { return IPAddress(0, 0, 0, 0); }
IPAddress WiFiClass::subnetMask() { return IPAddress(0, 0, 0, 0); }
IPAddress WiFiClass::gatewayIP() { return IPAddress(0, 0, 0, 0); }
IPAddress WiFiClass::dnsIP(uint8_t) { return IPAddress(0, 0, 0, 0); }

uint8_t *WiFiClass::macAddress(uint8_t *mac) {
  uint64_t efuse = ESP.getEfuseMac();
  for (int k = 0; k < 6; k++) mac[k] = (uint8_t)(efuse >> (8 * k));
  return mac;
}

String WiFiClass::macAddress() {
  uint8_t m[6];
  macAddress(m);
  char buf[18];
  snprintf(buf, sizeof buf, "%02X:%02X:%02X:%02X:%02X:%02X", m[0], m[1], m[2], m[3], m[4], m[5]);
  return String(buf);
}

String WiFiClass::SSID() { return String(""); }
String WiFiClass::psk() { return String(""); }
String WiFiClass::BSSIDstr() { return String(""); }
int8_t WiFiClass::RSSI() { return 0; }
int32_t WiFiClass::channel() { return 0; }

int16_t WiFiClass::scanNetworks(bool, bool, bool, uint32_t, uint8_t, const char *, const uint8_t *) {
  return WIFI_SCAN_FAILED;
}
int16_t WiFiClass::scanComplete() { return WIFI_SCAN_FAILED; }
void WiFiClass::scanDelete() {}
String WiFiClass::SSID(uint8_t) { return String(""); }
int32_t WiFiClass::RSSI(uint8_t) { return 0; }
wifi_auth_mode_t WiFiClass::encryptionType(uint8_t) { return WIFI_AUTH_OPEN; }

bool WiFiClass::softAP(const char *, const char *, int, int, int, bool) { return false; }
bool WiFiClass::softAPConfig(IPAddress, IPAddress, IPAddress) { return false; }
bool WiFiClass::softAPdisconnect(bool) { return false; }
IPAddress WiFiClass::softAPIP() { return IPAddress(0, 0, 0, 0); }
uint8_t WiFiClass::softAPgetStationNum() { return 0; }

int WiFiClass::hostByName(const char *, IPAddress &aResult) {
  aResult = IPAddress(0, 0, 0, 0);
  return 0;
}
