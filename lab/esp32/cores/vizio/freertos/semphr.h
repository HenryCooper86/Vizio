// Vizio Lab: FreeRTOS semaphores and mutexes on POSIX threads (see FreeRTOS.h).
#pragma once

#include "FreeRTOS.h"
#include "queue.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef struct vizio_sem *SemaphoreHandle_t;

SemaphoreHandle_t xSemaphoreCreateMutex(void);
SemaphoreHandle_t xSemaphoreCreateRecursiveMutex(void);
SemaphoreHandle_t xSemaphoreCreateBinary(void);
SemaphoreHandle_t xSemaphoreCreateCounting(UBaseType_t uxMaxCount, UBaseType_t uxInitialCount);
BaseType_t xSemaphoreTake(SemaphoreHandle_t xSemaphore, TickType_t xBlockTime);
BaseType_t xSemaphoreGive(SemaphoreHandle_t xSemaphore);
BaseType_t xSemaphoreTakeRecursive(SemaphoreHandle_t xMutex, TickType_t xBlockTime);
BaseType_t xSemaphoreGiveRecursive(SemaphoreHandle_t xMutex);
UBaseType_t uxSemaphoreGetCount(SemaphoreHandle_t xSemaphore);
void vSemaphoreDelete(SemaphoreHandle_t xSemaphore);

#define xSemaphoreGiveFromISR(xSemaphore, pxWoken) xSemaphoreGive(xSemaphore)
#define xSemaphoreTakeFromISR(xSemaphore, pxWoken) xSemaphoreTake((xSemaphore), 0)
#define vSemaphoreCreateBinary(xSemaphore)        \
  do {                                            \
    (xSemaphore) = xSemaphoreCreateBinary();      \
    if (xSemaphore) xSemaphoreGive(xSemaphore);   \
  } while (0)

#ifdef __cplusplus
}
#endif
