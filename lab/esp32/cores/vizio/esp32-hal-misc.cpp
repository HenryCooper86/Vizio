// Vizio Lab: logging, random numbers, map(), number formatting, shiftIn/Out
// and pulseIn().
#include <fcntl.h>
#include <pthread.h>
#include <stdio.h>
#include <unistd.h>

#include <map>
#include <mutex>
#include <string>

#include "Arduino.h"
#include "esp_log.h"
#include "vizio_bridge.h"
#include "vizio_internal.h"

// ---------------------------------------------------------------- logging

namespace {
std::mutex logLock;
std::map<std::string, double> lastSeen;
}  // namespace

extern "C" void vizio_vlog(char level, const char *tag, const char *fmt, va_list ap) {
  if (vizio::stopping && !vizio::shutdownThread) return;
  char msg[512];
  vsnprintf(msg, sizeof msg, fmt, ap);
  double t = vizio::now();
  std::string key = std::string(1, level) + tag + ":" + msg;
  {
    std::lock_guard<std::mutex> g(logLock);
    auto it = lastSeen.find(key);
    if (it != lastSeen.end() && t - it->second < 2.0) return;
    if (lastSeen.size() > 256) lastSeen.clear();
    lastSeen[key] = t;
  }
  char line[700];
  int n = snprintf(line, sizeof line, "%c (%lu) %s: %s\n", level, millis(), tag, msg);
  if (n > (int)sizeof line - 1) n = (int)sizeof line - 1;
  if (n > 0) {
    ssize_t w = write(2, line, (size_t)n);
    (void)w;
  }
}

extern "C" void vizio_log(char level, const char *tag, const char *fmt, ...) {
  va_list ap;
  va_start(ap, fmt);
  vizio_vlog(level, tag, fmt, ap);
  va_end(ap);
}

extern "C" void esp_log_level_set(const char *tag, esp_log_level_t level) {
  (void)tag;
  (void)level;
}

extern "C" const char *esp_err_to_name(esp_err_t code) {
  switch (code) {
    case ESP_OK: return "ESP_OK";
    case ESP_FAIL: return "ESP_FAIL";
    case ESP_ERR_NO_MEM: return "ESP_ERR_NO_MEM";
    case ESP_ERR_INVALID_ARG: return "ESP_ERR_INVALID_ARG";
    case ESP_ERR_INVALID_STATE: return "ESP_ERR_INVALID_STATE";
    case ESP_ERR_INVALID_SIZE: return "ESP_ERR_INVALID_SIZE";
    case ESP_ERR_NOT_FOUND: return "ESP_ERR_NOT_FOUND";
    case ESP_ERR_NOT_SUPPORTED: return "ESP_ERR_NOT_SUPPORTED";
    case ESP_ERR_TIMEOUT: return "ESP_ERR_TIMEOUT";
    default: return "UNKNOWN ERROR";
  }
}

// ---------------------------------------------------------------- random

namespace {
std::mutex randLock;
bool seeded = false;
uint64_t lcg = 0;
int urandom = -1;
}  // namespace

extern "C" void esp_fill_random(void *buf, size_t len) {
  std::lock_guard<std::mutex> g(randLock);
  if (urandom < 0) urandom = open("/dev/urandom", O_RDONLY | O_CLOEXEC);
  uint8_t *p = (uint8_t *)buf;
  while (len && urandom >= 0) {
    ssize_t n = read(urandom, p, len);
    if (n <= 0) break;
    p += n;
    len -= (size_t)n;
  }
  for (size_t k = 0; k < len; k++) p[k] = (uint8_t)(::random() & 0xFF);
}

extern "C" uint32_t esp_random(void) {
  uint32_t v;
  esp_fill_random(&v, sizeof v);
  return v;
}

extern "C" void randomSeed(unsigned long seed) {
  if (seed == 0) return;
  std::lock_guard<std::mutex> g(randLock);
  seeded = true;
  lcg = seed;
}

static uint32_t nextRandom() {
  {
    std::lock_guard<std::mutex> g(randLock);
    if (seeded) {
      // A fixed sequence for a fixed seed, as randomSeed() promises.
      lcg = lcg * 6364136223846793005ULL + 1442695040888963407ULL;
      return (uint32_t)(lcg >> 33);
    }
  }
  return esp_random();
}

long random(long howbig) {
  if (howbig <= 0) return 0;
  return (long)(nextRandom() % (uint32_t)howbig);
}

long random(long howsmall, long howbig) {
  if (howsmall >= howbig) return howsmall;
  return random(howbig - howsmall) + howsmall;
}

extern "C" long map(long x, long in_min, long in_max, long out_min, long out_max) {
  if (in_max == in_min) {
    vizio_log('E', "map", "map(): invalid input range, in_min == in_max");
    return -1;
  }
  return (x - in_min) * (out_max - out_min) / (in_max - in_min) + out_min;
}

uint16_t makeWord(uint16_t w) { return w; }
uint16_t makeWord(uint8_t h, uint8_t l) { return (uint16_t)((h << 8) | l); }

// ---------------------------------------------------------------- number to text

namespace {
template <typename U>
char *utoaBase(U value, char *str, int radix) {
  if (radix < 2 || radix > 36) {
    *str = 0;
    return str;
  }
  char tmp[72];
  int n = 0;
  do {
    int d = (int)(value % (U)radix);
    tmp[n++] = (char)(d < 10 ? '0' + d : 'a' + d - 10);
    value /= (U)radix;
  } while (value);
  for (int k = 0; k < n; k++) str[k] = tmp[n - 1 - k];
  str[n] = 0;
  return str;
}

template <typename S, typename U>
char *itoaBase(S value, char *str, int radix) {
  if (value < 0 && radix == 10) {
    *str = '-';
    utoaBase<U>((U)0 - (U)value, str + 1, radix);
    return str;
  }
  return utoaBase<U>((U)value, str, radix);
}
}  // namespace

extern "C" {
char *itoa(int value, char *str, int radix) { return itoaBase<int, unsigned>(value, str, radix); }
char *ltoa(long value, char *str, int radix) { return itoaBase<long, unsigned long>(value, str, radix); }
char *utoa(unsigned value, char *str, int radix) { return utoaBase<unsigned>(value, str, radix); }
char *ultoa(unsigned long value, char *str, int radix) { return utoaBase<unsigned long>(value, str, radix); }
char *lltoa(long long value, char *str, int radix) {
  return itoaBase<long long, unsigned long long>(value, str, radix);
}
char *ulltoa(unsigned long long value, char *str, int radix) {
  return utoaBase<unsigned long long>(value, str, radix);
}
char *dtostrf(double val, signed char width, unsigned char prec, char *sout) {
  // Callers size sout for the number; snprintf can't know that size.
#pragma GCC diagnostic push
#pragma GCC diagnostic ignored "-Wdeprecated-declarations"
  sprintf(sout, "%*.*f", (int)width, (int)prec, val);
#pragma GCC diagnostic pop
  return sout;
}
}  // extern "C"

// ---------------------------------------------------------------- shiftIn/Out

extern "C" void shiftOut(uint8_t dataPin, uint8_t clockPin, uint8_t bitOrder, uint8_t val) {
  for (int i = 0; i < 8; i++) {
    int b = bitOrder == LSBFIRST ? (val >> i) & 1 : (val >> (7 - i)) & 1;
    digitalWrite(dataPin, b);
    digitalWrite(clockPin, HIGH);
    digitalWrite(clockPin, LOW);
  }
}

extern "C" uint8_t shiftIn(uint8_t dataPin, uint8_t clockPin, uint8_t bitOrder) {
  uint8_t value = 0;
  for (int i = 0; i < 8; i++) {
    digitalWrite(clockPin, HIGH);
    int b = digitalRead(dataPin);
    if (bitOrder == LSBFIRST) value |= (uint8_t)(b << i);
    else value |= (uint8_t)(b << (7 - i));
    digitalWrite(clockPin, LOW);
  }
  return value;
}

// ---------------------------------------------------------------- pulseIn

// The length of the next pulse at `state` on the pin, in microseconds; 0 when
// none starts and ends within the timeout. An HC-SR04's Echo is answered from
// the window its Trig write gave (esp32-hal-gpio.cpp); any other pin asks the
// bridge (gpio.pulse). Either way the call takes as long as the pulse would.
unsigned long pulseIn(uint8_t pin, uint8_t state, unsigned long timeout) {
  double start, end;
  double t0 = vizio::now();
  double limit = timeout / 1e6;
  if (state == HIGH && vizio::echoWindow(pin, start, end) && end > t0) {
    if (start - t0 > limit) {
      vizio::sleepSeconds(limit);
      return 0;
    }
    vizio::sleepUntil(end);
    return (unsigned long)((end - start) * 1e6 + 0.5);
  }
  vizio::Reply r = vizio::call(vizio::Request("gpio.pulse").pin(pin).integer("level", state ? 1 : 0).integer(
      "timeoutUs", (long long)timeout));
  if (!vizio::check(r, "gpio")) return 0;
  const vizio::Json *us = r.body.get("us");
  double v = us ? us->asNum() : 0;
  if (v <= 0 || v > (double)timeout) {
    vizio::sleepUntil(t0 + limit);
    return 0;
  }
  vizio::sleepUntil(t0 + v / 1e6);
  return (unsigned long)(v + 0.5);
}

unsigned long pulseInLong(uint8_t pin, uint8_t state, unsigned long timeout) {
  return pulseIn(pin, state, timeout);
}
