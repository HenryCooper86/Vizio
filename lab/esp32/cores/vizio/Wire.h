// Vizio Lab: Wire (I2C master) over the board bridge. Wire is the bridge's
// bus 0, Wire1 bus 1.
//
// A write (beginTransmission ... endTransmission) is i2c.write with its
// bytes; an empty one (an address probe, as an I2C scanner sends) is answered
// from i2c.scan. endTransmission(false) followed by requestFrom() on the same
// address is a register read: i2c.read with that register. requestFrom()
// after a stop is i2c.read with no register. Slave mode is not emulated.
#pragma once

#include <stdint.h>

#include <functional>

#include "Arduino.h"
#include "api/Stream.h"

#define I2C_BUFFER_LENGTH 128

typedef enum {
  I2C_ERROR_OK = 0,
  I2C_ERROR_DEV,
  I2C_ERROR_ACK,
  I2C_ERROR_TIMEOUT,
  I2C_ERROR_BUS,
  I2C_ERROR_BUSY,
  I2C_ERROR_MEMORY,
  I2C_ERROR_CONTINUE,
  I2C_ERROR_NO_BEGIN
} i2c_err_t;

typedef std::function<void(int)> user_onReceive;
typedef std::function<void(void)> user_onRequest;

class TwoWire : public Stream {
 public:
  TwoWire(uint8_t bus_num);
  ~TwoWire();

  bool setPins(int sda, int scl);
  bool begin();
  bool begin(int sda, int scl, uint32_t frequency = 0);
  bool begin(uint8_t slaveAddr, int sda, int scl, uint32_t frequency);
  bool begin(int slaveAddr);
  bool begin(uint8_t slaveAddr);
  bool end();

  size_t setBufferSize(size_t bSize);
  void setTimeOut(uint16_t timeOutMillis);
  uint16_t getTimeOut();
  bool setClock(uint32_t frequency);
  uint32_t getClock();

  void beginTransmission(uint16_t address);
  void beginTransmission(uint8_t address);
  void beginTransmission(int address);
  uint8_t endTransmission(bool sendStop);
  uint8_t endTransmission(void);

  size_t requestFrom(uint16_t address, size_t size, bool sendStop = true);
  uint8_t requestFrom(uint16_t address, uint8_t size, bool sendStop);
  uint8_t requestFrom(uint16_t address, uint8_t size, uint8_t sendStop);
  size_t requestFrom(uint8_t address, size_t len, bool stopBit);
  uint8_t requestFrom(uint16_t address, uint8_t size);
  uint8_t requestFrom(uint8_t address, uint8_t size, uint8_t sendStop);
  uint8_t requestFrom(uint8_t address, uint8_t size);
  uint8_t requestFrom(int address, int size, int sendStop);
  uint8_t requestFrom(int address, int size);

  size_t write(uint8_t) override;
  size_t write(const uint8_t *data, size_t quantity) override;
  inline size_t write(const char *s) { return write((const uint8_t *)s, strlen(s)); }
  inline size_t write(unsigned long n) { return write((uint8_t)n); }
  inline size_t write(long n) { return write((uint8_t)n); }
  inline size_t write(unsigned int n) { return write((uint8_t)n); }
  inline size_t write(int n) { return write((uint8_t)n); }
  int available() override;
  int read() override;
  int peek() override;
  void flush() override;

  void onReceive(const user_onReceive &);
  void onRequest(const user_onRequest &);
  void onReceive(void (*)(int));
  void onRequest(void (*)(void));
  size_t slaveWrite(const uint8_t *, size_t);

  uint8_t lastError() { return _lastError; }
  const char *getErrorText(uint8_t err);

 private:
  size_t doRequest(uint16_t address, size_t size, bool sendStop);
  bool flushPending();

  uint8_t _bus;
  int _sda = -1, _scl = -1;
  uint32_t _freq = 100000;
  uint16_t _timeout = 50;
  bool _begun = false;
  bool _transmitting = false;
  uint16_t _txAddress = 0;
  uint8_t _tx[I2C_BUFFER_LENGTH];
  size_t _txLen = 0;
  // A write kept for a register read (endTransmission(false)).
  bool _pending = false;
  uint16_t _pendingAddress = 0;
  uint8_t _pendingBytes[I2C_BUFFER_LENGTH];
  size_t _pendingLen = 0;
  uint8_t _rx[I2C_BUFFER_LENGTH];
  size_t _rxLen = 0, _rxPos = 0;
  uint8_t _lastError = 0;
};

extern TwoWire Wire;
// A chip with one I2C controller (the ESP32-C3) has no Wire1, as in arduino-esp32.
#ifndef VIZIO_I2C_COUNT
#define VIZIO_I2C_COUNT 2
#endif
#if VIZIO_I2C_COUNT > 1
extern TwoWire Wire1;
#endif
