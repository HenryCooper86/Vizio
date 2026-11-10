// Vizio Lab: analog input over the board bridge (adc.read -> volts).
//
// Raw readings are 12-bit. Full scale is 3.3 V at the default attenuation
// (11 dB), the same 3.3 V / 4095 the page's pin setup code divides by, and
// 0.95, 1.25 and 1.75 V at 0, 2.5 and 6 dB (the top of ESP-IDF's suggested
// range for each). A real ESP32's ADC is not that linear, and its calibrated
// analogReadMilliVolts() differs from chip to chip; the lab's is exact.
#include <math.h>

#include <mutex>

#include "Arduino.h"
#include "vizio_bridge.h"
#include "vizio_internal.h"

namespace {

std::mutex adcLock;
uint8_t returnedBits = 12;
adc_attenuation_t defaultAtten = ADC_11db;
adc_attenuation_t pinAtten[64];
bool pinAttenSet[64];

double fullScale(adc_attenuation_t a) {
  switch (a) {
    case ADC_0db: return 0.95;
    case ADC_2_5db: return 1.25;
    case ADC_6db: return 1.75;
    default: return 3.3;
  }
}

// Volts on the pin, clamped to the attenuation's range; false on an error.
bool readVolts(uint8_t pin, double &volts, double &fs) {
  if (digitalPinToAnalogChannel(pin) < 0) {
    vizio_log('E', "adc", "GPIO%u is not an ADC pin on the %s", (unsigned)pin, VIZIO_CHIP_MODEL);
    return false;
  }
  vizio::Reply r = vizio::call(vizio::Request("adc.read").pin(pin));
  if (!vizio::check(r, "adc")) return false;
  const vizio::Json *v = r.body.get("volts");
  volts = v ? v->asNum() : 0;
  {
    std::lock_guard<std::mutex> g(adcLock);
    fs = fullScale(pin < 64 && pinAttenSet[pin] ? pinAtten[pin] : defaultAtten);
  }
  if (volts < 0) volts = 0;
  if (volts > fs) volts = fs;
  return true;
}

}  // namespace

extern "C" {

int8_t digitalPinToAnalogChannel(uint8_t pin) { return vizio_adc_channel(pin); }

int8_t analogChannelToDigitalPin(uint8_t channel) {
  for (int p = 0; p < SOC_GPIO_PIN_COUNT; p++)
    if (vizio_adc_channel((uint8_t)p) == (int8_t)channel) return (int8_t)p;
  return -1;
}

bool adcAttachPin(uint8_t pin) { return digitalPinToAnalogChannel(pin) >= 0; }

uint16_t analogRead(uint8_t pin) {
  double volts, fs;
  if (!readVolts(pin, volts, fs)) return 0;
  long raw = lround(volts / fs * 4095.0);
  uint8_t bits;
  {
    std::lock_guard<std::mutex> g(adcLock);
    bits = returnedBits;
  }
  if (bits > 12) return (uint16_t)(raw << (bits - 12));
  return (uint16_t)(raw >> (12 - bits));
}

uint32_t analogReadMilliVolts(uint8_t pin) {
  double volts, fs;
  if (!readVolts(pin, volts, fs)) return 0;
  return (uint32_t)lround(volts * 1000.0);
}

void analogReadResolution(uint8_t bits) {
  if (bits < 1 || bits > 16) {
    vizio_log('E', "adc", "analogReadResolution: %u bits is out of range (1-16)", (unsigned)bits);
    return;
  }
  std::lock_guard<std::mutex> g(adcLock);
  returnedBits = bits;
}

#if defined(CONFIG_IDF_TARGET_ESP32)
void analogSetWidth(uint8_t bits) {
  if (bits < 9 || bits > 12) {
    vizio_log('E', "adc", "analogSetWidth: %u bits is out of range (9-12)", (unsigned)bits);
    return;
  }
  analogReadResolution(bits);
}
#endif

void analogSetClockDiv(uint8_t clockDiv) { (void)clockDiv; }

void analogSetAttenuation(adc_attenuation_t attenuation) {
  if (attenuation >= ADC_ATTENDB_MAX) return;
  std::lock_guard<std::mutex> g(adcLock);
  defaultAtten = attenuation;
}

void analogSetPinAttenuation(uint8_t pin, adc_attenuation_t attenuation) {
  if (attenuation >= ADC_ATTENDB_MAX || pin >= 64) return;
  if (digitalPinToAnalogChannel(pin) < 0) {
    vizio_log('E', "adc", "GPIO%u is not an ADC pin on the %s", (unsigned)pin, VIZIO_CHIP_MODEL);
    return;
  }
  std::lock_guard<std::mutex> g(adcLock);
  pinAtten[pin] = attenuation;
  pinAttenSet[pin] = true;
}

#if defined(CONFIG_IDF_TARGET_ESP32)
void dacWrite(uint8_t pin, uint8_t value) {
  (void)value;
  if (pin != DAC1 && pin != DAC2) {
    vizio_log('E', "dac", "GPIO%u is not a DAC pin (DAC1 is GPIO25, DAC2 GPIO26)", (unsigned)pin);
    return;
  }
  vizio_log('W', "dac", "dacWrite() is not emulated by Vizio Lab: GPIO%u is left as it was", (unsigned)pin);
}

void dacDisable(uint8_t pin) { (void)pin; }
#endif

}  // extern "C"
