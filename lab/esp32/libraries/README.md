# Libraries for vizio:esp32

Empty on purpose: Wire, SPI, WiFi and Preferences are part of the core here
(`cores/vizio`), and other libraries install as usual:

```
arduino-cli lib install "Adafruit SSD1306"
```

A library declaring `architectures=esp32` (or `*`) builds against this core.
Checked against it (Vizio Lab's ESP32 core 1.0.0, both boards):

| Library | Version | Result |
| --- | --- | --- |
| Adafruit SSD1306, Adafruit GFX Library, Adafruit BusIO | 2.5.17, 1.13.0, 1.17.4 | builds and runs (I2C); `lab/esp32/test/run.sh` checks it |
| ESP32Servo | 3.2.1 | builds and runs (LEDC on the ESP32, MCPWM on the ESP32-S3) |
| MPU6050 (Electronic Cats) | 1.4.5 | builds and runs (I2C) |
| NewPing | 1.9.7 | builds |

What doesn't build, and says why: a library that needs a peripheral the lab
doesn't emulate, through a header such as `driver/rmt.h` (WS2812 / NeoPixel
over RMT), `esp_wifi.h`, `BluetoothSerial.h` or `esp_camera.h`; the build stops
with "not emulated by Vizio Lab: ...". SPI compiles but sends nothing (no part
in Vizio's catalog talks SPI). A library that writes the GPIO registers itself
(fast bit-banging) compiles, but its writes don't reach the pins.
