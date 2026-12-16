// Vizio Lab: what the core's own files share. Not for sketches.
#pragma once

#include <stdint.h>

namespace vizio {

// SPI keeps writes that need no answer until something else could depend on
// them (SPI.cpp). Every bridge call, every sleep and shutdown run this first,
// so the bridge sees GPIO and SPI in the order the sketch made them.
extern void (*spiFlushHook)();
static inline void spiFlush() {
  if (spiFlushHook) spiFlushHook();
}
// Any bridge call other than SPI may change a pin, a chip select among them,
// so SPI forgets that its devices were quiet (SPI.cpp, R210). Run before the flush.
extern void (*spiForgetHook)();
static inline void spiForget() {
  if (spiForgetHook) spiForgetHook();
}

// Seconds on the monotonic clock since the program started.
double now();
// Sleeps until now() >= t (returns early only on shutdown).
void sleepUntil(double t);
void sleepSeconds(double s);

// The Echo window an HC-SR04 answered a Trig pulse with: the bridge's reply
// to the Trig write gives the pulse length, so the Echo pin is answered here,
// on time, instead of over the bridge. False when the pin has none.
bool echoWindow(int gpio, double &start, double &end);

// The pin stops being a GPIO output (LEDC took it): digitalWrite() then
// says so, as on the real core.
void gpioForget(int gpio);

// LEDC: whether the pin is attached, and letting it go (pinMode() on an
// attached pin detaches it, as on the real core).
bool ledcAttached(int gpio);
void ledcRelease(int gpio);
void ledcReleaseAll();

// Serial1/Serial2: close their bridge UARTs before exit.
void uartCloseAll();

// MCPWM (driver/mcpwm.h) and hardware timers: stop them before exit.
void mcpwmReleaseAll();
void timersStopAll();

// The process is stopping (Ctrl-C, ESP.restart()): sleeps return at once.
extern volatile bool stopping;
// True on the thread that runs shutdown(): its bridge calls and logs still go.
extern thread_local bool shutdownThread;

// Ends the program cleanly: releases the pins, flushes, exits with `code`.
// Safe to call from any thread, once.
[[noreturn]] void shutdown(int code);

// Interrupt lock (noInterrupts()/portENTER_CRITICAL hold it; the poll thread
// takes it around each handler). Recursive.
void isrLock();
void isrUnlock();

}  // namespace vizio
