// Vizio Lab: FreeRTOS tasks, notifications, semaphores and queues on POSIX
// threads (see freertos/FreeRTOS.h for what differs from the chip).
#include <pthread.h>

#include <chrono>
#include <condition_variable>
#include <deque>
#include <mutex>
#include <string>
#include <vector>

#include "Arduino.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/semphr.h"
#include "freertos/task.h"
#include "vizio_bridge.h"
#include "vizio_internal.h"

using Clock = std::chrono::steady_clock;

struct vizio_task {
  std::string name;
  TaskFunction_t fn = nullptr;
  void *arg = nullptr;
  UBaseType_t priority = 1;
  uint32_t stack = 8192;
  int core = tskNO_AFFINITY;
  bool isMain = false;
  std::mutex m;
  std::condition_variable cv;
  uint32_t notifyValue = 0;
  bool notifyPending = false;
  bool suspended = false;
  bool deleteRequested = false;
  bool deleted = false;
};

namespace {

std::mutex tasksLock;
std::vector<vizio_task *> tasks;
thread_local vizio_task *current = nullptr;
pthread_t mainThread;
bool mainKnown = false;

struct MainMarker {
  MainMarker() {
    mainThread = pthread_self();
    mainKnown = true;
  }
} mainMarker;

vizio_task *self() {
  if (current) return current;
  vizio_task *t = new vizio_task();
  bool isMain = mainKnown && pthread_equal(pthread_self(), mainThread);
  t->name = isMain ? "loopTask" : "vizio";
  t->isMain = isMain;
  t->core = isMain ? ARDUINO_RUNNING_CORE : tskNO_AFFINITY;
  current = t;
  std::lock_guard<std::mutex> g(tasksLock);
  tasks.push_back(t);
  return t;
}

// Where a task can be suspended or deleted by another task.
void checkpoint() {
  vizio_task *t = self();
  std::unique_lock<std::mutex> g(t->m);
  while (t->suspended && !t->deleteRequested) t->cv.wait(g);
  if (t->deleteRequested) {
    t->deleted = true;
    g.unlock();
    if (t->isMain) {
      for (;;) vizio::sleepSeconds(3600);
    }
    pthread_exit(nullptr);
  }
}

// A deadline for a FreeRTOS wait of `ticks` (1 ms each); false: forever.
bool deadline(TickType_t ticks, Clock::time_point &until) {
  if (ticks == portMAX_DELAY) return false;
  until = Clock::now() + std::chrono::milliseconds(ticks);
  return true;
}

void *taskEntry(void *p) {
  vizio_task *t = (vizio_task *)p;
  current = t;
  t->fn(t->arg);
  vizio_log('E', "freertos", "task \"%s\" returned: a FreeRTOS task must not return (it should call vTaskDelete(NULL)); "
            "a real ESP32 aborts here", t->name.c_str());
  {
    std::lock_guard<std::mutex> g(t->m);
    t->deleted = true;
  }
  return nullptr;
}

}  // namespace

extern "C" {

void vizio_critical_enter(portMUX_TYPE *mux) {
  (void)mux;
  vizio::isrLock();
}

void vizio_critical_exit(portMUX_TYPE *mux) {
  (void)mux;
  vizio::isrUnlock();
}

void vPortCPUInitializeMutex(portMUX_TYPE *mux) {
  if (mux) mux->locked = 0;
}

BaseType_t xPortGetCoreID(void) {
  vizio_task *t = self();
  return t->core == tskNO_AFFINITY ? 0 : t->core;
}

void vizio_task_yield(void) {
  yield();
  checkpoint();
}

BaseType_t xTaskCreatePinnedToCore(TaskFunction_t pxTaskCode, const char *pcName, const uint32_t usStackDepth,
                                   void *pvParameters, UBaseType_t uxPriority, TaskHandle_t *pxCreatedTask,
                                   const BaseType_t xCoreID) {
  if (!pxTaskCode) return pdFAIL;
  vizio_task *t = new vizio_task();
  t->name = pcName ? pcName : "";
  t->fn = pxTaskCode;
  t->arg = pvParameters;
  t->priority = uxPriority;
  t->stack = usStackDepth;
  t->core = xCoreID;
  {
    std::lock_guard<std::mutex> g(tasksLock);
    tasks.push_back(t);
  }
  pthread_attr_t a;
  pthread_attr_init(&a);
  pthread_attr_setdetachstate(&a, PTHREAD_CREATE_DETACHED);
  // Host code needs more stack than the chip's: never less than 1 MB.
  size_t want = (size_t)usStackDepth * 16;
  if (want < 1024 * 1024) want = 1024 * 1024;
  pthread_attr_setstacksize(&a, want);
  pthread_t th;
  int rc = pthread_create(&th, &a, taskEntry, t);
  pthread_attr_destroy(&a);
  if (rc != 0) {
    std::lock_guard<std::mutex> g(tasksLock);
    tasks.pop_back();
    delete t;
    return errCOULD_NOT_ALLOCATE_REQUIRED_MEMORY;
  }
  if (pxCreatedTask) *pxCreatedTask = t;
  return pdPASS;
}

BaseType_t xTaskCreate(TaskFunction_t pxTaskCode, const char *pcName, const uint32_t usStackDepth,
                       void *pvParameters, UBaseType_t uxPriority, TaskHandle_t *pxCreatedTask) {
  return xTaskCreatePinnedToCore(pxTaskCode, pcName, usStackDepth, pvParameters, uxPriority, pxCreatedTask,
                                 tskNO_AFFINITY);
}

void vTaskDelete(TaskHandle_t xTaskToDelete) {
  vizio_task *t = xTaskToDelete ? xTaskToDelete : self();
  {
    std::lock_guard<std::mutex> g(t->m);
    t->deleteRequested = true;
    t->suspended = false;
  }
  t->cv.notify_all();
  if (t == self()) checkpoint();
}

void vTaskDelay(const TickType_t xTicksToDelay) {
  vizio::activity = vizio::activity + 1;
  checkpoint();
  if (xTicksToDelay == 0) {
    yield();
  } else {
    vizio::sleepSeconds(xTicksToDelay / (double)configTICK_RATE_HZ);
  }
  checkpoint();
}

BaseType_t xTaskDelayUntil(TickType_t *pxPreviousWakeTime, const TickType_t xTimeIncrement) {
  TickType_t wake = *pxPreviousWakeTime + xTimeIncrement;
  TickType_t now = xTaskGetTickCount();
  *pxPreviousWakeTime = wake;
  if ((int32_t)(wake - now) <= 0) {
    checkpoint();
    return pdFALSE;
  }
  vTaskDelay(wake - now);
  return pdTRUE;
}

void vTaskDelayUntil(TickType_t *pxPreviousWakeTime, const TickType_t xTimeIncrement) {
  (void)xTaskDelayUntil(pxPreviousWakeTime, xTimeIncrement);
}

TickType_t xTaskGetTickCount(void) { return (TickType_t)millis(); }
TickType_t xTaskGetTickCountFromISR(void) { return (TickType_t)millis(); }

TaskHandle_t xTaskGetCurrentTaskHandle(void) { return self(); }

TaskHandle_t xTaskGetHandle(const char *pcNameToQuery) {
  if (!pcNameToQuery) return nullptr;
  std::lock_guard<std::mutex> g(tasksLock);
  for (vizio_task *t : tasks)
    if (!t->deleted && t->name == pcNameToQuery) return t;
  return nullptr;
}

char *pcTaskGetName(TaskHandle_t xTaskToQuery) {
  vizio_task *t = xTaskToQuery ? xTaskToQuery : self();
  return (char *)t->name.c_str();
}

UBaseType_t uxTaskPriorityGet(TaskHandle_t xTask) { return (xTask ? xTask : self())->priority; }

void vTaskPrioritySet(TaskHandle_t xTask, UBaseType_t uxNewPriority) { (xTask ? xTask : self())->priority = uxNewPriority; }

UBaseType_t uxTaskGetStackHighWaterMark(TaskHandle_t xTask) {
  // Not measured: host threads have their own, larger stacks.
  return (xTask ? xTask : self())->stack;
}

UBaseType_t uxTaskGetNumberOfTasks(void) {
  std::lock_guard<std::mutex> g(tasksLock);
  UBaseType_t n = 0;
  for (vizio_task *t : tasks)
    if (!t->deleted) n++;
  return n;
}

BaseType_t xTaskGetCoreID(TaskHandle_t xTask) {
  vizio_task *t = xTask ? xTask : self();
  return t->core;
}

eTaskState eTaskGetState(TaskHandle_t xTask) {
  vizio_task *t = xTask ? xTask : self();
  std::lock_guard<std::mutex> g(t->m);
  if (t->deleted) return eDeleted;
  if (t->suspended) return eSuspended;
  return t == current ? eRunning : eReady;
}

void vTaskSuspend(TaskHandle_t xTaskToSuspend) {
  vizio_task *t = xTaskToSuspend ? xTaskToSuspend : self();
  {
    std::lock_guard<std::mutex> g(t->m);
    t->suspended = true;
  }
  if (t == self()) checkpoint();
}

void vTaskResume(TaskHandle_t xTaskToResume) {
  if (!xTaskToResume) return;
  {
    std::lock_guard<std::mutex> g(xTaskToResume->m);
    xTaskToResume->suspended = false;
  }
  xTaskToResume->cv.notify_all();
}

BaseType_t xTaskResumeFromISR(TaskHandle_t xTaskToResume) {
  vTaskResume(xTaskToResume);
  return pdFALSE;
}

void vTaskSuspendAll(void) { vizio::isrLock(); }

BaseType_t xTaskResumeAll(void) {
  vizio::isrUnlock();
  return pdFALSE;
}

BaseType_t xTaskGenericNotify(TaskHandle_t xTaskToNotify, uint32_t ulValue, eNotifyAction eAction,
                              uint32_t *pulPreviousNotificationValue) {
  if (!xTaskToNotify) return pdFAIL;
  vizio_task *t = xTaskToNotify;
  {
    std::lock_guard<std::mutex> g(t->m);
    if (pulPreviousNotificationValue) *pulPreviousNotificationValue = t->notifyValue;
    switch (eAction) {
      case eSetBits: t->notifyValue |= ulValue; break;
      case eIncrement: t->notifyValue++; break;
      case eSetValueWithOverwrite: t->notifyValue = ulValue; break;
      case eSetValueWithoutOverwrite:
        if (t->notifyPending) return pdFAIL;
        t->notifyValue = ulValue;
        break;
      default: break;
    }
    t->notifyPending = true;
  }
  t->cv.notify_all();
  return pdPASS;
}

BaseType_t xTaskNotifyWait(uint32_t ulBitsToClearOnEntry, uint32_t ulBitsToClearOnExit,
                           uint32_t *pulNotificationValue, TickType_t xTicksToWait) {
  vizio::activity = vizio::activity + 1;
  vizio_task *t = self();
  Clock::time_point until;
  bool timed = deadline(xTicksToWait, until);
  std::unique_lock<std::mutex> g(t->m);
  if (!t->notifyPending) t->notifyValue &= ~ulBitsToClearOnEntry;
  while (!t->notifyPending && !t->deleteRequested) {
    if (timed) {
      if (t->cv.wait_until(g, until) == std::cv_status::timeout && !t->notifyPending) break;
    } else {
      t->cv.wait(g);
    }
  }
  if (t->deleteRequested) {
    g.unlock();
    checkpoint();
  }
  if (pulNotificationValue) *pulNotificationValue = t->notifyValue;
  if (!t->notifyPending) return pdFALSE;
  t->notifyValue &= ~ulBitsToClearOnExit;
  t->notifyPending = false;
  return pdTRUE;
}

uint32_t ulTaskNotifyTake(BaseType_t xClearCountOnExit, TickType_t xTicksToWait) {
  vizio::activity = vizio::activity + 1;
  vizio_task *t = self();
  Clock::time_point until;
  bool timed = deadline(xTicksToWait, until);
  std::unique_lock<std::mutex> g(t->m);
  while (t->notifyValue == 0 && !t->deleteRequested) {
    if (timed) {
      if (t->cv.wait_until(g, until) == std::cv_status::timeout) break;
    } else {
      t->cv.wait(g);
    }
  }
  if (t->deleteRequested) {
    g.unlock();
    checkpoint();
  }
  uint32_t v = t->notifyValue;
  if (v) t->notifyValue = xClearCountOnExit ? 0 : v - 1;
  t->notifyPending = false;
  return v;
}

BaseType_t xTaskNotifyStateClear(TaskHandle_t xTask) {
  vizio_task *t = xTask ? xTask : self();
  std::lock_guard<std::mutex> g(t->m);
  bool was = t->notifyPending;
  t->notifyPending = false;
  return was ? pdTRUE : pdFALSE;
}

}  // extern "C"

// ---------------------------------------------------------------- semaphores

struct vizio_sem {
  std::mutex m;
  std::condition_variable cv;
  UBaseType_t count = 0;
  UBaseType_t max = 1;
  bool recursive = false;
  pthread_t owner{};
  bool owned = false;
  unsigned depth = 0;
};

namespace {
SemaphoreHandle_t makeSem(UBaseType_t max, UBaseType_t initial, bool recursive) {
  vizio_sem *s = new vizio_sem();
  s->max = max;
  s->count = initial;
  s->recursive = recursive;
  return s;
}
}  // namespace

extern "C" {

SemaphoreHandle_t xSemaphoreCreateMutex(void) { return makeSem(1, 1, false); }
SemaphoreHandle_t xSemaphoreCreateRecursiveMutex(void) { return makeSem(1, 1, true); }
SemaphoreHandle_t xSemaphoreCreateBinary(void) { return makeSem(1, 0, false); }
SemaphoreHandle_t xSemaphoreCreateCounting(UBaseType_t uxMaxCount, UBaseType_t uxInitialCount) {
  return makeSem(uxMaxCount, uxInitialCount, false);
}

BaseType_t xSemaphoreTake(SemaphoreHandle_t s, TickType_t xBlockTime) {
  if (!s) return pdFALSE;
  vizio::activity = vizio::activity + 1;
  Clock::time_point until;
  bool timed = deadline(xBlockTime, until);
  std::unique_lock<std::mutex> g(s->m);
  while (s->count == 0) {
    if (timed) {
      if (s->cv.wait_until(g, until) == std::cv_status::timeout && s->count == 0) return pdFALSE;
    } else {
      s->cv.wait(g);
    }
  }
  s->count--;
  return pdTRUE;
}

BaseType_t xSemaphoreGive(SemaphoreHandle_t s) {
  if (!s) return pdFALSE;
  {
    std::lock_guard<std::mutex> g(s->m);
    if (s->count >= s->max) return pdFALSE;
    s->count++;
  }
  s->cv.notify_one();
  return pdTRUE;
}

BaseType_t xSemaphoreTakeRecursive(SemaphoreHandle_t s, TickType_t xBlockTime) {
  if (!s) return pdFALSE;
  {
    std::lock_guard<std::mutex> g(s->m);
    if (s->owned && pthread_equal(s->owner, pthread_self())) {
      s->depth++;
      return pdTRUE;
    }
  }
  if (!xSemaphoreTake(s, xBlockTime)) return pdFALSE;
  std::lock_guard<std::mutex> g(s->m);
  s->owned = true;
  s->owner = pthread_self();
  s->depth = 1;
  return pdTRUE;
}

BaseType_t xSemaphoreGiveRecursive(SemaphoreHandle_t s) {
  if (!s) return pdFALSE;
  {
    std::lock_guard<std::mutex> g(s->m);
    if (!s->owned || !pthread_equal(s->owner, pthread_self())) return pdFALSE;
    if (--s->depth > 0) return pdTRUE;
    s->owned = false;
  }
  return xSemaphoreGive(s);
}

UBaseType_t uxSemaphoreGetCount(SemaphoreHandle_t s) {
  if (!s) return 0;
  std::lock_guard<std::mutex> g(s->m);
  return s->count;
}

void vSemaphoreDelete(SemaphoreHandle_t s) { delete s; }

}  // extern "C"

// ---------------------------------------------------------------- queues

struct vizio_queue {
  std::mutex m;
  std::condition_variable notEmpty, notFull;
  std::deque<std::vector<uint8_t>> items;
  UBaseType_t length = 0;
  UBaseType_t itemSize = 0;
};

namespace {
BaseType_t send(QueueHandle_t q, const void *item, TickType_t ticks, bool front) {
  if (!q) return pdFALSE;
  vizio::activity = vizio::activity + 1;
  Clock::time_point until;
  bool timed = deadline(ticks, until);
  std::unique_lock<std::mutex> g(q->m);
  while (q->items.size() >= q->length) {
    if (timed) {
      if (q->notFull.wait_until(g, until) == std::cv_status::timeout && q->items.size() >= q->length)
        return errQUEUE_FULL;
    } else {
      q->notFull.wait(g);
    }
  }
  std::vector<uint8_t> v((const uint8_t *)item, (const uint8_t *)item + q->itemSize);
  if (front) q->items.push_front(std::move(v));
  else q->items.push_back(std::move(v));
  g.unlock();
  q->notEmpty.notify_one();
  return pdPASS;
}

BaseType_t receive(QueueHandle_t q, void *buf, TickType_t ticks, bool peek) {
  if (!q) return pdFALSE;
  vizio::activity = vizio::activity + 1;
  Clock::time_point until;
  bool timed = deadline(ticks, until);
  std::unique_lock<std::mutex> g(q->m);
  while (q->items.empty()) {
    if (timed) {
      if (q->notEmpty.wait_until(g, until) == std::cv_status::timeout && q->items.empty()) return errQUEUE_EMPTY;
    } else {
      q->notEmpty.wait(g);
    }
  }
  memcpy(buf, q->items.front().data(), q->itemSize);
  if (!peek) q->items.pop_front();
  g.unlock();
  if (!peek) q->notFull.notify_one();
  return pdPASS;
}
}  // namespace

extern "C" {

QueueHandle_t xQueueCreate(UBaseType_t uxQueueLength, UBaseType_t uxItemSize) {
  if (uxQueueLength == 0) return nullptr;
  vizio_queue *q = new vizio_queue();
  q->length = uxQueueLength;
  q->itemSize = uxItemSize;
  return q;
}

BaseType_t xQueueSendToBack(QueueHandle_t q, const void *item, TickType_t ticks) { return send(q, item, ticks, false); }
BaseType_t xQueueSendToFront(QueueHandle_t q, const void *item, TickType_t ticks) { return send(q, item, ticks, true); }

BaseType_t xQueueOverwrite(QueueHandle_t q, const void *item) {
  if (!q) return pdFALSE;
  {
    std::lock_guard<std::mutex> g(q->m);
    q->items.clear();
    q->items.emplace_back((const uint8_t *)item, (const uint8_t *)item + q->itemSize);
  }
  q->notEmpty.notify_one();
  return pdPASS;
}

BaseType_t xQueueReceive(QueueHandle_t q, void *buf, TickType_t ticks) { return receive(q, buf, ticks, false); }
BaseType_t xQueuePeek(QueueHandle_t q, void *buf, TickType_t ticks) { return receive(q, buf, ticks, true); }

UBaseType_t uxQueueMessagesWaiting(QueueHandle_t q) {
  if (!q) return 0;
  std::lock_guard<std::mutex> g(q->m);
  return (UBaseType_t)q->items.size();
}

UBaseType_t uxQueueSpacesAvailable(QueueHandle_t q) {
  if (!q) return 0;
  std::lock_guard<std::mutex> g(q->m);
  return q->length - (UBaseType_t)q->items.size();
}

BaseType_t xQueueReset(QueueHandle_t q) {
  if (!q) return pdFALSE;
  {
    std::lock_guard<std::mutex> g(q->m);
    q->items.clear();
  }
  q->notFull.notify_all();
  return pdPASS;
}

void vQueueDelete(QueueHandle_t q) { delete q; }

}  // extern "C"
