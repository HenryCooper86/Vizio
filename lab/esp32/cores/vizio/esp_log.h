// Vizio Lab: ESP-IDF's logging macros. In an Arduino build they follow the
// Core Debug Level, as log_x() does: the default (None) prints nothing, and
// -DCORE_DEBUG_LEVEL=n turns them on (1 error ... 5 verbose).
#pragma once
#include "esp32-hal-log.h"

typedef enum {
  ESP_LOG_NONE,
  ESP_LOG_ERROR,
  ESP_LOG_WARN,
  ESP_LOG_INFO,
  ESP_LOG_DEBUG,
  ESP_LOG_VERBOSE
} esp_log_level_t;

#ifdef __cplusplus
extern "C" {
#endif
void esp_log_level_set(const char *tag, esp_log_level_t level);
#ifdef __cplusplus
}
#endif

#define ESP_LOGE(tag, fmt, ...) do { if (CORE_DEBUG_LEVEL >= 1) vizio_log('E', tag, fmt, ##__VA_ARGS__); } while (0)
#define ESP_LOGW(tag, fmt, ...) do { if (CORE_DEBUG_LEVEL >= 2) vizio_log('W', tag, fmt, ##__VA_ARGS__); } while (0)
#define ESP_LOGI(tag, fmt, ...) do { if (CORE_DEBUG_LEVEL >= 3) vizio_log('I', tag, fmt, ##__VA_ARGS__); } while (0)
#define ESP_LOGD(tag, fmt, ...) do { if (CORE_DEBUG_LEVEL >= 4) vizio_log('D', tag, fmt, ##__VA_ARGS__); } while (0)
#define ESP_LOGV(tag, fmt, ...) do { if (CORE_DEBUG_LEVEL >= 5) vizio_log('V', tag, fmt, ##__VA_ARGS__); } while (0)
#define ESP_EARLY_LOGE ESP_LOGE
#define ESP_EARLY_LOGW ESP_LOGW
#define ESP_EARLY_LOGI ESP_LOGI
#define ESP_EARLY_LOGD ESP_LOGD
#define ESP_EARLY_LOGV ESP_LOGV
