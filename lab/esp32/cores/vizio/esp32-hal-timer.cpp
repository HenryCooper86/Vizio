// Vizio Lab: hardware timers on host threads (see esp32-hal-timer.h).
#include "esp32-hal-timer.h"

#include <pthread.h>

#include <chrono>
#include <condition_variable>
#include <functional>
#include <mutex>
#include <set>

#include "Arduino.h"
#include "vizio_internal.h"

// ESP32 and ESP32-S3: 4 general-purpose timers (2 groups x 2).
static const int MAX_TIMERS = 4;

struct hw_timer_s {
  std::mutex m;
  std::condition_variable cv;
  uint32_t freq = 1000000;
  bool running = false;
  uint64_t base = 0;     // the count when it last started or was written
  double since = 0;      // vizio::now() then
  std::function<void()> fn;
  bool alarmOn = false;
  uint64_t alarm = 0;
  bool autoreload = false;
  uint64_t reloadCount = 0;  // 0: forever
  uint64_t fired = 0;
  bool ended = false;
  bool threadDone = false;
  unsigned long gen = 0;  // bumped on every change, so the thread recomputes
};

namespace {

std::mutex registryLock;
std::set<hw_timer_t *> live;

uint64_t countLocked(hw_timer_t *t) {
  if (!t->running) return t->base;
  double dt = vizio::now() - t->since;
  return t->base + (uint64_t)(dt * t->freq);
}

void *alarmLoop(void *arg) {
  hw_timer_t *t = (hw_timer_t *)arg;
  std::unique_lock<std::mutex> g(t->m);
  while (!t->ended && !vizio::stopping) {
    if (!t->running || !t->alarmOn || !t->fn) {
      t->cv.wait_for(g, std::chrono::milliseconds(50));
      continue;
    }
    uint64_t now = countLocked(t);
    if (now < t->alarm) {
      double wait = (double)(t->alarm - now) / t->freq;
      unsigned long gen = t->gen;
      t->cv.wait_for(g, std::chrono::duration<double>(wait < 0.05 ? wait : 0.05));
      if (gen != t->gen) continue;
      if (countLocked(t) < t->alarm) continue;
    }
    // The alarm: reload first, as the hardware does, then call the handler.
    if (t->autoreload) {
      t->base = 0;
      t->since = vizio::now();
    }
    t->fired++;
    if (!t->autoreload || (t->reloadCount && t->fired >= t->reloadCount)) t->alarmOn = false;
    std::function<void()> fn = t->fn;
    g.unlock();
    vizio::isrLock();
    fn();
    vizio::isrUnlock();
    g.lock();
  }
  t->threadDone = true;
  t->cv.notify_all();
  return nullptr;
}

}  // namespace

namespace vizio {
void timersStopAll() {
  std::lock_guard<std::mutex> r(registryLock);
  for (hw_timer_t *t : live) {
    std::lock_guard<std::mutex> g(t->m);
    t->running = false;
    t->alarmOn = false;
    t->cv.notify_all();
  }
}
}  // namespace vizio

extern "C" {

hw_timer_t *timerBegin(uint32_t frequency) {
  if (frequency == 0 || frequency > 80000000) {
    vizio_log('E', "timer", "timerBegin: %u Hz is out of range (the timer clock is 80 MHz)", (unsigned)frequency);
    return nullptr;
  }
  {
    std::lock_guard<std::mutex> r(registryLock);
    if ((int)live.size() >= MAX_TIMERS) {
      vizio_log('E', "timer", "timerBegin: no free timer (the %s has %d)", VIZIO_CHIP_MODEL, MAX_TIMERS);
      return nullptr;
    }
  }
  hw_timer_t *t = new hw_timer_t();
  t->freq = frequency;
  t->running = true;
  t->since = vizio::now();
  pthread_t th;
  pthread_attr_t a;
  pthread_attr_init(&a);
  pthread_attr_setdetachstate(&a, PTHREAD_CREATE_DETACHED);
  int rc = pthread_create(&th, &a, alarmLoop, t);
  pthread_attr_destroy(&a);
  if (rc != 0) {
    delete t;
    return nullptr;
  }
  std::lock_guard<std::mutex> r(registryLock);
  live.insert(t);
  return t;
}

void timerEnd(hw_timer_t *t) {
  if (!t) return;
  {
    std::lock_guard<std::mutex> r(registryLock);
    if (!live.erase(t)) return;
  }
  // The thread owns nothing else: let it finish, then it's safe to free.
  std::unique_lock<std::mutex> g(t->m);
  t->ended = true;
  t->cv.notify_all();
  t->cv.wait_for(g, std::chrono::seconds(1), [t] { return t->threadDone; });
  bool done = t->threadDone;
  g.unlock();
  if (done) delete t;  // else (a handler still running) it leaks rather than crash
}

void timerStart(hw_timer_t *t) {
  if (!t) return;
  std::lock_guard<std::mutex> g(t->m);
  if (!t->running) {
    t->running = true;
    t->since = vizio::now();
  }
  t->gen++;
  t->cv.notify_all();
}

void timerStop(hw_timer_t *t) {
  if (!t) return;
  std::lock_guard<std::mutex> g(t->m);
  t->base = countLocked(t);
  t->running = false;
  t->gen++;
  t->cv.notify_all();
}

void timerRestart(hw_timer_t *t) { timerWrite(t, 0); }

void timerWrite(hw_timer_t *t, uint64_t val) {
  if (!t) return;
  std::lock_guard<std::mutex> g(t->m);
  t->base = val;
  t->since = vizio::now();
  t->gen++;
  t->cv.notify_all();
}

uint64_t timerRead(hw_timer_t *t) {
  if (!t) return 0;
  std::lock_guard<std::mutex> g(t->m);
  return countLocked(t);
}

uint64_t timerReadMicros(hw_timer_t *t) {
  if (!t) return 0;
  return timerRead(t) * 1000000ULL / timerGetFrequency(t);
}

uint64_t timerReadMilis(hw_timer_t *t) {
  if (!t) return 0;
  return timerRead(t) * 1000ULL / timerGetFrequency(t);
}

double timerReadSeconds(hw_timer_t *t) {
  if (!t) return 0;
  return (double)timerRead(t) / timerGetFrequency(t);
}

uint32_t timerGetFrequency(hw_timer_t *t) {
  if (!t) return 0;
  std::lock_guard<std::mutex> g(t->m);
  return t->freq;
}

void timerAttachInterrupt(hw_timer_t *t, void (*userFunc)(void)) {
  if (!t || !userFunc) return;
  std::lock_guard<std::mutex> g(t->m);
  t->fn = [userFunc]() { userFunc(); };
  t->gen++;
  t->cv.notify_all();
}

void timerAttachInterruptArg(hw_timer_t *t, void (*userFunc)(void *), void *arg) {
  if (!t || !userFunc) return;
  std::lock_guard<std::mutex> g(t->m);
  t->fn = [userFunc, arg]() { userFunc(arg); };
  t->gen++;
  t->cv.notify_all();
}

void timerDetachInterrupt(hw_timer_t *t) {
  if (!t) return;
  std::lock_guard<std::mutex> g(t->m);
  t->fn = nullptr;
  t->gen++;
}

void timerAlarm(hw_timer_t *t, uint64_t alarm_value, bool autoreload, uint64_t reload_count) {
  if (!t) return;
  std::lock_guard<std::mutex> g(t->m);
  t->alarm = alarm_value;
  t->autoreload = autoreload;
  t->reloadCount = reload_count;
  t->fired = 0;
  t->alarmOn = true;
  t->gen++;
  t->cv.notify_all();
}

}  // extern "C"
