// Vizio Lab test: more of the arduino-esp32 API in one sketch: an interrupt
// with a critical section, LEDC and analogWrite, the ADC, a FreeRTOS task
// with a semaphore and a queue, Preferences, Serial2 (Serial1 on a C3) on a wired part, ESP,
// String and map/constrain/min, ESP_LOGI, and an input-only pin's error.
#include <Preferences.h>

const int BUTTON_PIN = 4;
// The ESP32-C3 has GPIO0-21 (12-17 are its flash's), two UARTs and no Serial2.
#if CONFIG_IDF_TARGET_ESP32C3
const int LED_PIN = 3;
const int MOTOR_PIN = 2;
const int MODEM_UART = 1, MODEM_RX = 6, MODEM_TX = 7;
#else
const int LED_PIN = 13;
const int MOTOR_PIN = 12;
const int MODEM_UART = 2, MODEM_RX = 16, MODEM_TX = 17;
#endif

volatile int presses = 0;
portMUX_TYPE mux = portMUX_INITIALIZER_UNLOCKED;

void IRAM_ATTR onPress() {
  portENTER_CRITICAL_ISR(&mux);
  presses++;
  portEXIT_CRITICAL_ISR(&mux);
}

hw_timer_t *ticker = NULL;
volatile int ticks = 0;

void ARDUINO_ISR_ATTR onTick() { ticks++; }

SemaphoreHandle_t done;
QueueHandle_t queue;

void work(void *arg) {
  int answer = 42;
  xQueueSend(queue, &answer, portMAX_DELAY);
  xSemaphoreGive(done);
  vTaskDelete(NULL);
}

Preferences prefs;
HardwareSerial modem(MODEM_UART);

void setup() {
  Serial.begin(115200);
  pinMode(BUTTON_PIN, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(BUTTON_PIN), onPress, FALLING);

  ledcAttach(LED_PIN, 5000, 8);
  ledcWrite(LED_PIN, 128);
  analogWrite(MOTOR_PIN, 255);

  uint16_t raw = analogRead(A0);
  uint32_t mv = analogReadMilliVolts(A0);
  Serial.printf("adc: raw=%u mv=%u\n", raw, mv);

  done = xSemaphoreCreateBinary();
  queue = xQueueCreate(4, sizeof(int));
  xTaskCreatePinnedToCore(work, "work", 4096, NULL, 1, NULL, 0);
  int got = 0;
  if (xSemaphoreTake(done, pdMS_TO_TICKS(1000)) == pdTRUE && xQueueReceive(queue, &got, 0) == pdTRUE)
    Serial.printf("task: %d\n", got);

  prefs.begin("lab");
  unsigned boots = prefs.getUInt("boots", 0) + 1;
  prefs.putUInt("boots", boots);
  prefs.end();
  Serial.printf("boots: %u\n", boots);

  modem.begin(9600, SERIAL_8N1, MODEM_RX, MODEM_TX);
#if CONFIG_IDF_TARGET_ESP32C3
  HardwareSerial none(2);
  none.begin(9600);  // no UART2 on this chip: the core logs an error and goes on
#endif
  modem.print("AT");

  Serial.printf("chip: %s, %d cores\n", ESP.getChipModel(), ESP.getChipCores());
  Serial.println(String("map: ") + map(512, 0, 1023, 0, 255) + ", constrain: " + constrain(300, 0, 255) +
                 ", min: " + min(3, 7u));
  ESP_LOGI("api", "hidden at the default Core Debug Level");

  ticker = timerBegin(1000000);
  timerAttachInterrupt(ticker, onTick);
  timerAlarm(ticker, 100000, true, 0);  // every 100 ms
#if CONFIG_IDF_TARGET_ESP32
  pinMode(34, OUTPUT);  // input-only: the core logs an error and goes on
#endif
}

void loop() {
  static unsigned long last = 0;
  if (millis() - last >= 300) {
    last = millis();
    int n;
    portENTER_CRITICAL(&mux);
    n = presses;
    portEXIT_CRITICAL(&mux);
    Serial.printf("presses: %d\n", n);
    Serial.printf("ticks: %d\n", ticks);
  }
  while (modem.available()) Serial.printf("modem: %c\n", modem.read());
  delay(10);
}
