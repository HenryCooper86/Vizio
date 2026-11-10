// Vizio Lab: FreeRTOS queues on POSIX threads (see FreeRTOS.h).
#pragma once

#include "FreeRTOS.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef struct vizio_queue *QueueHandle_t;

QueueHandle_t xQueueCreate(UBaseType_t uxQueueLength, UBaseType_t uxItemSize);
BaseType_t xQueueSendToBack(QueueHandle_t xQueue, const void *pvItemToQueue, TickType_t xTicksToWait);
BaseType_t xQueueSendToFront(QueueHandle_t xQueue, const void *pvItemToQueue, TickType_t xTicksToWait);
BaseType_t xQueueOverwrite(QueueHandle_t xQueue, const void *pvItemToQueue);
BaseType_t xQueueReceive(QueueHandle_t xQueue, void *pvBuffer, TickType_t xTicksToWait);
BaseType_t xQueuePeek(QueueHandle_t xQueue, void *pvBuffer, TickType_t xTicksToWait);
UBaseType_t uxQueueMessagesWaiting(QueueHandle_t xQueue);
UBaseType_t uxQueueSpacesAvailable(QueueHandle_t xQueue);
BaseType_t xQueueReset(QueueHandle_t xQueue);
void vQueueDelete(QueueHandle_t xQueue);

#define xQueueSend(q, item, ticks) xQueueSendToBack((q), (item), (ticks))
#define xQueueSendFromISR(q, item, pxWoken) xQueueSendToBack((q), (item), 0)
#define xQueueSendToBackFromISR(q, item, pxWoken) xQueueSendToBack((q), (item), 0)
#define xQueueSendToFrontFromISR(q, item, pxWoken) xQueueSendToFront((q), (item), 0)
#define xQueueOverwriteFromISR(q, item, pxWoken) xQueueOverwrite((q), (item))
#define xQueueReceiveFromISR(q, buf, pxWoken) xQueueReceive((q), (buf), 0)
#define uxQueueMessagesWaitingFromISR(q) uxQueueMessagesWaiting(q)

#ifdef __cplusplus
}
#endif
