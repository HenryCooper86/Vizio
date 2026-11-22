// Vizio Lab: HardwareSerial. Serial (UART0) is the terminal: what a sketch
// prints goes to stdout, what you type arrives on Serial (a line at a time,
// as a Serial Monitor sends it). Serial1 and Serial2 go to the part wired to
// their pins through the bridge (uart.open/write/read/close).
#pragma once

#include <stdint.h>

#include <functional>

#include "api/Stream.h"
#include "esp32-hal.h"

#define SERIAL_5N1 0x8000010
#define SERIAL_6N1 0x8000014
#define SERIAL_7N1 0x8000018
#define SERIAL_8N1 0x800001c
#define SERIAL_5N2 0x8000030
#define SERIAL_6N2 0x8000034
#define SERIAL_7N2 0x8000038
#define SERIAL_8N2 0x800003c
#define SERIAL_5E1 0x8000012
#define SERIAL_6E1 0x8000016
#define SERIAL_7E1 0x800001a
#define SERIAL_8E1 0x800001e
#define SERIAL_5E2 0x8000032
#define SERIAL_6E2 0x8000036
#define SERIAL_7E2 0x800003a
#define SERIAL_8E2 0x800003e
#define SERIAL_5O1 0x8000013
#define SERIAL_6O1 0x8000017
#define SERIAL_7O1 0x800001b
#define SERIAL_8O1 0x800001f
#define SERIAL_5O2 0x8000033
#define SERIAL_6O2 0x8000037
#define SERIAL_7O2 0x800003b
#define SERIAL_8O2 0x800003f

#define SOC_UART_NUM 3
#define SOC_UART_HP_NUM 3

typedef enum {
  UART_BREAK_ERROR,
  UART_BUFFER_FULL_ERROR,
  UART_FIFO_OVF_ERROR,
  UART_FRAME_ERROR,
  UART_PARITY_ERROR
} hardwareSerial_error_t;

typedef std::function<void(void)> OnReceiveCb;
typedef std::function<void(hardwareSerial_error_t)> OnReceiveErrorCb;

struct VizioUart;

class HardwareSerial : public Stream {
 public:
  HardwareSerial(uint8_t uart_nr);
  ~HardwareSerial();

  void begin(unsigned long baud, uint32_t config = SERIAL_8N1, int8_t rxPin = -1, int8_t txPin = -1,
             bool invert = false, unsigned long timeout_ms = 20000UL, uint8_t rxfifo_full_thrhd = 120);
  void end();
  void updateBaudRate(unsigned long baud);
  uint32_t baudRate();
  operator bool() const;

  int available() override;
  int availableForWrite() override;
  int peek() override;
  int read() override;
  size_t read(uint8_t *buffer, size_t size);
  inline size_t read(char *buffer, size_t size) { return read((uint8_t *)buffer, size); }
  size_t readBytes(uint8_t *buffer, size_t length);
  size_t readBytes(char *buffer, size_t length) { return readBytes((uint8_t *)buffer, length); }

  void flush() override;
  void flush(bool txOnly);
  size_t write(uint8_t) override;
  size_t write(const uint8_t *buffer, size_t size) override;
  inline size_t write(const char *buffer, size_t size) { return write((const uint8_t *)buffer, size); }
  inline size_t write(const char *s) { return write((const uint8_t *)s, strlen(s)); }
  inline size_t write(unsigned long n) { return write((uint8_t)n); }
  inline size_t write(long n) { return write((uint8_t)n); }
  inline size_t write(unsigned int n) { return write((uint8_t)n); }
  inline size_t write(int n) { return write((uint8_t)n); }

  bool setPins(int8_t rxPin, int8_t txPin, int8_t ctsPin = -1, int8_t rtsPin = -1);
  size_t setRxBufferSize(size_t new_size);
  size_t setTxBufferSize(size_t new_size);
  bool setRxFIFOFull(uint8_t fifoBytes);
  bool setRxTimeout(uint8_t symbols_timeout);
  void setRxInvert(bool);
  void setDebugOutput(bool);
  void onReceive(OnReceiveCb function, bool onlyOnTimeout = false);
  void onReceiveError(OnReceiveErrorCb function);

 private:
  friend void serialEventRun(void);
  uint8_t _uart_nr;
  unsigned long _baud = 0;
  int8_t _rxPin = -1, _txPin = -1;
  size_t _rxBufferSize = 256;
  VizioUart *_u = nullptr;
};

extern HardwareSerial Serial;
extern HardwareSerial &Serial0;
extern HardwareSerial Serial1;
// A chip with two UARTs (the ESP32-C3) has no Serial2, as in arduino-esp32.
#ifndef VIZIO_UART_COUNT
#define VIZIO_UART_COUNT 3
#endif
#if VIZIO_UART_COUNT > 2
extern HardwareSerial Serial2;
#endif

// Called by main() after each loop() when the sketch defines serialEvent().
void serialEventRun(void);
