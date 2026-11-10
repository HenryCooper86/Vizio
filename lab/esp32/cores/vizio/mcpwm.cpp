// Vizio Lab: the legacy MCPWM driver subset in driver/mcpwm.h, as PWM on the
// bridge.
#include "driver/mcpwm.h"

#include <mutex>
#include <vector>

#include "Arduino.h"
#include "vizio_bridge.h"
#include "vizio_internal.h"

namespace {

struct Gen {
  int pin = -1;
  float duty = 0;  // percent
  mcpwm_duty_type_t type = MCPWM_DUTY_MODE_0;
};

struct Timer {
  uint32_t freq = 0;
  bool running = false;
  Gen gen[MCPWM_GEN_MAX];
};

std::mutex lock;
Timer timers[MCPWM_UNIT_MAX][MCPWM_TIMER_MAX];

bool valid(int unit, int timer, int gen = 0) {
  return unit >= 0 && unit < MCPWM_UNIT_MAX && timer >= 0 && timer < MCPWM_TIMER_MAX && gen >= 0 &&
         gen < MCPWM_GEN_MAX;
}

// Sends one generator's output. Caller holds no lock; `g` is a copy.
void send(uint32_t freq, bool running, const Gen &g) {
  if (g.pin < 0 || freq == 0) return;
  vizio::Request req("pwm.set");
  req.pin(g.pin).num("hz", freq);
  if (!running) {
    req.null("duty");
  } else {
    double d = g.duty / 100.0;
    if (d < 0) d = 0;
    if (d > 1) d = 1;
    switch (g.type) {
      case MCPWM_DUTY_MODE_1: d = 1 - d; break;
      case MCPWM_DUTY_MODE_FORCE_LOW: d = 0; break;
      case MCPWM_DUTY_MODE_FORCE_HIGH: d = 1; break;
      default: break;
    }
    req.num("duty", d);
  }
  vizio::check(vizio::call(req), "mcpwm");
}

void sendTimer(int unit, int timer) {
  Timer t;
  {
    std::lock_guard<std::mutex> g(lock);
    t = timers[unit][timer];
  }
  for (const Gen &g : t.gen) send(t.freq, t.running, g);
}

esp_err_t badArg() {
  vizio_log('E', "mcpwm", "invalid MCPWM unit, timer or generator");
  return ESP_ERR_INVALID_ARG;
}

}  // namespace

namespace vizio {
void mcpwmReleaseAll() {
  std::vector<std::pair<int, uint32_t>> pins;
  {
    std::lock_guard<std::mutex> g(lock);
    for (auto &unit : timers)
      for (auto &t : unit) {
        for (auto &gen : t.gen)
          if (gen.pin >= 0 && t.freq) pins.emplace_back(gen.pin, t.freq);
        t = Timer();
      }
  }
  for (auto &p : pins) call(Request("pwm.set").pin(p.first).num("hz", p.second).null("duty"));
}
}  // namespace vizio

extern "C" {

esp_err_t mcpwm_gpio_init(mcpwm_unit_t mcpwm_num, mcpwm_io_signals_t io_signal, int gpio_num) {
  if (io_signal > MCPWM2B) {
    vizio_log('E', "mcpwm", "MCPWM sync, fault and capture signals are not emulated by Vizio Lab");
    return ESP_ERR_NOT_SUPPORTED;
  }
  int timer = io_signal / 2, gen = io_signal % 2;
  if (!valid(mcpwm_num, timer, gen)) return badArg();
  if (!vizio_gpio_valid(gpio_num) || vizio_gpio_input_only(gpio_num)) {
    vizio_log('E', "mcpwm", "GPIO%d can't be an MCPWM output", gpio_num);
    return ESP_ERR_INVALID_ARG;
  }
  {
    std::lock_guard<std::mutex> g(lock);
    timers[mcpwm_num][timer].gen[gen].pin = gpio_num;
  }
  vizio::gpioForget(gpio_num);
  sendTimer(mcpwm_num, timer);
  return ESP_OK;
}

esp_err_t mcpwm_init(mcpwm_unit_t mcpwm_num, mcpwm_timer_t timer_num, const mcpwm_config_t *conf) {
  if (!valid(mcpwm_num, timer_num) || !conf) return badArg();
  {
    std::lock_guard<std::mutex> g(lock);
    Timer &t = timers[mcpwm_num][timer_num];
    t.freq = conf->frequency;
    t.running = true;
    t.gen[0].duty = conf->cmpr_a;
    t.gen[1].duty = conf->cmpr_b;
    t.gen[0].type = t.gen[1].type = conf->duty_mode;
  }
  sendTimer(mcpwm_num, timer_num);
  return ESP_OK;
}

esp_err_t mcpwm_set_frequency(mcpwm_unit_t mcpwm_num, mcpwm_timer_t timer_num, uint32_t frequency) {
  if (!valid(mcpwm_num, timer_num)) return badArg();
  {
    std::lock_guard<std::mutex> g(lock);
    timers[mcpwm_num][timer_num].freq = frequency;
  }
  sendTimer(mcpwm_num, timer_num);
  return ESP_OK;
}

uint32_t mcpwm_get_frequency(mcpwm_unit_t mcpwm_num, mcpwm_timer_t timer_num) {
  if (!valid(mcpwm_num, timer_num)) return 0;
  std::lock_guard<std::mutex> g(lock);
  return timers[mcpwm_num][timer_num].freq;
}

esp_err_t mcpwm_set_duty(mcpwm_unit_t mcpwm_num, mcpwm_timer_t timer_num, mcpwm_generator_t gen, float duty) {
  if (!valid(mcpwm_num, timer_num, gen)) return badArg();
  uint32_t freq;
  bool running;
  Gen g;
  {
    std::lock_guard<std::mutex> l(lock);
    Timer &t = timers[mcpwm_num][timer_num];
    t.gen[gen].duty = duty;
    freq = t.freq;
    running = t.running;
    g = t.gen[gen];
  }
  send(freq, running, g);
  return ESP_OK;
}

esp_err_t mcpwm_set_duty_in_us(mcpwm_unit_t mcpwm_num, mcpwm_timer_t timer_num, mcpwm_generator_t gen,
                               uint32_t duty_in_us) {
  uint32_t freq = mcpwm_get_frequency(mcpwm_num, timer_num);
  if (!freq) return ESP_ERR_INVALID_STATE;
  return mcpwm_set_duty(mcpwm_num, timer_num, gen, (float)(duty_in_us * (double)freq / 1e6 * 100.0));
}

esp_err_t mcpwm_set_duty_type(mcpwm_unit_t mcpwm_num, mcpwm_timer_t timer_num, mcpwm_generator_t gen,
                              mcpwm_duty_type_t duty_type) {
  if (!valid(mcpwm_num, timer_num, gen)) return badArg();
  uint32_t freq;
  bool running;
  Gen g;
  {
    std::lock_guard<std::mutex> l(lock);
    Timer &t = timers[mcpwm_num][timer_num];
    t.gen[gen].type = duty_type;
    freq = t.freq;
    running = t.running;
    g = t.gen[gen];
  }
  send(freq, running, g);
  return ESP_OK;
}

float mcpwm_get_duty(mcpwm_unit_t mcpwm_num, mcpwm_timer_t timer_num, mcpwm_generator_t gen) {
  if (!valid(mcpwm_num, timer_num, gen)) return 0;
  std::lock_guard<std::mutex> l(lock);
  return timers[mcpwm_num][timer_num].gen[gen].duty;
}

esp_err_t mcpwm_set_signal_high(mcpwm_unit_t mcpwm_num, mcpwm_timer_t timer_num, mcpwm_generator_t gen) {
  return mcpwm_set_duty_type(mcpwm_num, timer_num, gen, MCPWM_DUTY_MODE_FORCE_HIGH);
}

esp_err_t mcpwm_set_signal_low(mcpwm_unit_t mcpwm_num, mcpwm_timer_t timer_num, mcpwm_generator_t gen) {
  return mcpwm_set_duty_type(mcpwm_num, timer_num, gen, MCPWM_DUTY_MODE_FORCE_LOW);
}

esp_err_t mcpwm_start(mcpwm_unit_t mcpwm_num, mcpwm_timer_t timer_num) {
  if (!valid(mcpwm_num, timer_num)) return badArg();
  {
    std::lock_guard<std::mutex> g(lock);
    timers[mcpwm_num][timer_num].running = true;
  }
  sendTimer(mcpwm_num, timer_num);
  return ESP_OK;
}

esp_err_t mcpwm_stop(mcpwm_unit_t mcpwm_num, mcpwm_timer_t timer_num) {
  if (!valid(mcpwm_num, timer_num)) return badArg();
  {
    std::lock_guard<std::mutex> g(lock);
    timers[mcpwm_num][timer_num].running = false;
  }
  sendTimer(mcpwm_num, timer_num);
  return ESP_OK;
}

}  // extern "C"
