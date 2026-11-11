# dht for Vizio Lab's Pico 2: DHT22(pin) .measure() .temperature() .humidity(),
# the shape of MicroPython's own dht module, but the lab drives no one-wire
# timing (the sensor's answer is 40 bits timed in microseconds, which the
# board bridge does not carry), so measure() says so and raises.
# Use the browser console's real MicroPython for the DHT22.


class DHT22:
    def __init__(self, pin):
        self._pin = pin

    def measure(self):
        raise OSError("Vizio Lab does not drive the DHT22's one-wire timing; use the console's Scripted or real MicroPython shell for it")

    def temperature(self):
        return 0.0

    def humidity(self):
        return 0.0
