// Vizio Lab: hardware timers (arduino-esp32 3.x API). A timer counts at its
// frequency on the host's clock; its alarm calls the handler from a thread,
// holding the interrupt lock as attachInterrupt() handlers do. Alarms faster
// than about 10 kHz arrive late or bunched: timing is the host's.
#pragma once

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

struct hw_timer_s;
typedef struct hw_timer_s hw_timer_t;

hw_timer_t *timerBegin(uint32_t frequency);
void timerEnd(hw_timer_t *timer);
void timerStart(hw_timer_t *timer);
void timerStop(hw_timer_t *timer);
void timerRestart(hw_timer_t *timer);
void timerWrite(hw_timer_t *timer, uint64_t val);
uint64_t timerRead(hw_timer_t *timer);
uint64_t timerReadMicros(hw_timer_t *timer);
uint64_t timerReadMilis(hw_timer_t *timer);
double timerReadSeconds(hw_timer_t *timer);
uint32_t timerGetFrequency(hw_timer_t *timer);
void timerAttachInterrupt(hw_timer_t *timer, void (*userFunc)(void));
void timerAttachInterruptArg(hw_timer_t *timer, void (*userFunc)(void *), void *arg);
void timerDetachInterrupt(hw_timer_t *timer);
void timerAlarm(hw_timer_t *timer, uint64_t alarm_value, bool autoreload, uint64_t reload_count);

#ifdef __cplusplus
}
#endif
