// Vizio Lab: logging. The core's own messages ("E (1234) gpio: ...") come from
// vizio_log(); a sketch's ESP_LOGE() calls look the same. The Arduino IDE's
// default "Core Debug Level: None" hides log_x() on a real board, so log_x()
// prints only when the sketch is built with -DCORE_DEBUG_LEVEL=n.
#pragma once

#include <stdarg.h>

#define ARDUHAL_LOG_LEVEL_NONE 0
#define ARDUHAL_LOG_LEVEL_ERROR 1
#define ARDUHAL_LOG_LEVEL_WARN 2
#define ARDUHAL_LOG_LEVEL_INFO 3
#define ARDUHAL_LOG_LEVEL_DEBUG 4
#define ARDUHAL_LOG_LEVEL_VERBOSE 5

#ifndef CORE_DEBUG_LEVEL
#define CORE_DEBUG_LEVEL ARDUHAL_LOG_LEVEL_NONE
#endif

#ifdef __cplusplus
extern "C" {
#endif
// level: 'E', 'W', 'I', 'D', 'V'. Prints "<level> (<ms>) <tag>: <message>" on
// stderr (the same terminal as Serial). The same message again within 2 s is
// not printed again, so a loop() doesn't flood the terminal.
void vizio_log(char level, const char *tag, const char *fmt, ...) __attribute__((format(printf, 3, 4)));
void vizio_vlog(char level, const char *tag, const char *fmt, va_list ap);
#ifdef __cplusplus
}
#endif

#define log_e(fmt, ...) do { if (CORE_DEBUG_LEVEL >= 1) vizio_log('E', __func__, fmt, ##__VA_ARGS__); } while (0)
#define log_w(fmt, ...) do { if (CORE_DEBUG_LEVEL >= 2) vizio_log('W', __func__, fmt, ##__VA_ARGS__); } while (0)
#define log_i(fmt, ...) do { if (CORE_DEBUG_LEVEL >= 3) vizio_log('I', __func__, fmt, ##__VA_ARGS__); } while (0)
#define log_d(fmt, ...) do { if (CORE_DEBUG_LEVEL >= 4) vizio_log('D', __func__, fmt, ##__VA_ARGS__); } while (0)
#define log_v(fmt, ...) do { if (CORE_DEBUG_LEVEL >= 5) vizio_log('V', __func__, fmt, ##__VA_ARGS__); } while (0)
#define log_n(fmt, ...) do { if (CORE_DEBUG_LEVEL >= 1) vizio_log('E', __func__, fmt, ##__VA_ARGS__); } while (0)
#define isr_log_e log_e
#define isr_log_w log_w
#define isr_log_i log_i
#define isr_log_d log_d
#define isr_log_v log_v
