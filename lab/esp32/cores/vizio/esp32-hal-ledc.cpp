// Vizio Lab: LEDC (PWM), analogWrite() and tone() over the board bridge
// (pwm.set {hz, duty 0..1, or null to stop}).
//
// The checks are the chip's: a resolution above the LEDC timer's bits, or a
// frequency x 2^resolution above the 80 MHz LEDC clock, fails as it does on
// a real board. The duty arrives as a fraction; writing the top value
// (2^bits - 1) is fully on, as on arduino-esp32 3.x.
#include <pthread.h>

#include <map>
#include <mutex>
#include <vector>

#include "Arduino.h"
#include "vizio_bridge.h"
#include "vizio_internal.h"

namespace {

const double LEDC_CLOCK_HZ = 80e6;

struct Channel {
  uint32_t freq = 0;
  uint8_t bits = 0;
  uint32_t duty = 0;
  bool invert = false;
  int channel = -1;
};

std::mutex lock;
std::map<int, Channel> attached;  // gpio -> its channel
std::map<int, uint32_t> awFreq;   // analogWriteFrequency()
std::map<int, uint8_t> awBits;    // analogWriteResolution()
std::map<int, unsigned long> toneGen;

bool channelUsed(int ch) {
  for (auto &kv : attached)
    if (kv.second.channel == ch) return true;
  return false;
}

double fraction(const Channel &c) {
  uint32_t top = (c.bits >= 32) ? 0xFFFFFFFFu : ((1u << c.bits) - 1);
  double f = c.duty >= top ? 1.0 : (double)c.duty / (double)(1ull << c.bits);
  return c.invert ? 1.0 - f : f;
}

bool sendPwm(int pin, const Channel &c) {
  vizio::Request req("pwm.set");
  req.pin(pin).num("hz", c.freq).num("duty", fraction(c));
  return vizio::check(vizio::call(req), "ledc");
}

void sendStop(int pin, uint32_t hz) {
  vizio::check(vizio::call(vizio::Request("pwm.set").pin(pin).num("hz", hz).null("duty")), "ledc");
}

bool checkTiming(uint32_t freq, uint8_t bits) {
  if (bits < 1 || bits > VIZIO_LEDC_MAX_BITS) {
    vizio_log('E', "ledc", "resolution %u bits is out of range: the %s's LEDC takes 1-%d", (unsigned)bits,
              VIZIO_CHIP_MODEL, VIZIO_LEDC_MAX_BITS);
    return false;
  }
  if (freq == 0 || (double)freq * (double)(1ull << bits) > LEDC_CLOCK_HZ) {
    vizio_log('E', "ledc",
              "requested frequency %u Hz and %u-bit duty resolution can not be achieved (the LEDC clock is 80 MHz): "
              "lower the frequency or the resolution",
              (unsigned)freq, (unsigned)bits);
    return false;
  }
  return true;
}

bool attach(uint8_t pin, uint32_t freq, uint8_t bits, int channel) {
  if (!vizio_gpio_valid(pin)) {
    vizio_log('E', "ledc", "GPIO%u is not a GPIO on the %s", (unsigned)pin, VIZIO_CHIP_MODEL);
    return false;
  }
  if (vizio_gpio_input_only(pin)) {
    vizio_log('E', "ledc", "GPIO%u can only be input: GPIO34-39 have no output driver", (unsigned)pin);
    return false;
  }
  if (!checkTiming(freq, bits)) return false;
  Channel c;
  {
    std::lock_guard<std::mutex> g(lock);
    if (channel < 0) {
      auto it = attached.find(pin);
      if (it != attached.end()) channel = it->second.channel;
      for (int ch = 0; channel < 0 && ch < VIZIO_LEDC_CHANNELS; ch++)
        if (!channelUsed(ch)) channel = ch;
      if (channel < 0) {
        vizio_log('E', "ledc", "no free LEDC channel: the %s has %d", VIZIO_CHIP_MODEL, VIZIO_LEDC_CHANNELS);
        return false;
      }
    } else if (channel >= VIZIO_LEDC_CHANNELS) {
      vizio_log('E', "ledc", "channel %d is out of range: the %s has %d (0-%d)", channel, VIZIO_CHIP_MODEL,
                VIZIO_LEDC_CHANNELS, VIZIO_LEDC_CHANNELS - 1);
      return false;
    }
    c.freq = freq;
    c.bits = bits;
    c.channel = channel;
    attached[pin] = c;
  }
  vizio::gpioForget(pin);
  return sendPwm(pin, c);
}

struct ToneJob {
  int pin;
  unsigned long gen;
  unsigned long ms;
};

void *toneThread(void *arg) {
  ToneJob *job = (ToneJob *)arg;
  vizio::sleepSeconds(job->ms / 1000.0);
  bool current;
  {
    std::lock_guard<std::mutex> g(lock);
    current = toneGen[job->pin] == job->gen;
  }
  if (current) ledcDetach((uint8_t)job->pin);
  delete job;
  return nullptr;
}

}  // namespace

namespace vizio {

bool ledcAttached(int gpio) {
  std::lock_guard<std::mutex> g(lock);
  return attached.count(gpio) != 0;
}

void ledcRelease(int gpio) { ledcDetach((uint8_t)gpio); }

void ledcReleaseAll() {
  std::map<int, Channel> was;
  {
    std::lock_guard<std::mutex> g(lock);
    was.swap(attached);
  }
  for (auto &kv : was) sendStop(kv.first, kv.second.freq);
}

}  // namespace vizio

extern "C" {

bool ledcAttach(uint8_t pin, uint32_t freq, uint8_t resolution) { return attach(pin, freq, resolution, -1); }

bool ledcAttachChannel(uint8_t pin, uint32_t freq, uint8_t resolution, uint8_t channel) {
  return attach(pin, freq, resolution, channel);
}

bool ledcWrite(uint8_t pin, uint32_t duty) {
  Channel c;
  {
    std::lock_guard<std::mutex> g(lock);
    auto it = attached.find(pin);
    if (it == attached.end()) {
      vizio_log('E', "ledc", "GPIO%u is not attached to LEDC: call ledcAttach() first", (unsigned)pin);
      return false;
    }
    uint64_t top = (1ull << it->second.bits);
    if (duty > top) duty = (uint32_t)top;
    it->second.duty = duty;
    c = it->second;
  }
  return sendPwm(pin, c);
}

bool ledcWriteChannel(uint8_t channel, uint32_t duty) {
  std::vector<int> pins;
  {
    std::lock_guard<std::mutex> g(lock);
    for (auto &kv : attached)
      if (kv.second.channel == channel) pins.push_back(kv.first);
  }
  if (pins.empty()) {
    vizio_log('E', "ledc", "LEDC channel %u has no pin attached", (unsigned)channel);
    return false;
  }
  bool ok = true;
  for (int p : pins) ok = ledcWrite((uint8_t)p, duty) && ok;
  return ok;
}

uint32_t ledcWriteTone(uint8_t pin, uint32_t freq) {
  Channel c;
  {
    std::lock_guard<std::mutex> g(lock);
    auto it = attached.find(pin);
    if (it == attached.end()) {
      vizio_log('E', "ledc", "GPIO%u is not attached to LEDC: call ledcAttach() first", (unsigned)pin);
      return 0;
    }
    if (freq == 0) {
      it->second.duty = 0;
      c = it->second;
    } else {
      uint8_t bits = 10;
      while (bits > 1 && (double)freq * (double)(1ull << bits) > LEDC_CLOCK_HZ) bits--;
      if ((double)freq * 2.0 > LEDC_CLOCK_HZ) {
        vizio_log('E', "ledc", "requested frequency %u Hz can not be achieved (the LEDC clock is 80 MHz)",
                  (unsigned)freq);
        return 0;
      }
      it->second.freq = freq;
      it->second.bits = bits;
      it->second.duty = 1u << (bits - 1);
      c = it->second;
    }
  }
  if (!sendPwm(pin, c)) return 0;
  return freq;
}

uint32_t ledcWriteNote(uint8_t pin, note_t note, uint8_t octave) {
  // Octave 8 (C8 = 4186 Hz ... B8 = 7902 Hz); lower octaves halve it.
  static const uint16_t octave8[12] = {4186, 4435, 4699, 4978, 5274, 5588, 5920, 6272, 6645, 7040, 7459, 7902};
  if (octave > 8 || note >= NOTE_MAX) {
    vizio_log('E', "ledc", "ledcWriteNote: note %d, octave %u is out of range", (int)note, (unsigned)octave);
    return 0;
  }
  double f = octave8[note] / (double)(1u << (8 - octave));
  return ledcWriteTone(pin, (uint32_t)(f + 0.5));
}

uint32_t ledcRead(uint8_t pin) {
  std::lock_guard<std::mutex> g(lock);
  auto it = attached.find(pin);
  return it == attached.end() ? 0 : it->second.duty;
}

uint32_t ledcReadFreq(uint8_t pin) {
  std::lock_guard<std::mutex> g(lock);
  auto it = attached.find(pin);
  return (it == attached.end() || it->second.duty == 0) ? 0 : it->second.freq;
}

bool ledcDetach(uint8_t pin) {
  uint32_t hz;
  {
    std::lock_guard<std::mutex> g(lock);
    auto it = attached.find(pin);
    if (it == attached.end()) return false;
    hz = it->second.freq;
    attached.erase(it);
  }
  sendStop(pin, hz);
  return true;
}

uint32_t ledcChangeFrequency(uint8_t pin, uint32_t freq, uint8_t resolution) {
  if (!checkTiming(freq, resolution)) return 0;
  Channel c;
  {
    std::lock_guard<std::mutex> g(lock);
    auto it = attached.find(pin);
    if (it == attached.end()) {
      vizio_log('E', "ledc", "GPIO%u is not attached to LEDC: call ledcAttach() first", (unsigned)pin);
      return 0;
    }
    it->second.freq = freq;
    it->second.bits = resolution;
    c = it->second;
  }
  return sendPwm(pin, c) ? freq : 0;
}

bool ledcOutputInvert(uint8_t pin, bool out_invert) {
  Channel c;
  {
    std::lock_guard<std::mutex> g(lock);
    auto it = attached.find(pin);
    if (it == attached.end()) return false;
    it->second.invert = out_invert;
    c = it->second;
  }
  return sendPwm(pin, c);
}

void analogWrite(uint8_t pin, int value) {
  uint32_t freq;
  uint8_t bits;
  bool isAttached;
  {
    std::lock_guard<std::mutex> g(lock);
    freq = awFreq.count(pin) ? awFreq[pin] : 1000;
    bits = awBits.count(pin) ? awBits[pin] : 8;
    isAttached = attached.count(pin) != 0;
  }
  if (!isAttached && !attach(pin, freq, bits, -1)) return;
  if (value < 0) value = 0;
  ledcWrite(pin, (uint32_t)value);
}

void analogWriteFrequency(uint8_t pin, uint32_t freq) {
  uint8_t bits;
  bool isAttached;
  {
    std::lock_guard<std::mutex> g(lock);
    awFreq[pin] = freq;
    bits = awBits.count(pin) ? awBits[pin] : 8;
    isAttached = attached.count(pin) != 0;
  }
  if (isAttached) ledcChangeFrequency(pin, freq, bits);
}

void analogWriteResolution(uint8_t pin, uint8_t bits) {
  uint32_t freq;
  bool isAttached;
  {
    std::lock_guard<std::mutex> g(lock);
    awBits[pin] = bits;
    freq = awFreq.count(pin) ? awFreq[pin] : 1000;
    isAttached = attached.count(pin) != 0;
  }
  if (isAttached) ledcChangeFrequency(pin, freq, bits);
}

}  // extern "C"

void tone(uint8_t pin, unsigned int frequency, unsigned long duration) {
  bool isAttached;
  unsigned long gen;
  {
    std::lock_guard<std::mutex> g(lock);
    isAttached = attached.count(pin) != 0;
    gen = ++toneGen[pin];
  }
  if (!isAttached && !attach(pin, frequency ? frequency : 1000, 10, -1)) return;
  if (!ledcWriteTone(pin, frequency)) return;
  if (duration > 0) {
    ToneJob *job = new ToneJob{pin, gen, duration};
    pthread_t t;
    pthread_attr_t a;
    pthread_attr_init(&a);
    pthread_attr_setdetachstate(&a, PTHREAD_CREATE_DETACHED);
    if (pthread_create(&t, &a, toneThread, job) != 0) delete job;
    pthread_attr_destroy(&a);
  }
}

void noTone(uint8_t pin) {
  {
    std::lock_guard<std::mutex> g(lock);
    ++toneGen[pin];
  }
  ledcDetach(pin);
}
