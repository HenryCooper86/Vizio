// Vizio Lab: SPI over the board bridge (see SPI.h).
#include "SPI.h"

#include <string.h>

#include <pthread.h>
#include <time.h>

#include <atomic>
#include <mutex>
#include <vector>

#include "vizio_bridge.h"
#include "vizio_internal.h"

// As arduino-esp32 3.3.0's libraries/SPI/src/SPI.cpp: VSPI on the ESP32, FSPI on every other chip.
#if defined(CONFIG_IDF_TARGET_ESP32)
SPIClass SPI(VSPI);
#else
SPIClass SPI(FSPI);
#endif

namespace {

// The bridge takes at most this many bytes in one spi.transfer.
const size_t CHUNK = 8192;

// Writes waiting for the bridge: one run of bytes on one SCK/MOSI pair. Any
// other bridge call, any sleep, yield(), delayMicroseconds(), and the end of
// setup() and each loop() flush it first (vizio::spiFlush), so GPIO and SPI
// reach the bridge in the order the sketch made them. A sketch that then only
// spins (`while (1) {}`) reaches none of those, so a timer thread sends what
// has waited FLUSH_AFTER_S under the same lock: the sketch's own flush waits
// for it, and `pendingSize` drops only after the bridge has the bytes, so a
// GPIO call never overtakes a send that is under way.
std::mutex pendingLock;
std::vector<uint8_t> pending;
int pendSck = -1, pendMosi = -1;
std::atomic<size_t> pendingSize{0};
std::atomic<double> pendingSince{0};
const double FLUSH_AFTER_S = 0.020;

// Transfers whose answer is known before it is asked (R210). A device answers
// exactly while its own chip select is low, and only a bridge call other than
// SPI can move a pin. So once a transfer on these SCK/MOSI pins came back
// `quiet` (no device answered), every transfer after it reads zeros until
// another bridge call: those bytes read 0 at once and wait with the writes,
// marked `pendingGuess`, so a screen filled with SPI.transfer() one byte at a
// time costs a few requests, not one per byte. The bridge checks the guess
// (the write carries `quiet: true`) and says so if a device answered after all.
// `epoch` moves at every forget, so a transfer that was answering while
// another thread moved a pin doesn't record a quiet that is already stale.
std::atomic<bool> quiet{false};
std::atomic<int> quietSck{-1}, quietMosi{-1};
std::atomic<unsigned> epoch{0};
bool pendingGuess = false;  // under pendingLock

void sendLocked() {
  if (pending.empty()) return;
  vizio::Request req("spi.transfer");
  req.integer("sck", pendSck).integer("mosi", pendMosi).str("numbering", "gpio");
  req.bytes("bytes", pending.data(), pending.size()).boolean("read", false);
  bool guessed = pendingGuess;
  if (guessed) req.boolean("quiet", true);
  vizio::Reply r = vizio::call(req);
  pending.clear();
  pendingSize = 0;
  pendingGuess = false;
  if (!vizio::check(r, "spi") && guessed) quiet = false;
}

// Adds bytes to the waiting run, sending it first if it was for other pins and
// whenever it fills a piece the bridge takes.
void queue(int sck, int mosi, const uint8_t *data, size_t n, bool guessed);

void flushPending() {
  if (pendingSize.load() == 0) return;
  std::lock_guard<std::mutex> g(pendingLock);
  sendLocked();
}

void *flushLoop(void *) {
  for (;;) {
    struct timespec ts = {0, 5 * 1000 * 1000};
    nanosleep(&ts, nullptr);
    if (pendingSize.load() == 0 || vizio::stopping) continue;
    if (vizio::now() - pendingSince.load() < FLUSH_AFTER_S) continue;
    flushPending();
  }
  return nullptr;
}

std::atomic<bool> timerStarted{false};

void startTimer() {
  if (timerStarted.exchange(true)) return;
  pthread_t t;
  pthread_attr_t a;
  pthread_attr_init(&a);
  pthread_attr_setdetachstate(&a, PTHREAD_CREATE_DETACHED);
  pthread_create(&t, &a, flushLoop, nullptr);
  pthread_attr_destroy(&a);
}

void forget() {
  epoch++;
  quiet = false;
}

struct Hook {
  Hook() {
    vizio::spiFlushHook = flushPending;
    vizio::spiForgetHook = forget;
  }
} hook;

void queue(int sck, int mosi, const uint8_t *data, size_t n, bool guessed) {
  std::lock_guard<std::mutex> g(pendingLock);
  if (!pending.empty() && (pendSck != sck || pendMosi != mosi)) sendLocked();
  if (pending.empty()) pendingSince = vizio::now();
  startTimer();
  pendSck = sck;
  pendMosi = mosi;
  size_t at = 0;
  while (at < n) {
    if (guessed) pendingGuess = true;
    size_t room = CHUNK - pending.size();
    size_t take = n - at < room ? n - at : room;
    pending.insert(pending.end(), data + at, data + at + take);
    at += take;
    if (pending.size() >= CHUNK) sendLocked();
  }
  pendingSize = pending.size();
}

}  // namespace

SPIClass::SPIClass(uint8_t spi_bus) : _bus(spi_bus) {}
SPIClass::~SPIClass() {}

bool SPIClass::begin(int8_t sck, int8_t miso, int8_t mosi, int8_t ss) {
  if (sck < 0 && miso < 0 && mosi < 0 && ss < 0) {
    // The default pins, as arduino-esp32 3.3.0's SPIClass::begin gives them. ESP32: the variant's pins on VSPI, GPIO14, 12,
    // 13 and 15 (SCK, MISO, MOSI, SS) on the other bus. ESP32-S2 and S3: the variant's pins on FSPI, none on another bus.
    // ESP32-C3 (and C2, C6, H2, P4, C5): the variant's pins whichever bus.
#if defined(CONFIG_IDF_TARGET_ESP32)
    if (_bus == VSPI) {
      sck = SCK;
      miso = MISO;
      mosi = MOSI;
      ss = SS;
    } else {
      sck = 14;
      miso = 12;
      mosi = 13;
      ss = 15;
    }
#elif defined(CONFIG_IDF_TARGET_ESP32S2) || defined(CONFIG_IDF_TARGET_ESP32S3)
    if (_bus != FSPI) {
      vizio_log('E', "spi", "this bus has no default pins: call begin(sck, miso, mosi, ss)");
      return false;
    }
    sck = SCK;
    miso = MISO;
    mosi = MOSI;
    ss = SS;
#else
    sck = SCK;
    miso = MISO;
    mosi = MOSI;
    ss = SS;
#endif
  } else {
    if (sck < 0) sck = SCK;
    if (miso < 0) miso = MISO;
    if (mosi < 0) mosi = MOSI;
    if (ss < 0) ss = SS;
  }
  for (int p : {(int)sck, (int)mosi}) {
    if (!vizio_gpio_valid(p)) {
      vizio_log('E', "spi", "GPIO%d is not a GPIO on the %s", p, VIZIO_CHIP_MODEL);
      return false;
    }
    if (vizio_gpio_input_only(p)) {
      vizio_log('E', "spi", "GPIO%d can't be an SPI output pin: GPIO34-39 have no output driver", p);
      return false;
    }
  }
  if (sck == mosi) {
    vizio_log('E', "spi", "SCK and MOSI are the same pin");
    return false;
  }
  _sck = sck;
  _miso = miso;
  _mosi = mosi;
  _ss = ss;
  _begun = true;
  if (_hwCs) pinMode(_ss, OUTPUT);
  return true;
}

void SPIClass::end() {
  flushPending();
  quiet = false;
  _begun = false;
}

void SPIClass::setHwCs(bool use) {
  _hwCs = use;
  if (use) {
    if (_ss < 0) _ss = SS;
    pinMode(_ss, OUTPUT);
    digitalWrite(_ss, HIGH);
  }
}

void SPIClass::setBitOrder(uint8_t bitOrder) { _bitOrder = bitOrder; }
void SPIClass::setDataMode(uint8_t dataMode) { _dataMode = dataMode; }
void SPIClass::setFrequency(uint32_t freq) { _freq = freq; }
void SPIClass::setClockDivider(uint32_t clockDiv) { _div = clockDiv; }
uint32_t SPIClass::getClockDivider() { return _div; }

void SPIClass::beginTransaction(SPISettings settings) {
  _freq = settings._clock;
  _bitOrder = settings._bitOrder;
  _dataMode = settings._dataMode;
  _inTx = true;
  csLow();
}

void SPIClass::endTransaction(void) {
  flushPending();
  csHigh();
  _inTx = false;
}

void SPIClass::csLow() {
  if (_hwCs && _ss >= 0) digitalWrite(_ss, LOW);
}

void SPIClass::csHigh() {
  if (_hwCs && _ss >= 0) digitalWrite(_ss, HIGH);
}

// True when this port's bytes can reach devices: begun, mode 0, MSB first.
bool SPIClass::live() {
  if (!_begun) {
    // Like the real core, a sketch that forgot SPI.begin() just clocks nothing.
    if (!_saidMode) {
      _saidMode = true;
      vizio_log('W', "spi", "SPI.begin() was not called: nothing is sent");
    }
    return false;
  }
  if (_dataMode == SPI_MODE0 && _bitOrder == MSBFIRST) return true;
  if (!_saidMode) {
    _saidMode = true;
    vizio_log('W', "spi", "Vizio Lab's SPI devices take mode 0, MSB first only: this transfer sends nothing and reads 0");
  }
  return false;
}

// A write that needs no answer: buffered.
void SPIClass::put(const uint8_t *data, size_t n) {
  if (!live() || n == 0) return;
  bool bare = !_inTx && _hwCs && _ss >= 0;
  if (bare) digitalWrite(_ss, LOW);
  queue(_sck, _mosi, data, n, false);
  if (bare) {
    flushPending();
    digitalWrite(_ss, HIGH);
  }
}

// A transfer whose answer the sketch reads: pending writes go first, then the
// bytes with their reply, in pieces the bridge takes; or, while the devices on
// these pins are known to be quiet, zeros at once and the bytes as a write.
void SPIClass::exchange(const uint8_t *out, uint8_t *in, size_t n) {
  if (in) memset(in, 0, n);
  if (!live() || n == 0) return;
  bool bare = !_inTx && _hwCs && _ss >= 0;
  if (bare) {
    digitalWrite(_ss, LOW);
  } else if (quiet.load() && quietSck == _sck && quietMosi == _mosi) {
    queue(_sck, _mosi, out, n, true);
    return;
  }
  flushPending();
  unsigned asked = epoch.load();
  bool silent = true;
  for (size_t at = 0; at < n; at += CHUNK) {
    size_t take = n - at < CHUNK ? n - at : CHUNK;
    vizio::Request req("spi.transfer");
    req.integer("sck", _sck).integer("mosi", _mosi).str("numbering", "gpio");
    req.bytes("bytes", out + at, take);
    vizio::Reply r = vizio::call(req);
    if (!vizio::check(r, "spi")) {
      silent = false;
      break;
    }
    const vizio::Json *q = r.body.get("quiet");
    if (!q || q->type != vizio::Json::Bool || !q->b) silent = false;
    const vizio::Json *b = r.body.get("bytes");
    if (in && b && b->type == vizio::Json::Array)
      for (size_t k = 0; k < take && k < b->arr.size(); k++) in[at + k] = (uint8_t)b->arr[k].asInt();
  }
  if (bare) {
    digitalWrite(_ss, HIGH);
  } else if (silent) {
    quietSck = _sck;
    quietMosi = _mosi;
    quiet = true;
    if (epoch.load() != asked) quiet = false;  // a pin moved meanwhile: forget() ran, or is running
  }
}

uint8_t SPIClass::transfer(uint8_t data) {
  uint8_t back = 0;
  exchange(&data, &back, 1);
  return back;
}

uint16_t SPIClass::transfer16(uint16_t data) {
  uint8_t out[2] = {(uint8_t)(data >> 8), (uint8_t)data}, in[2];
  exchange(out, in, 2);
  return (uint16_t)((in[0] << 8) | in[1]);
}

uint32_t SPIClass::transfer32(uint32_t data) {
  uint8_t out[4] = {(uint8_t)(data >> 24), (uint8_t)(data >> 16), (uint8_t)(data >> 8), (uint8_t)data}, in[4];
  exchange(out, in, 4);
  return ((uint32_t)in[0] << 24) | ((uint32_t)in[1] << 16) | ((uint32_t)in[2] << 8) | in[3];
}

void SPIClass::transfer(void *data, uint32_t size) {
  std::vector<uint8_t> out((uint8_t *)data, (uint8_t *)data + size);
  exchange(out.data(), (uint8_t *)data, size);
}

void SPIClass::transferBytes(const uint8_t *data, uint8_t *out, uint32_t size) {
  if (!out) {
    put(data, size);
    return;
  }
  std::vector<uint8_t> copy;
  if (data) copy.assign(data, data + size);
  else copy.assign(size, 0);
  exchange(copy.data(), out, size);
}

void SPIClass::transferBits(uint32_t data, uint32_t *out, uint8_t bits) {
  if (out) *out = 0;
  if (bits == 0 || bits > 32 || bits % 8 != 0) {
    vizio_log('E', "spi", "transferBits() of %u bits: Vizio Lab sends whole bytes only (8, 16, 24 or 32 bits)", bits);
    return;
  }
  uint8_t out8[4], in8[4];
  unsigned n = bits / 8;
  for (unsigned k = 0; k < n; k++) out8[k] = (uint8_t)(data >> (8 * (n - 1 - k)));
  exchange(out8, in8, n);
  if (out) {
    uint32_t v = 0;
    for (unsigned k = 0; k < n; k++) v = (v << 8) | in8[k];
    *out = v;
  }
}

void SPIClass::write(uint8_t data) { put(&data, 1); }

void SPIClass::write16(uint16_t data) {
  uint8_t b[2] = {(uint8_t)(data >> 8), (uint8_t)data};
  put(b, 2);
}

void SPIClass::write32(uint32_t data) {
  uint8_t b[4] = {(uint8_t)(data >> 24), (uint8_t)(data >> 16), (uint8_t)(data >> 8), (uint8_t)data};
  put(b, 4);
}

void SPIClass::writeBytes(const uint8_t *data, uint32_t size) { put(data, size); }

// 16-bit pixels held in memory as host words go out high byte first.
void SPIClass::writePixels(const void *data, uint32_t size) {
  const uint8_t *p = (const uint8_t *)data;
  std::vector<uint8_t> out(size);
  for (uint32_t k = 0; k + 1 < size; k += 2) {
    out[k] = p[k + 1];
    out[k + 1] = p[k];
  }
  if (size & 1) out[size - 1] = p[size - 1];
  put(out.data(), size);
}

void SPIClass::writePattern(const uint8_t *data, uint8_t size, uint32_t repeat) {
  if (size == 0) return;
  std::vector<uint8_t> out;
  out.reserve((size_t)size * repeat);
  for (uint32_t r = 0; r < repeat; r++) out.insert(out.end(), data, data + size);
  put(out.data(), out.size());
}
