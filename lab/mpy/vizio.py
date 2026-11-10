# Vizio's helper functions for the wired devices. Real MicroPython over the
# machine module: on a real Pico 2 they talk to the parts themselves. In
# Vizio Lab, the wired devices answer through the board bridge.
import time
import struct
from machine import Pin, I2C, time_pulse_us

def distance_cm(trig, echo):
    # HC-SR04: a 10 us pulse on Trig, then the Echo pulse's width / 58 is the distance in cm
    if not isinstance(trig, Pin):
        trig = Pin(trig)
    if not isinstance(echo, Pin):
        echo = Pin(echo)
    trig.init(Pin.OUT)
    echo.init(Pin.IN)
    trig.low()
    time.sleep_us(2)
    trig.high()
    time.sleep_us(10)
    trig.low()
    us = time_pulse_us(echo, 1, 30000)
    if us <= 0:
        return None
    return round(us / 58, 1)


def _imu_read(i2c, reg, scale, digits):
    # MPU-6050 at 0x68: wake it (PWR_MGMT_1 = 0), then read three big-endian 16-bit values
    i2c.writeto_mem(0x68, 0x6B, b"\x00")
    x, y, z = struct.unpack(">hhh", i2c.readfrom_mem(0x68, reg, 6))
    return [round(x / scale, digits), round(y / scale, digits), round(z / scale, digits)]


def imu_accel(i2c):
    # ACCEL_XOUT_H.. (0x3B); at +/-2 g, 16384 counts is 1 g
    return _imu_read(i2c, 0x3B, 16384, 3)


def imu_gyro(i2c):
    # GYRO_XOUT_H.. (0x43); at +/-250 deg/s, 131 counts is 1 deg/s
    return _imu_read(i2c, 0x43, 131, 2)


def lidar_points(uart_rx_gp, n=12):
    # LD19: [angle in degrees, distance in mm] for the next n points it sends
    from machine import UART
    # Pico UART RX pins: UART0 on GP1, 13, 17; UART1 on GP5, 9
    uart_id = 0 if uart_rx_gp in (1, 13, 17) else 1
    uart = UART(uart_id, baudrate=230400, rx=Pin(uart_rx_gp), timeout=200)
    points = []
    skipped = 0
    while len(points) < n and skipped < 2000:
        # 47-byte frames: 0x54 header, 0x2C length, then 12 points
        b = uart.read(1)
        if not b or b[0] != 0x54:
            skipped += 1
            continue
        b = uart.read(1)
        if not b or b[0] != 0x2C:
            skipped += 1
            continue
        rest = uart.read(45)
        if rest is None or len(rest) < 45:
            skipped += 1
            continue
        frame = b"\x54\x2c" + rest
        start = (frame[4] | frame[5] << 8) / 100
        end = (frame[42] | frame[43] << 8) / 100
        if end < start:
            end += 360
        step = (end - start) / 11
        for i in range(12):
            mm = frame[6 + i * 3] | frame[7 + i * 3] << 8
            points.append([round((start + step * i) % 360, 1), mm])
    return points[:n]


def oled_text(i2c, *lines):
    # SSD1306 at 0x3C: up to 4 lines of 16 characters
    lines = [str(t) for t in lines[:4]]
    import ssd1306  # from the MicroPython drivers: copy ssd1306.py to the board
    oled = ssd1306.SSD1306_I2C(128, 64, i2c)
    oled.fill(0)
    for row, text in enumerate(lines):
        oled.text(text, 0, row * 16)
    oled.show()
