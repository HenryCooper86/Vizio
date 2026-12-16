// Vizio Lab: main() runs setup() once and loop() forever, as the loop task of
// arduino-esp32 does. Ctrl-C (SIGINT), SIGTERM and SIGHUP stop the sketch
// cleanly: its output pins are released and its PWM stopped, as a reset
// would leave them, then the program exits.
#include <errno.h>
#include <pthread.h>
#include <signal.h>
#include <stdio.h>
#include <unistd.h>

#include <atomic>

#include "Arduino.h"
#include "vizio_bridge.h"
#include "vizio_internal.h"

namespace {

char **savedArgv = nullptr;
std::atomic<bool> shuttingDown(false);

void *signalLoop(void *arg) {
  sigset_t *set = (sigset_t *)arg;
  int sig = 0;
  while (sigwait(set, &sig) != 0) {
  }
  vizio::shutdown(128 + sig);
}

void boot(char **argv) {
  savedArgv = argv;
  signal(SIGPIPE, SIG_IGN);
  // Every thread the sketch starts inherits this mask, so only the signal
  // thread sees the signals, and it can stop the program safely.
  static sigset_t set;
  sigemptyset(&set);
  sigaddset(&set, SIGINT);
  sigaddset(&set, SIGTERM);
  sigaddset(&set, SIGHUP);
  pthread_sigmask(SIG_BLOCK, &set, nullptr);
  pthread_t t;
  pthread_attr_t a;
  pthread_attr_init(&a);
  pthread_attr_setdetachstate(&a, PTHREAD_CREATE_DETACHED);
  pthread_create(&t, &a, signalLoop, &set);
  pthread_attr_destroy(&a);
}

}  // namespace

namespace vizio {

const char *programPath() { return savedArgv && savedArgv[0] ? savedArgv[0] : ""; }

[[noreturn]] void shutdown(int code) {
  if (shuttingDown.exchange(true)) {
    for (;;) pause();
  }
  shutdownThread = true;
  stopping = true;
  releasePins();
  fflush(stdout);
  fflush(stderr);
  _exit(code);
}

[[noreturn]] void restart() {
  if (shuttingDown.exchange(true)) {
    for (;;) pause();
  }
  shutdownThread = true;
  stopping = true;
  releasePins();
  fflush(stdout);
  fflush(stderr);
  // The new program blocks the signals itself; start it with none blocked.
  sigset_t none;
  sigemptyset(&none);
  pthread_sigmask(SIG_SETMASK, &none, nullptr);
#ifdef __linux__
  execv("/proc/self/exe", savedArgv);
#endif
  execvp(programPath(), savedArgv);
  vizio_log('E', "vizio", "restart failed: %s", strerror(errno));
  _exit(1);
}

}  // namespace vizio

extern "C" void initArduino(void) {}

int main(int argc, char **argv) {
  (void)argc;
  boot(argv);
  initArduino();
  setup();
  vizio::spiFlush();
  for (;;) {
    unsigned long before = vizio::activity;
    loop();
    vizio::spiFlush();
    serialEventRun();
    // A loop() that only reads millis() would spin a host core flat out;
    // a short nap keeps it at thousands of runs a second.
    if (vizio::activity == before) usleep(100);
  }
}
