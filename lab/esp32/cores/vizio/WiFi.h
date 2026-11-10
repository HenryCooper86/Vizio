// Vizio Lab: WiFi compiles and never connects. The lab has no radio, so the
// interface is absent: status() is WL_NO_SHIELD, begin() returns it and
// prints nothing, a scan finds no networks, and clients can't connect. (On a
// real board the same sketch would connect; the lab's MOTD says so.)
#pragma once

#include <stdint.h>

#include "Arduino.h"
#include "Client.h"
#include "IPAddress.h"
#include "Server.h"
#include "Udp.h"

typedef enum {
  WL_NO_SHIELD = 255,
  WL_STOPPED = 254,
  WL_IDLE_STATUS = 0,
  WL_NO_SSID_AVAIL = 1,
  WL_SCAN_COMPLETED = 2,
  WL_CONNECTED = 3,
  WL_CONNECT_FAILED = 4,
  WL_CONNECTION_LOST = 5,
  WL_DISCONNECTED = 6
} wl_status_t;

typedef enum { WIFI_MODE_NULL = 0, WIFI_MODE_STA, WIFI_MODE_AP, WIFI_MODE_APSTA, WIFI_MODE_MAX } wifi_mode_t;
#define WIFI_OFF WIFI_MODE_NULL
#define WIFI_STA WIFI_MODE_STA
#define WIFI_AP WIFI_MODE_AP
#define WIFI_AP_STA WIFI_MODE_APSTA

typedef enum {
  WIFI_POWER_19_5dBm = 78,
  WIFI_POWER_19dBm = 76,
  WIFI_POWER_18_5dBm = 74,
  WIFI_POWER_17dBm = 68,
  WIFI_POWER_15dBm = 60,
  WIFI_POWER_13dBm = 52,
  WIFI_POWER_11dBm = 44,
  WIFI_POWER_8_5dBm = 34,
  WIFI_POWER_7dBm = 28,
  WIFI_POWER_5dBm = 20,
  WIFI_POWER_2dBm = 8,
  WIFI_POWER_MINUS_1dBm = -4
} wifi_power_t;

typedef enum { WIFI_AUTH_OPEN = 0, WIFI_AUTH_WEP, WIFI_AUTH_WPA_PSK, WIFI_AUTH_WPA2_PSK, WIFI_AUTH_WPA_WPA2_PSK } wifi_auth_mode_t;

#define WIFI_SCAN_RUNNING (-1)
#define WIFI_SCAN_FAILED (-2)

class WiFiClass {
 public:
  wl_status_t begin(const char *ssid, const char *passphrase = NULL, int32_t channel = 0, const uint8_t *bssid = NULL,
                    bool connect = true);
  wl_status_t begin(const String &ssid, const String &passphrase = String(""), int32_t channel = 0,
                    const uint8_t *bssid = NULL, bool connect = true);
  wl_status_t begin();
  bool config(IPAddress local_ip, IPAddress gateway, IPAddress subnet, IPAddress dns1 = IPAddress(),
              IPAddress dns2 = IPAddress());
  bool disconnect(bool wifioff = false, bool eraseap = false);
  bool reconnect();
  bool isConnected();
  wl_status_t status();
  uint8_t waitForConnectResult(unsigned long timeoutLength = 60000);

  bool mode(wifi_mode_t m);
  wifi_mode_t getMode();
  bool setHostname(const char *hostname);
  const char *getHostname();
  bool setAutoReconnect(bool autoReconnect);
  bool getAutoReconnect();
  bool setSleep(bool enabled);
  bool setTxPower(wifi_power_t power);
  wifi_power_t getTxPower();

  IPAddress localIP();
  IPAddress subnetMask();
  IPAddress gatewayIP();
  IPAddress dnsIP(uint8_t dns_no = 0);
  String macAddress();
  uint8_t *macAddress(uint8_t *mac);
  String SSID();
  String psk();
  String BSSIDstr();
  int8_t RSSI();
  int32_t channel();

  int16_t scanNetworks(bool async = false, bool show_hidden = false, bool passive = false,
                       uint32_t max_ms_per_chan = 300, uint8_t channel = 0, const char *ssid = nullptr,
                       const uint8_t *bssid = nullptr);
  int16_t scanComplete();
  void scanDelete();
  String SSID(uint8_t networkItem);
  int32_t RSSI(uint8_t networkItem);
  wifi_auth_mode_t encryptionType(uint8_t networkItem);

  bool softAP(const char *ssid, const char *passphrase = NULL, int channel = 1, int ssid_hidden = 0,
              int max_connection = 4, bool ftm_responder = false);
  bool softAPConfig(IPAddress local_ip, IPAddress gateway, IPAddress subnet);
  bool softAPdisconnect(bool wifioff = false);
  IPAddress softAPIP();
  uint8_t softAPgetStationNum();

  int hostByName(const char *aHostname, IPAddress &aResult);

 private:
  wifi_mode_t _mode = WIFI_MODE_NULL;
  String _hostname;
};

extern WiFiClass WiFi;

class WiFiClient : public Client {
 public:
  WiFiClient() {}
  int connect(IPAddress ip, uint16_t port) override { (void)ip; (void)port; return 0; }
  int connect(const char *host, uint16_t port) override { (void)host; (void)port; return 0; }
  int connect(IPAddress ip, uint16_t port, int32_t timeout) { (void)timeout; return connect(ip, port); }
  int connect(const char *host, uint16_t port, int32_t timeout) { (void)timeout; return connect(host, port); }
  size_t write(uint8_t) override { return 0; }
  size_t write(const uint8_t *, size_t) override { return 0; }
  int available() override { return 0; }
  int read() override { return -1; }
  int read(uint8_t *, size_t) override { return -1; }
  int peek() override { return -1; }
  void flush() override {}
  void stop() override {}
  uint8_t connected() override { return 0; }
  operator bool() override { return false; }
  void setTimeout(uint32_t) {}
  void setNoDelay(bool) {}
  IPAddress remoteIP() const { return IPAddress(); }
  uint16_t remotePort() const { return 0; }
  using Print::write;
};

class WiFiServer : public Server {
 public:
  WiFiServer(uint16_t port = 80, uint8_t max_clients = 4) : _port(port) { (void)max_clients; }
  void begin() override {}
  void begin(uint16_t port) { _port = port; }
  WiFiClient available() { return WiFiClient(); }
  WiFiClient accept() { return WiFiClient(); }
  bool hasClient() { return false; }
  void end() {}
  void close() {}
  void stop() {}
  void setNoDelay(bool) {}
  operator bool() { return false; }
  size_t write(uint8_t) override { return 0; }
  size_t write(const uint8_t *, size_t) override { return 0; }
  using Print::write;

 private:
  uint16_t _port;
};

class WiFiUDP : public UDP {
 public:
  uint8_t begin(uint16_t) override { return 0; }
  uint8_t beginMulticast(IPAddress, uint16_t) override { return 0; }
  void stop() override {}
  int beginPacket(IPAddress, uint16_t) override { return 0; }
  int beginPacket(const char *, uint16_t) override { return 0; }
  int endPacket() override { return 0; }
  size_t write(uint8_t) override { return 0; }
  size_t write(const uint8_t *, size_t) override { return 0; }
  int parsePacket() override { return 0; }
  int available() override { return 0; }
  int read() override { return -1; }
  int read(unsigned char *, size_t) override { return -1; }
  int read(char *, size_t) override { return -1; }
  int peek() override { return -1; }
  void flush() override {}
  IPAddress remoteIP() override { return IPAddress(); }
  uint16_t remotePort() override { return 0; }
  using Print::write;
};
