// Vizio Lab: digital pins and interrupts over the board bridge.
//
// pinMode -> gpio.setup, digitalWrite -> gpio.write, digitalRead -> gpio.read.
// attachInterrupt starts one poll thread that reads every watched pin about
// 1000 times a second and calls the handlers on its edges, as vizio_lab.gpio
// does for RPi.GPIO. An HC-SR04's Echo pin is answered from the window the
// Trig write's reply gave, so even a pulse shorter than a poll gives both edges.
#include <pthread.h>

#include <functional>
#include <map>
#include <mutex>
#include <vector>

#include "Arduino.h"
#include "FunctionalInterrupt.h"
#include "vizio_bridge.h"
#include "vizio_internal.h"

namespace {

// Echo starts a little after the Trig write returns, as a real sensor's does.
const double ECHO_DELAY = 0.0002;
const double POLL_SECONDS = 0.001;

struct PinState {
  uint8_t mode = 0;  // 0: never set
  bool output = false;
  int level = 0;     // the last level written
};

struct Window {
  double start, end;
  unsigned long serial;
};

struct Detector {
  std::function<void()> fn;
  int mode = 0;
  int last = 0;
  unsigned long winSerial = 0;
  int stage = 2;  // 0: waiting for the Echo's rise, 1: for its fall, 2: none
  bool enabled = true;
};

std::mutex stateLock;
std::map<int, PinState> pins;
std::map<int, Window> windows;
std::map<int, Detector> detectors;
unsigned long windowSerial = 0;
bool pollerRunning = false;

pthread_mutex_t isrMutex;
pthread_once_t isrOnce = PTHREAD_ONCE_INIT;
thread_local bool noIrqHeld = false;

void isrInit() {
  pthread_mutexattr_t a;
  pthread_mutexattr_init(&a);
  pthread_mutexattr_settype(&a, PTHREAD_MUTEX_RECURSIVE);
  pthread_mutex_init(&isrMutex, &a);
  pthread_mutexattr_destroy(&a);
}

bool validPin(uint8_t pin, const char *what) {
  if (vizio_gpio_valid(pin)) return true;
  vizio_log('E', "gpio", "%s: GPIO%u is not a GPIO on the %s", what, (unsigned)pin, VIZIO_CHIP_MODEL);
  return false;
}

// The pin's level as a sketch would read it. Caller holds no lock.
int levelOf(int pin) {
  double start, end;
  if (vizio::echoWindow(pin, start, end)) {
    double t = vizio::now();
    return (t >= start && t < end) ? 1 : 0;
  }
  vizio::Reply r = vizio::call(vizio::Request("gpio.read").pin(pin));
  if (!vizio::check(r, "gpio")) return -1;
  const vizio::Json *lv = r.body.get("level");
  return (lv && lv->asInt()) ? 1 : 0;
}

bool wanted(int mode, int level) {
  switch (mode) {
    case RISING: return level == 1;
    case FALLING: return level == 0;
    case CHANGE: return true;
    default: return false;
  }
}

// One look at one pin: the handler calls it wants (a short Echo gives two).
int step(int pin, Detector &d, std::vector<int> &levelsOut) {
  levelsOut.clear();
  std::unique_lock<std::mutex> g(stateLock);
  auto w = windows.find(pin);
  if (w != windows.end()) {
    if (w->second.serial != d.winSerial) {
      d.winSerial = w->second.serial;
      d.stage = 0;
    }
    double t = vizio::now();
    if (d.stage == 0 && t >= w->second.start) {
      levelsOut.push_back(1);
      d.stage = 1;
    }
    if (d.stage == 1 && t >= w->second.end) {
      levelsOut.push_back(0);
      d.stage = 2;
    }
    if (levelsOut.empty()) levelsOut.push_back(d.last);
  } else {
    g.unlock();
    int lv = levelOf(pin);
    if (lv < 0) return -1;
    levelsOut.push_back(lv);
  }
  return 0;
}

void *pollLoop(void *) {
  std::vector<int> levels;
  for (;;) {
    std::vector<int> watched;
    {
      std::lock_guard<std::mutex> g(stateLock);
      if (detectors.empty() || vizio::stopping) {
        pollerRunning = false;
        return nullptr;
      }
      for (auto &kv : detectors)
        if (kv.second.enabled) watched.push_back(kv.first);
    }
    double delay = POLL_SECONDS;
    for (int pin : watched) {
      Detector snapshot;
      {
        std::lock_guard<std::mutex> g(stateLock);
        auto it = detectors.find(pin);
        if (it == detectors.end()) continue;
        snapshot = it->second;
      }
      if (step(pin, snapshot, levels) < 0) {
        delay = 0.1;  // bridge down or restarting: keep the thread, poll slower
        continue;
      }
      int fires = 0;
      for (int lv : levels) {
        if (snapshot.mode == ONLOW || snapshot.mode == ONLOW_WE) {
          if (lv == 0) fires++;
        } else if (snapshot.mode == ONHIGH || snapshot.mode == ONHIGH_WE) {
          if (lv == 1) fires++;
        } else if (lv != snapshot.last && wanted(snapshot.mode, lv)) {
          fires++;
        }
        snapshot.last = lv;
      }
      std::function<void()> fn;
      {
        std::lock_guard<std::mutex> g(stateLock);
        auto it = detectors.find(pin);
        if (it == detectors.end()) continue;  // detached meanwhile: no more calls
        it->second.last = snapshot.last;
        it->second.stage = snapshot.stage;
        it->second.winSerial = snapshot.winSerial;
        if (!it->second.enabled) fires = 0;
        fn = it->second.fn;
      }
      for (int k = 0; k < fires && fn; k++) {
        vizio::isrLock();
        fn();
        vizio::isrUnlock();
      }
    }
    vizio::sleepSeconds(delay);
  }
}

void startPoller() {
  // stateLock held by the caller.
  if (pollerRunning) return;
  pollerRunning = true;
  pthread_t t;
  pthread_attr_t a;
  pthread_attr_init(&a);
  pthread_attr_setdetachstate(&a, PTHREAD_CREATE_DETACHED);
  if (pthread_create(&t, &a, pollLoop, nullptr) != 0) pollerRunning = false;
  pthread_attr_destroy(&a);
}

void attach(uint8_t pin, std::function<void()> fn, int mode) {
  if (!validPin(pin, "attachInterrupt")) return;
  if (mode < RISING || (mode > ONHIGH && mode != ONLOW_WE && mode != ONHIGH_WE)) {
    vizio_log('E', "gpio", "attachInterrupt: %d is not an interrupt mode (RISING, FALLING, CHANGE, ONLOW, ONHIGH)", mode);
    return;
  }
  // The level now, so the first poll doesn't see an edge that wasn't there.
  int lv = 0;
  bool hasWindow;
  {
    std::lock_guard<std::mutex> g(stateLock);
    hasWindow = windows.count(pin) != 0;
  }
  if (!hasWindow) lv = levelOf(pin);
  std::lock_guard<std::mutex> g(stateLock);
  Detector d;
  d.fn = std::move(fn);
  d.mode = mode;
  d.last = lv < 0 ? 0 : lv;
  auto w = windows.find(pin);
  if (w != windows.end()) {
    d.winSerial = w->second.serial;
    d.stage = vizio::now() >= w->second.end ? 2 : 0;
  }
  detectors[pin] = std::move(d);
  startPoller();
}

}  // namespace

namespace vizio {

void isrLock() {
  pthread_once(&isrOnce, isrInit);
  pthread_mutex_lock(&isrMutex);
}

void isrUnlock() { pthread_mutex_unlock(&isrMutex); }

bool echoWindow(int gpio, double &start, double &end) {
  std::lock_guard<std::mutex> g(stateLock);
  auto w = windows.find(gpio);
  if (w == windows.end()) return false;
  start = w->second.start;
  end = w->second.end;
  return true;
}

void gpioForget(int gpio) {
  std::lock_guard<std::mutex> g(stateLock);
  auto it = pins.find(gpio);
  if (it != pins.end()) it->second.output = false;
}

void releasePins() {
  std::vector<int> outs;
  {
    std::lock_guard<std::mutex> g(stateLock);
    detectors.clear();
    for (auto &kv : pins)
      if (kv.second.output) outs.push_back(kv.first);
    pins.clear();
  }
  timersStopAll();
  ledcReleaseAll();
  mcpwmReleaseAll();
  uartCloseAll();
  // The bridge has no "float" op: an input without pull releases the pin.
  for (int p : outs) call(Request("gpio.setup").pin(p).str("mode", "in").null("pull"));
}

}  // namespace vizio

extern "C" {

volatile uint32_t vizio_gpio_out_reg[2];
volatile uint32_t vizio_gpio_in_reg[2];
volatile uint32_t vizio_gpio_enable_reg[2];

void vizio_no_interrupts(void) {
  if (noIrqHeld) return;
  vizio::isrLock();
  noIrqHeld = true;
}

void vizio_interrupts(void) {
  if (!noIrqHeld) return;
  noIrqHeld = false;
  vizio::isrUnlock();
}

void pinMode(uint8_t pin, uint8_t mode) {
  if (!validPin(pin, "pinMode")) return;
  bool out = (mode & 0x02) != 0;  // OUTPUT and OUTPUT_OPEN_DRAIN
  if (mode == ANALOG) {
    std::lock_guard<std::mutex> g(stateLock);
    pins[pin].mode = mode;
    pins[pin].output = false;
    return;
  }
  if (out && vizio_gpio_input_only(pin)) {
    vizio_log('E', "gpio", "GPIO%u can only be input: GPIO34-39 have no output driver", (unsigned)pin);
    return;
  }
  const char *pull = nullptr;
  if ((mode & PULLUP) && !out) pull = "up";
  if ((mode & PULLDOWN) && !out) pull = "down";
  if (pull && vizio_gpio_input_only(pin)) {
    vizio_log('W', "gpio", "GPIO%u has no internal pull-%s (GPIO34-39 have none): the pin floats unless the circuit pulls it",
              (unsigned)pin, pull);
    pull = nullptr;
  }
  if (vizio::ledcAttached(pin)) vizio::ledcRelease(pin);
  int initial;
  {
    std::lock_guard<std::mutex> g(stateLock);
    initial = pins[pin].level;
    windows.erase(pin);
  }
  vizio::Request req("gpio.setup");
  req.pin(pin).str("mode", out ? "out" : "in");
  if (pull) req.str("pull", pull);
  else req.null("pull");
  if (out) req.integer("initial", initial);
  vizio::Reply r = vizio::call(req);
  // The bridge refused the pin: it stays as it was. (With no bridge at all,
  // the mode is still the sketch's: its writes then fail on their own.)
  if (!r.ok && !r.transport) {
    vizio::check(r, "gpio");
    return;
  }
  std::lock_guard<std::mutex> g(stateLock);
  pins[pin].mode = mode;
  pins[pin].output = out;
}

void digitalWrite(uint8_t pin, uint8_t val) {
  if (!validPin(pin, "digitalWrite")) return;
  int level = val ? 1 : 0;
  {
    std::lock_guard<std::mutex> g(stateLock);
    auto it = pins.find(pin);
    if (it == pins.end() || !it->second.output) {
      bool pwm = vizio::ledcAttached(pin);
      if (pwm) {
        // As on the real core, the pin belongs to LEDC until pinMode().
        vizio_log('E', "gpio", "GPIO%u is attached to LEDC (PWM): use ledcWrite(), or pinMode(%u, OUTPUT) first",
                  (unsigned)pin, (unsigned)pin);
      } else {
        vizio_log('E', "gpio", "GPIO%u is not set as an output: call pinMode(%u, OUTPUT) first", (unsigned)pin,
                  (unsigned)pin);
      }
      return;
    }
    it->second.level = level;
  }
  vizio::Reply r = vizio::call(vizio::Request("gpio.write").pin(pin).integer("level", level));
  if (!vizio::check(r, "gpio")) return;
  const vizio::Json *echo = r.body.get("echo");
  if (!echo || echo->type != vizio::Json::Object) return;
  const vizio::Json *us = echo->get("us");
  // The Echo pin as an ESP32 GPIO number: "gpio" when the bridge sends it,
  // else "bcm" (the bridge's GPIO-number field on the Linux boards).
  const vizio::Json *key = echo->get("gpio");
  if (!key || key->type != vizio::Json::Number) key = echo->get("bcm");
  if (!us || us->asNum() <= 0 || !key || key->type != vizio::Json::Number) return;
  double start = vizio::now() + ECHO_DELAY;
  std::lock_guard<std::mutex> g(stateLock);
  windows[(int)key->num] = Window{start, start + us->asNum() / 1e6, ++windowSerial};
}

int digitalRead(uint8_t pin) {
  if (!validPin(pin, "digitalRead")) return 0;
  int lv = levelOf(pin);
  return lv < 0 ? 0 : lv;
}

void attachInterrupt(uint8_t pin, voidFuncPtr handler, int mode) {
  if (!handler) return;
  attach(pin, [handler]() { handler(); }, mode);
}

void attachInterruptArg(uint8_t pin, voidFuncPtrArg handler, void *arg, int mode) {
  if (!handler) return;
  attach(pin, [handler, arg]() { handler(arg); }, mode);
}

void detachInterrupt(uint8_t pin) {
  std::lock_guard<std::mutex> g(stateLock);
  detectors.erase(pin);
}

void enableInterrupt(uint8_t pin) {
  std::lock_guard<std::mutex> g(stateLock);
  auto it = detectors.find(pin);
  if (it != detectors.end()) it->second.enabled = true;
}

void disableInterrupt(uint8_t pin) {
  std::lock_guard<std::mutex> g(stateLock);
  auto it = detectors.find(pin);
  if (it != detectors.end()) it->second.enabled = false;
}

void rgbLedWrite(uint8_t pin, uint8_t red_val, uint8_t green_val, uint8_t blue_val) {
  bool configured;
  {
    std::lock_guard<std::mutex> g(stateLock);
    auto it = pins.find(pin);
    configured = it != pins.end() && it->second.output;
  }
  if (!configured) pinMode(pin, OUTPUT);
  digitalWrite(pin, (red_val | green_val | blue_val) ? HIGH : LOW);
}

}  // extern "C"

void attachInterrupt(uint8_t pin, std::function<void(void)> intRoutine, int mode) {
  if (!intRoutine) return;
  attach(pin, std::move(intRoutine), mode);
}
