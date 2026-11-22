// Vizio Lab: Wire over the board bridge (see Wire.h).
#include "Wire.h"

#include <algorithm>

#include "vizio_bridge.h"
#include "vizio_internal.h"

TwoWire Wire(0);
#if VIZIO_I2C_COUNT > 1
TwoWire Wire1(1);
#endif

namespace {

const char *busName(uint8_t bus) { return bus == 0 ? "Wire" : "Wire1"; }

// The endTransmission() code for a failed bridge call.
uint8_t errorCode(const vizio::Reply &r) {
  if (r.errnum == 121) return 2;  // no device answered its address
  return 4;
}

// An i2c.* request for controller `bus` (Wire 0, Wire1 1) on its pins: the
// devices that answer are the ones wired to those SDA and SCL pins.
vizio::Request busReq(const char *op, uint8_t bus, int sda, int scl) {
  vizio::Request req(op);
  req.integer("bus", bus).integer("sda", sda).integer("scl", scl).str("numbering", "gpio");
  return req;
}

}  // namespace

TwoWire::TwoWire(uint8_t bus_num) : _bus(bus_num) {}
TwoWire::~TwoWire() {}

bool TwoWire::setPins(int sda, int scl) {
  if (_begun) {
    vizio_log('E', "i2c", "%s.setPins() must be called before begin()", busName(_bus));
    return false;
  }
  _sda = sda;
  _scl = scl;
  return true;
}

bool TwoWire::begin() { return begin(-1, -1, 0); }

bool TwoWire::begin(int sda, int scl, uint32_t frequency) {
  if (_begun) return true;
  if (sda < 0) sda = _sda;
  if (scl < 0) scl = _scl;
  if (sda < 0 || scl < 0) {
    if (_bus == 0) {
      sda = SDA;
      scl = SCL;
    } else {
      vizio_log('E', "i2c", "Wire1 has no default pins: use Wire1.begin(sda, scl)");
      return false;
    }
  }
  for (int p : {sda, scl}) {
    if (!vizio_gpio_valid(p)) {
      vizio_log('E', "i2c", "GPIO%d is not a GPIO on the %s", p, VIZIO_CHIP_MODEL);
      return false;
    }
    if (vizio_gpio_input_only(p)) {
      vizio_log('E', "i2c", "GPIO%d can't be an I2C pin: GPIO34-39 have no output driver", p);
      return false;
    }
  }
  // Probe the controller on these pins, as starting it would.
  vizio::Reply r = vizio::call(busReq("i2c.scan", _bus, sda, scl));
  if (!vizio::check(r, "i2c")) return false;
  _sda = sda;
  _scl = scl;
  if (frequency) _freq = frequency;
  _begun = true;
  return true;
}

bool TwoWire::begin(uint8_t slaveAddr, int sda, int scl, uint32_t frequency) {
  (void)sda;
  (void)scl;
  (void)frequency;
  vizio_log('E', "i2c", "I2C slave mode (address 0x%02x) is not emulated by Vizio Lab", slaveAddr);
  return false;
}

bool TwoWire::begin(int slaveAddr) { return begin((uint8_t)slaveAddr, -1, -1, 0); }
bool TwoWire::begin(uint8_t slaveAddr) { return begin(slaveAddr, -1, -1, 0); }

bool TwoWire::end() {
  flushPending();
  _begun = false;
  return true;
}

size_t TwoWire::setBufferSize(size_t bSize) {
  // Fixed here: the lab's buffer is I2C_BUFFER_LENGTH.
  return bSize > I2C_BUFFER_LENGTH ? I2C_BUFFER_LENGTH : bSize;
}

void TwoWire::setTimeOut(uint16_t timeOutMillis) { _timeout = timeOutMillis; }
uint16_t TwoWire::getTimeOut() { return _timeout; }

bool TwoWire::setClock(uint32_t frequency) {
  _freq = frequency;
  return true;
}

uint32_t TwoWire::getClock() { return _freq; }

bool TwoWire::flushPending() {
  if (!_pending) return true;
  _pending = false;
  vizio::Reply r = vizio::call(
      busReq("i2c.write", _bus, _sda, _scl).integer("addr", _pendingAddress).bytes("bytes", _pendingBytes, _pendingLen));
  if (r.ok) return true;
  if (r.errnum != 121) vizio::check(r, "i2c");
  return false;
}

void TwoWire::beginTransmission(uint16_t address) {
  flushPending();
  _transmitting = true;
  _txAddress = address;
  _txLen = 0;
}

void TwoWire::beginTransmission(uint8_t address) { beginTransmission((uint16_t)address); }
void TwoWire::beginTransmission(int address) { beginTransmission((uint16_t)address); }

uint8_t TwoWire::endTransmission(bool sendStop) {
  if (!_transmitting) {
    _lastError = 4;
    return _lastError;
  }
  _transmitting = false;
  if (!_begun) {
    vizio_log('E', "i2c", "%s.begin() was not called", busName(_bus));
    _lastError = 4;
    return _lastError;
  }
  if (_txLen == 0 || !sendStop) {
    // An address probe, or the register half of a read: does anything answer?
    vizio::Reply r = vizio::call(busReq("i2c.scan", _bus, _sda, _scl));
    if (!vizio::check(r, "i2c")) {
      _lastError = 4;
      return _lastError;
    }
    bool found = false;
    const vizio::Json *a = r.body.get("addresses");
    if (a && a->type == vizio::Json::Array)
      for (const auto &x : a->arr)
        if (x.asInt(-1) == _txAddress) found = true;
    if (!found) {
      _lastError = 2;
      return _lastError;
    }
    if (_txLen == 0) {
      _lastError = 0;
      return 0;
    }
    _pending = true;
    _pendingAddress = _txAddress;
    memcpy(_pendingBytes, _tx, _txLen);
    _pendingLen = _txLen;
    _lastError = 0;
    return 0;
  }
  vizio::Reply r =
      vizio::call(busReq("i2c.write", _bus, _sda, _scl).integer("addr", _txAddress).bytes("bytes", _tx, _txLen));
  if (r.ok) {
    _lastError = 0;
    return 0;
  }
  if (r.errnum != 121) vizio::check(r, "i2c");
  _lastError = errorCode(r);
  return _lastError;
}

uint8_t TwoWire::endTransmission(void) { return endTransmission(true); }

size_t TwoWire::doRequest(uint16_t address, size_t size, bool sendStop) {
  (void)sendStop;
  _rxLen = _rxPos = 0;
  if (!_begun) {
    vizio_log('E', "i2c", "%s.begin() was not called", busName(_bus));
    return 0;
  }
  if (size > I2C_BUFFER_LENGTH) size = I2C_BUFFER_LENGTH;
  vizio::Request req = busReq("i2c.read", _bus, _sda, _scl);
  req.integer("addr", address);
  if (_pending && _pendingAddress == address && _pendingLen == 1) {
    req.integer("reg", _pendingBytes[0]);
    _pending = false;
  } else {
    flushPending();
    req.null("reg");
  }
  req.integer("n", (long long)size);
  vizio::Reply r = vizio::call(req);
  if (!r.ok) {
    if (r.errnum != 121) vizio::check(r, "i2c");
    _lastError = errorCode(r);
    return 0;
  }
  const vizio::Json *bytes = r.body.get("bytes");
  if (bytes && bytes->type == vizio::Json::Array)
    for (const auto &b : bytes->arr)
      if (_rxLen < I2C_BUFFER_LENGTH) _rx[_rxLen++] = (uint8_t)b.asInt();
  _lastError = 0;
  return _rxLen;
}

size_t TwoWire::requestFrom(uint16_t address, size_t size, bool sendStop) { return doRequest(address, size, sendStop); }
uint8_t TwoWire::requestFrom(uint16_t address, uint8_t size, bool sendStop) {
  return (uint8_t)doRequest(address, size, sendStop);
}
uint8_t TwoWire::requestFrom(uint16_t address, uint8_t size, uint8_t sendStop) {
  return (uint8_t)doRequest(address, size, sendStop != 0);
}
size_t TwoWire::requestFrom(uint8_t address, size_t len, bool stopBit) { return doRequest(address, len, stopBit); }
uint8_t TwoWire::requestFrom(uint16_t address, uint8_t size) { return (uint8_t)doRequest(address, size, true); }
uint8_t TwoWire::requestFrom(uint8_t address, uint8_t size, uint8_t sendStop) {
  return (uint8_t)doRequest(address, size, sendStop != 0);
}
uint8_t TwoWire::requestFrom(uint8_t address, uint8_t size) { return (uint8_t)doRequest(address, size, true); }
uint8_t TwoWire::requestFrom(int address, int size, int sendStop) {
  return (uint8_t)doRequest((uint16_t)address, size < 0 ? 0 : (size_t)size, sendStop != 0);
}
uint8_t TwoWire::requestFrom(int address, int size) {
  return (uint8_t)doRequest((uint16_t)address, size < 0 ? 0 : (size_t)size, true);
}

size_t TwoWire::write(uint8_t data) {
  if (!_transmitting) return 0;
  if (_txLen >= I2C_BUFFER_LENGTH) return 0;
  _tx[_txLen++] = data;
  return 1;
}

size_t TwoWire::write(const uint8_t *data, size_t quantity) {
  size_t n = 0;
  for (size_t k = 0; k < quantity; k++) {
    if (!write(data[k])) break;
    n++;
  }
  return n;
}

int TwoWire::available() { return (int)(_rxLen - _rxPos); }

int TwoWire::read() {
  if (_rxPos >= _rxLen) return -1;
  return _rx[_rxPos++];
}

int TwoWire::peek() {
  if (_rxPos >= _rxLen) return -1;
  return _rx[_rxPos];
}

void TwoWire::flush() {
  _rxLen = _rxPos = 0;
  _txLen = 0;
}

void TwoWire::onReceive(const user_onReceive &) {
  vizio_log('E', "i2c", "I2C slave mode (onReceive) is not emulated by Vizio Lab");
}
void TwoWire::onRequest(const user_onRequest &) {
  vizio_log('E', "i2c", "I2C slave mode (onRequest) is not emulated by Vizio Lab");
}
void TwoWire::onReceive(void (*f)(int)) { onReceive(user_onReceive(f)); }
void TwoWire::onRequest(void (*f)(void)) { onRequest(user_onRequest(f)); }
size_t TwoWire::slaveWrite(const uint8_t *, size_t) { return 0; }

const char *TwoWire::getErrorText(uint8_t err) {
  switch (err) {
    case 0: return "OK";
    case 1: return "data too long for the buffer";
    case 2: return "no device answered its address (NACK)";
    case 3: return "the device didn't acknowledge the data (NACK)";
    case 5: return "timeout";
    default: return "other error";
  }
}
