// Vizio Lab: time. millis()/micros() count from the program's start on the
// host's monotonic clock (real time, not a simulated chip clock).
#include <errno.h>
#include <sched.h>
#include <time.h>

#include "Arduino.h"
#include "vizio_bridge.h"
#include "vizio_internal.h"

namespace {

struct timespec startTs;
bool started = false;

void ensureStart() {
  if (!started) {
    clock_gettime(CLOCK_MONOTONIC, &startTs);
    started = true;
  }
}

// Before main(): so millis() counts from the start of the program.
struct Starter {
  Starter() { ensureStart(); }
} starter;

int64_t elapsedUs() {
  ensureStart();
  struct timespec ts;
  clock_gettime(CLOCK_MONOTONIC, &ts);
  return (int64_t)(ts.tv_sec - startTs.tv_sec) * 1000000 + (ts.tv_nsec - startTs.tv_nsec) / 1000;
}

}  // namespace

namespace vizio {

volatile bool stopping = false;
thread_local bool shutdownThread = false;

double now() { return elapsedUs() / 1e6; }

void sleepSeconds(double s) {
  if (s <= 0) return;
  double until = now() + s;
  sleepUntil(until);
}

void sleepUntil(double t) {
  spiFlush();
  for (;;) {
    if (stopping && !shutdownThread) {
      // Shutting down: park this thread; shutdown() ends the process.
      struct timespec ts = {1, 0};
      nanosleep(&ts, nullptr);
      continue;
    }
    double left = t - now();
    if (left <= 0) return;
    // Wake at least every 50 ms to notice a shutdown.
    if (left > 0.05) left = 0.05;
    struct timespec ts;
    ts.tv_sec = (time_t)left;
    ts.tv_nsec = (long)((left - (double)ts.tv_sec) * 1e9);
    nanosleep(&ts, nullptr);
  }
}

}  // namespace vizio

extern "C" {

unsigned long millis(void) { return (unsigned long)(elapsedUs() / 1000); }

unsigned long micros(void) { return (unsigned long)elapsedUs(); }

int64_t esp_timer_get_time(void) { return elapsedUs(); }

void delay(uint32_t ms) {
  vizio::activity = vizio::activity + 1;
  vizio::sleepSeconds(ms / 1000.0);
}

void delayMicroseconds(uint32_t us) {
  vizio::activity = vizio::activity + 1;
  vizio::spiFlush();
  if (us >= 200) {
    vizio::sleepSeconds(us / 1e6);
    return;
  }
  // Short waits spin, as the real one does: a sleep would overshoot them.
  int64_t until = elapsedUs() + us;
  while (elapsedUs() < until) {
  }
}

void yield(void) {
  vizio::activity = vizio::activity + 1;
  vizio::spiFlush();
  sched_yield();
}

}  // extern "C"
