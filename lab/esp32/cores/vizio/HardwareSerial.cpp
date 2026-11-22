// Vizio Lab: Serial on the terminal, Serial1/Serial2 over the bridge.
#include "HardwareSerial.h"

#include <errno.h>
#include <pthread.h>
#include <termios.h>
#include <unistd.h>

#include <chrono>
#include <condition_variable>
#include <deque>
#include <mutex>

#include "Arduino.h"
#include "vizio_bridge.h"
#include "vizio_internal.h"

struct VizioUart {
  std::mutex m;
  std::condition_variable cv;
  std::deque<uint8_t> rx;
  size_t cap = 256;
  bool begun = false;
  long id = -1;  // the bridge's UART id (Serial1/Serial2)
  bool stop = false;
  bool polling = false;
  pthread_t thread{};
  OnReceiveCb onRx;
};

namespace {

std::mutex outLock;
std::mutex uartsLock;
HardwareSerial *bridged[2] = {nullptr, nullptr};

void writeAll(int fd, const uint8_t *p, size_t n) {
  while (n) {
    ssize_t w = ::write(fd, p, n);
    if (w < 0) {
      if (errno == EINTR) continue;
      return;
    }
    p += w;
    n -= (size_t)w;
  }
}

void push(VizioUart *u, const uint8_t *data, size_t n) {
  OnReceiveCb cb;
  {
    std::lock_guard<std::mutex> g(u->m);
    if (!u->begun) return;  // bytes before begin() are lost, as on the chip
    for (size_t k = 0; k < n; k++) {
      if (u->rx.size() >= u->cap) break;  // a full buffer drops what comes
      u->rx.push_back(data[k]);
    }
    cb = u->onRx;
  }
  u->cv.notify_all();
  if (cb && n) cb();
}

// ---- stdin, for Serial

VizioUart *stdinTarget = nullptr;

void *stdinLoop(void *) {
  uint8_t buf[256];
  bool tty = isatty(0);
  for (;;) {
    ssize_t n = ::read(0, buf, sizeof buf);
    if (n < 0 && errno == EINTR) continue;
    if (n <= 0) return nullptr;  // end of input: Serial just stops receiving
    if (tty) {
      // A terminal in raw mode sends Ctrl-C as a byte instead of a signal.
      struct termios t;
      if (tcgetattr(0, &t) == 0 && !(t.c_lflag & ISIG)) {
        for (ssize_t k = 0; k < n; k++)
          if (buf[k] == 0x03) vizio::shutdown(130);
      }
    }
    if (stdinTarget) push(stdinTarget, buf, (size_t)n);
  }
}

// ---- the bridge UARTs

void *pollLoop(void *arg) {
  VizioUart *u = (VizioUart *)arg;
  for (;;) {
    long id;
    {
      std::lock_guard<std::mutex> g(u->m);
      if (u->stop) return nullptr;
      id = u->id;
    }
    vizio::Reply r = vizio::call(vizio::Request("uart.read").integer("uart", id).integer("max", 1024));
    double delay = 0.001;
    if (vizio::check(r, "uart")) {
      const vizio::Json *bytes = r.body.get("bytes");
      if (bytes && bytes->type == vizio::Json::Array && !bytes->arr.empty()) {
        std::vector<uint8_t> data;
        data.reserve(bytes->arr.size());
        for (const auto &b : bytes->arr) data.push_back((uint8_t)b.asInt());
        push(u, data.data(), data.size());
      }
    } else {
      delay = 0.1;
    }
    vizio::sleepSeconds(delay);
  }
}

}  // namespace

HardwareSerial Serial(0);
HardwareSerial &Serial0 = Serial;
HardwareSerial Serial1(1);
#if VIZIO_UART_COUNT > 2
HardwareSerial Serial2(2);
#endif

HardwareSerial::HardwareSerial(uint8_t uart_nr) : _uart_nr(uart_nr), _u(new VizioUart()) {
  if (uart_nr == 0) stdinTarget = _u;
}

HardwareSerial::~HardwareSerial() {}

void HardwareSerial::begin(unsigned long baud, uint32_t config, int8_t rxPin, int8_t txPin, bool invert,
                           unsigned long timeout_ms, uint8_t rxfifo_full_thrhd) {
  (void)config;
  (void)invert;
  (void)timeout_ms;
  (void)rxfifo_full_thrhd;
  if (_uart_nr == 0) {
    static bool started = false;
    std::lock_guard<std::mutex> g(_u->m);
    _u->begun = true;
    _baud = baud;
    if (!started) {
      started = true;
      pthread_t t;
      pthread_attr_t a;
      pthread_attr_init(&a);
      pthread_attr_setdetachstate(&a, PTHREAD_CREATE_DETACHED);
      pthread_create(&t, &a, stdinLoop, nullptr);
      pthread_attr_destroy(&a);
    }
    return;
  }
  if (_uart_nr >= VIZIO_UART_COUNT) {
    // A HardwareSerial(n) for a UART the chip doesn't have compiles on a real board too, and begin() refuses it.
    vizio_log('E', "uart", "UART%u doesn't exist on the %s: it has UART0 to UART%d", (unsigned)_uart_nr, VIZIO_CHIP_MODEL,
              VIZIO_UART_COUNT - 1);
    return;
  }
  if (_u->begun) end();
  if (rxPin < 0 && txPin < 0) {
    if (_rxPin >= 0 || _txPin >= 0) {
      rxPin = _rxPin;
      txPin = _txPin;
    } else {
      rxPin = _uart_nr == 1 ? VIZIO_RX1 : VIZIO_RX2;
      txPin = _uart_nr == 1 ? VIZIO_TX1 : VIZIO_TX2;
    }
  }
  if (txPin >= 0 && vizio_gpio_input_only(txPin)) {
    vizio_log('E', "uart", "GPIO%d can't be UART%u's TX: GPIO34-39 have no output driver", (int)txPin,
              (unsigned)_uart_nr);
    return;
  }
  vizio::Request req("uart.open");
  req.integer("port", _uart_nr).integer("baud", (long long)baud);
  if (txPin >= 0) req.integer("tx", txPin);
  else req.null("tx");
  if (rxPin >= 0) req.integer("rx", rxPin);
  else req.null("rx");
  req.str("numbering", "gpio");
  vizio::Reply r = vizio::call(req);
  if (!vizio::check(r, "uart")) return;
  // The UART's handle is "uart" (in this reply and in uart.read/write/close),
  // not "id", which is the request's own.
  const vizio::Json *id = r.body.get("uart");
  _rxPin = rxPin;
  _txPin = txPin;
  _baud = baud;
  {
    std::lock_guard<std::mutex> g(_u->m);
    _u->id = id ? (long)id->asInt(-1) : -1;
    _u->begun = true;
    _u->stop = false;
    _u->rx.clear();
    _u->cap = _rxBufferSize;
    _u->polling = pthread_create(&_u->thread, nullptr, pollLoop, _u) == 0;
  }
  std::lock_guard<std::mutex> g(uartsLock);
  bridged[_uart_nr - 1] = this;
}

void HardwareSerial::end() {
  if (_uart_nr == 0) {
    std::lock_guard<std::mutex> g(_u->m);
    _u->begun = false;
    _u->rx.clear();
    return;
  }
  bool polling;
  long id;
  {
    std::lock_guard<std::mutex> g(_u->m);
    if (!_u->begun) return;
    _u->stop = true;
    _u->begun = false;
    polling = _u->polling;
    _u->polling = false;
    id = _u->id;
  }
  // While stopping, the poll thread is parked: don't wait for it.
  if (polling && !vizio::stopping) pthread_join(_u->thread, nullptr);
  vizio::check(vizio::call(vizio::Request("uart.close").integer("uart", id)), "uart");
  std::lock_guard<std::mutex> g(uartsLock);
  bridged[_uart_nr - 1] = nullptr;
}

void HardwareSerial::updateBaudRate(unsigned long baud) {
  if (_uart_nr == 0 || !_u->begun) {
    _baud = baud;
    return;
  }
  begin(baud, SERIAL_8N1, _rxPin, _txPin);
}

uint32_t HardwareSerial::baudRate() { return (uint32_t)_baud; }

HardwareSerial::operator bool() const { return true; }

int HardwareSerial::available() {
  int n;
  {
    std::lock_guard<std::mutex> g(_u->m);
    n = (int)_u->rx.size();
  }
  // `while (!Serial.available()) {}` would spin a host core flat out.
  if (!n) usleep(20);
  return n;
}

int HardwareSerial::availableForWrite() { return 128; }

int HardwareSerial::peek() {
  std::lock_guard<std::mutex> g(_u->m);
  return _u->rx.empty() ? -1 : _u->rx.front();
}

int HardwareSerial::read() {
  {
    std::lock_guard<std::mutex> g(_u->m);
    if (!_u->rx.empty()) {
      int c = _u->rx.front();
      _u->rx.pop_front();
      return c;
    }
  }
  usleep(20);
  return -1;
}

size_t HardwareSerial::read(uint8_t *buffer, size_t size) {
  std::lock_guard<std::mutex> g(_u->m);
  size_t n = 0;
  while (n < size && !_u->rx.empty()) {
    buffer[n++] = _u->rx.front();
    _u->rx.pop_front();
  }
  return n;
}

size_t HardwareSerial::readBytes(uint8_t *buffer, size_t length) {
  auto until = std::chrono::steady_clock::now() + std::chrono::milliseconds(_timeout);
  std::unique_lock<std::mutex> g(_u->m);
  size_t n = 0;
  while (n < length) {
    if (_u->rx.empty()) {
      if (_u->cv.wait_until(g, until) == std::cv_status::timeout && _u->rx.empty()) break;
      continue;
    }
    buffer[n++] = _u->rx.front();
    _u->rx.pop_front();
  }
  return n;
}

void HardwareSerial::flush() {}
void HardwareSerial::flush(bool txOnly) { (void)txOnly; }

size_t HardwareSerial::write(uint8_t c) { return write(&c, 1); }

size_t HardwareSerial::write(const uint8_t *buffer, size_t size) {
  long id;
  {
    std::lock_guard<std::mutex> g(_u->m);
    if (!_u->begun) return 0;  // as on the chip: nothing goes out before begin()
    id = _u->id;
  }
  if (_uart_nr == 0) {
    std::lock_guard<std::mutex> g(outLock);
    writeAll(1, buffer, size);
    return size;
  }
  // The bridge takes at most 4096 bytes a write: send them in pieces.
  const size_t chunk = 4096;
  size_t done = 0;
  while (done < size) {
    size_t n = size - done < chunk ? size - done : chunk;
    vizio::Reply r = vizio::call(vizio::Request("uart.write").integer("uart", id).bytes("bytes", buffer + done, n));
    if (!vizio::check(r, "uart")) return done;
    done += n;
  }
  return done;
}

bool HardwareSerial::setPins(int8_t rxPin, int8_t txPin, int8_t ctsPin, int8_t rtsPin) {
  (void)ctsPin;
  (void)rtsPin;
  if (_uart_nr == 0) return true;
  _rxPin = rxPin;
  _txPin = txPin;
  if (_u->begun) begin(_baud, SERIAL_8N1, rxPin, txPin);
  return true;
}

size_t HardwareSerial::setRxBufferSize(size_t new_size) {
  if (_u->begun && _uart_nr != 0) {
    vizio_log('E', "uart", "setRxBufferSize() must be called before begin()");
    return 0;
  }
  _rxBufferSize = new_size;
  std::lock_guard<std::mutex> g(_u->m);
  _u->cap = new_size;
  return new_size;
}

size_t HardwareSerial::setTxBufferSize(size_t new_size) { return new_size; }
bool HardwareSerial::setRxFIFOFull(uint8_t fifoBytes) { (void)fifoBytes; return true; }
bool HardwareSerial::setRxTimeout(uint8_t symbols_timeout) { (void)symbols_timeout; return true; }
void HardwareSerial::setRxInvert(bool) {}
void HardwareSerial::setDebugOutput(bool) {}

void HardwareSerial::onReceive(OnReceiveCb function, bool onlyOnTimeout) {
  (void)onlyOnTimeout;
  std::lock_guard<std::mutex> g(_u->m);
  _u->onRx = function;
}

void HardwareSerial::onReceiveError(OnReceiveErrorCb function) { (void)function; }

// Weak empty definitions (a weak undefined symbol doesn't link on macOS); a
// sketch's own serialEvent() replaces them.
void serialEvent(void) __attribute__((weak));
void serialEvent(void) {}
void serialEvent1(void) __attribute__((weak));
void serialEvent1(void) {}
void serialEvent2(void) __attribute__((weak));
void serialEvent2(void) {}

static bool hasData(VizioUart *u) {
  std::lock_guard<std::mutex> g(u->m);
  return !u->rx.empty();
}

void serialEventRun(void) {
  if (hasData(Serial._u)) serialEvent();
  if (hasData(Serial1._u)) serialEvent1();
#if VIZIO_UART_COUNT > 2
  if (hasData(Serial2._u)) serialEvent2();
#endif
}

namespace vizio {
void uartCloseAll() {
  HardwareSerial *open[2];
  {
    std::lock_guard<std::mutex> g(uartsLock);
    open[0] = bridged[0];
    open[1] = bridged[1];
  }
  for (HardwareSerial *s : open)
    if (s) s->end();
}
}  // namespace vizio
