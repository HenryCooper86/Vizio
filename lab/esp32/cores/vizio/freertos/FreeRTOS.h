// Vizio Lab: the FreeRTOS API an ESP32 sketch uses, on POSIX threads.
//
// A task is a thread; priorities and core affinity are accepted and ignored
// (the host schedules); a tick is 1 ms (configTICK_RATE_HZ 1000, as
// arduino-esp32 builds FreeRTOS). Critical sections and "FromISR" calls hold
// the core's interrupt lock, so they exclude attachInterrupt() handlers as on
// the chip. Not real FreeRTOS: timing, stack sizes and dual-core behaviour
// are the host's.
#pragma once

#include <stdint.h>
#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef uint32_t TickType_t;
typedef int BaseType_t;
typedef unsigned int UBaseType_t;
typedef uint32_t StackType_t;

#define pdFALSE ((BaseType_t)0)
#define pdTRUE ((BaseType_t)1)
#define pdPASS (pdTRUE)
#define pdFAIL (pdFALSE)
#define errQUEUE_EMPTY ((BaseType_t)0)
#define errQUEUE_FULL ((BaseType_t)0)
#define errCOULD_NOT_ALLOCATE_REQUIRED_MEMORY (-1)

#define configTICK_RATE_HZ 1000
#define configMAX_PRIORITIES 25
#define configMINIMAL_STACK_SIZE 768
#define CONFIG_FREERTOS_HZ 1000
#define portTICK_PERIOD_MS ((TickType_t)1000 / configTICK_RATE_HZ)
#define portTICK_RATE_MS portTICK_PERIOD_MS
#define portMAX_DELAY ((TickType_t)0xffffffffUL)
#define pdMS_TO_TICKS(xTimeInMs) ((TickType_t)(((TickType_t)(xTimeInMs) * (TickType_t)configTICK_RATE_HZ) / (TickType_t)1000U))
#define pdTICKS_TO_MS(xTicks) ((TickType_t)(((TickType_t)(xTicks) * (TickType_t)1000U) / (TickType_t)configTICK_RATE_HZ))
#define portNUM_PROCESSORS 2
#define CONFIG_ARDUINO_RUNNING_CORE 1
#define ARDUINO_RUNNING_CORE 1
#define CONFIG_ARDUINO_EVENT_RUNNING_CORE 1
#define tskNO_AFFINITY 0x7FFFFFFF
#define tskIDLE_PRIORITY ((UBaseType_t)0U)

typedef struct {
  int locked;
} portMUX_TYPE;
#define portMUX_INITIALIZER_UNLOCKED {0}
#define SPINLOCK_INITIALIZER {0}

void vizio_critical_enter(portMUX_TYPE *mux);
void vizio_critical_exit(portMUX_TYPE *mux);
void vPortCPUInitializeMutex(portMUX_TYPE *mux);
BaseType_t xPortGetCoreID(void);
void vizio_task_yield(void);

#define portENTER_CRITICAL(mux) vizio_critical_enter(mux)
#define portEXIT_CRITICAL(mux) vizio_critical_exit(mux)
#define portENTER_CRITICAL_ISR(mux) vizio_critical_enter(mux)
#define portEXIT_CRITICAL_ISR(mux) vizio_critical_exit(mux)
#define portENTER_CRITICAL_SAFE(mux) vizio_critical_enter(mux)
#define portEXIT_CRITICAL_SAFE(mux) vizio_critical_exit(mux)
#define taskENTER_CRITICAL(mux) vizio_critical_enter(mux)
#define taskEXIT_CRITICAL(mux) vizio_critical_exit(mux)
#define taskENTER_CRITICAL_ISR(mux) vizio_critical_enter(mux)
#define taskEXIT_CRITICAL_ISR(mux) vizio_critical_exit(mux)
#define portDISABLE_INTERRUPTS() vizio_no_interrupts()
#define portENABLE_INTERRUPTS() vizio_interrupts()
#define portYIELD() vizio_task_yield()
#define taskYIELD() vizio_task_yield()
#define portYIELD_FROM_ISR(...) do { } while (0)
#define portEND_SWITCHING_ISR(x) do { (void)(x); } while (0)
#define configASSERT(x) do { if (!(x)) { vizio_log('E', "freertos", "assert failed: %s %s:%d", #x, __FILE__, __LINE__); abort(); } } while (0)

void vizio_interrupts(void);
void vizio_no_interrupts(void);

#ifdef __cplusplus
}
#endif

#include <stdlib.h>
#include "../esp32-hal-log.h"
