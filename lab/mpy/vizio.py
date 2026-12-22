# Vizio's helper functions for the wired devices. Real MicroPython over the
# machine module: on a real Pico 2 they talk to the parts themselves. In
# Vizio Lab, the wired devices answer through the board bridge.
import time
import struct
from machine import Pin, I2C, UART, time_pulse_us
import vizio_board as _b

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


def _imu_read(i2c, reg, scale, digits, addr):
    # MPU-6050 at 0x68 (0x69 with AD0 high): wake it (PWR_MGMT_1 = 0), then read three big-endian 16-bit values
    i2c.writeto_mem(addr, 0x6B, b"\x00")
    x, y, z = struct.unpack(">hhh", i2c.readfrom_mem(addr, reg, 6))
    return [round(x / scale, digits), round(y / scale, digits), round(z / scale, digits)]


def imu_accel(i2c, addr=0x68):
    # ACCEL_XOUT_H.. (0x3B); at +/-2 g, 16384 counts is 1 g
    return _imu_read(i2c, 0x3B, 16384, 3, addr)


def imu_gyro(i2c, addr=0x68):
    # GYRO_XOUT_H.. (0x43); at +/-250 deg/s, 131 counts is 1 deg/s
    return _imu_read(i2c, 0x43, 131, 2, addr)


def climate(i2c):
    # BME280 at 0x77 (0x76 with SDO on GND): read the trimming words, take one forced measurement, then compensate
    addr = 0x77 if 0x77 in i2c.scan() else 0x76
    lo = i2c.readfrom_mem(addr, 0x88, 26)
    hi = i2c.readfrom_mem(addr, 0xE1, 7)
    i2c.writeto_mem(addr, 0xF2, b"\x01")  # humidity x1
    i2c.writeto_mem(addr, 0xF4, b"\x25")  # temperature x1, pressure x1, forced mode
    time.sleep_ms(15)
    raw = i2c.readfrom_mem(addr, 0xF7, 8)
    T1, T2, T3, P1, P2, P3, P4, P5, P6, P7, P8, P9 = struct.unpack('<HhhHhhhhhhhh', lo[:24])
    H1 = lo[25]
    H2 = struct.unpack('<h', hi[0:2])[0]
    H3 = hi[2]
    H4 = (struct.unpack('b', hi[3:4])[0] << 4) | (hi[4] & 0x0F)
    H5 = (struct.unpack('b', hi[5:6])[0] << 4) | (hi[4] >> 4)
    H6 = struct.unpack('b', hi[6:7])[0]
    adc_p = (raw[0] << 12) | (raw[1] << 4) | (raw[2] >> 4)
    adc_t = (raw[3] << 12) | (raw[4] << 4) | (raw[5] >> 4)
    adc_h = (raw[6] << 8) | raw[7]
    # the data sheet's double precision formulas (section 8.1)
    v1 = (adc_t / 16384 - T1 / 1024) * T2
    v2 = (adc_t / 131072 - T1 / 8192) * (adc_t / 131072 - T1 / 8192) * T3
    t_fine = int(v1 + v2)
    celsius = (v1 + v2) / 5120
    v1 = t_fine / 2 - 64000
    v2 = v1 * v1 * P6 / 32768
    v2 = v2 + v1 * P5 * 2
    v2 = v2 / 4 + P4 * 65536
    v1 = (P3 * v1 * v1 / 524288 + P2 * v1) / 524288
    v1 = (1 + v1 / 32768) * P1
    pa = 0
    if v1:
        pa = (1048576 - adc_p - v2 / 4096) * 6250 / v1
        v1 = P9 * pa * pa / 2147483648
        v2 = pa * P8 / 32768
        pa = pa + (v1 + v2 + P7) / 16
    h = t_fine - 76800
    h = (adc_h - (H4 * 64 + H5 / 16384 * h)) * (H2 / 65536 * (1 + H6 / 67108864 * h * (1 + H3 / 67108864 * h)))
    h = h * (1 - H1 * h / 524288)
    h = max(0.0, min(100.0, h))
    return (round(celsius, 1), round(h, 1), round(pa / 100, 1))


def servo_driver(i2c, channel, angle, addr=0x40):
    # a servo on output `channel` of the PCA9685 at `addr` to `angle` degrees: 50 Hz, then the channel's ON/OFF counts
    if channel < 0 or channel > 15 or angle < 0 or angle > 180:
        raise ValueError('channel is 0 to 15 and angle 0 to 180')
    if i2c.readfrom_mem(addr, 0xFE, 1)[0] != 121 or i2c.readfrom_mem(addr, 0x00, 1)[0] & 0x10:
        i2c.writeto_mem(addr, 0x00, bytes([0x30]))  # MODE1: sleep (PRE_SCALE is writable only asleep), auto-increment
        i2c.writeto_mem(addr, 0xFE, bytes([121]))  # PRE_SCALE: round(25 MHz / (4096 x 50 Hz)) - 1
        i2c.writeto_mem(addr, 0x00, bytes([0x20]))  # wake, auto-increment on
        time.sleep_ms(1)  # the oscillator takes up to 500 us to start
    us = 1000 + angle * 1000 / 180  # 1000 to 2000 us is 0 to 180 degrees
    off = int(us * 25 / 122 + 0.5)  # one count is 122 / 25 MHz = 4.88 us
    i2c.writeto_mem(addr, 0x06 + 4 * channel, bytes([0, 0, off & 0xFF, off >> 8]))  # LEDn_ON = 0, LEDn_OFF = off


def range_mm(i2c):
    # VL53L0X at 0x29: start one measurement, wait for it, read the distance in mm (a real sensor needs its library's start-up first)
    i2c.writeto_mem(0x29, 0x00, b'\x01')  # SYSRANGE_START: one measurement
    for _ in range(20):
        if i2c.readfrom_mem(0x29, 0x13, 1)[0] & 0x07:  # RESULT_INTERRUPT_STATUS: a sample is ready
            break
        time.sleep_ms(5)
    else:
        raise OSError('the VL53L0X did not finish a measurement')
    data = i2c.readfrom_mem(0x29, 0x1E, 2)  # RESULT_RANGE_STATUS + 10: the distance in mm, big-endian
    i2c.writeto_mem(0x29, 0x0B, b'\x01')  # SYSTEM_INTERRUPT_CLEAR
    return (data[0] << 8) | data[1]  # 8190 or 8191 means no target


def lux(i2c):
    # BH1750 at 0x23 (0x5C with ADDR at 0.7 x VCC or more): start a continuous measurement, wait for the first result, read it in lux
    addr = 0x23 if 0x23 in i2c.scan() else 0x5C  # ADDR low (or open): 0x23; ADDR at 0.7 x VCC or more: 0x5C
    i2c.writeto(addr, b'\x10')  # continuous H-resolution mode (powers the chip on too)
    time.sleep_ms(180)  # the first result takes up to 180 ms
    data = i2c.readfrom(addr, 2)  # high byte, then low byte
    return round(((data[0] << 8) | data[1]) / 1.2, 1)  # lux = count / 1.2


def rtc_time(i2c):
    # DS3231 at 0x68: read registers 00h-06h (all BCD) and make 'YYYY-MM-DD HH:MM:SS' of them
    d = i2c.readfrom_mem(0x68, 0x00, 7)  # registers 00h-06h, all BCD
    from_bcd = lambda v: (v >> 4) * 10 + (v & 0x0F)
    if d[2] & 0x40:  # 12-hour mode: bit 5 is PM
        hour = from_bcd(d[2] & 0x1F) % 12 + (12 if d[2] & 0x20 else 0)
    else:  # 24-hour mode: bit 5 is the 20-hour bit
        hour = from_bcd(d[2] & 0x3F)
    year = 2000 + from_bcd(d[6]) + (100 if d[5] & 0x80 else 0)  # bit 7 of the month register is the century
    return "%04d-%02d-%02d %02d:%02d:%02d" % (year, from_bcd(d[5] & 0x1F), from_bcd(d[4] & 0x3F), hour, from_bcd(d[1] & 0x7F), from_bcd(d[0] & 0x7F))


def rtc_set(i2c, year, month, day, hour, minute, second):
    # DS3231 at 0x68: write registers 00h-06h in one go, 24-hour mode; the weekday is worked out from the date
    to_bcd = lambda n: ((n // 10) << 4) | (n % 10)
    t = (0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4)
    y = year - (1 if month < 3 else 0)
    weekday = (y + y // 4 - y // 100 + y // 400 + t[month - 1] + day) % 7 + 1  # 1 is Sunday
    regs = [to_bcd(second), to_bcd(minute), to_bcd(hour), weekday, to_bcd(day), to_bcd(month), to_bcd(year - 2000)]  # 24-hour mode
    i2c.writeto_mem(0x68, 0x00, bytes(regs))  # the pointer, then registers 00h-06h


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


def oled_text(i2c, *lines, addr=0x3C):
    # SSD1306 at 0x3C (0x3D on some): up to 4 lines of 16 characters
    lines = [str(t) for t in lines[:4]]
    import ssd1306  # from the MicroPython drivers: copy ssd1306.py to the board
    oled = ssd1306.SSD1306_I2C(128, 64, i2c, addr=addr)
    oled.fill(0)
    for row, text in enumerate(lines):
        oled.text(text, 0, row * 16)
    oled.show()


# -- bus servos, the HC-05, cameras and power: as the page's console offers
# them (src/sim/mpy/shims.ts, VIZIO_PY), over machine.UART and the bridge.

def _sts_packet(id, instr, params=b""):
    # Feetech STS packet: FF FF id len instr params checksum (len = params + 2, checksum = ~sum & 0xFF)
    body = bytes([id, len(params) + 2, instr]) + bytes(params)
    return b"\xff\xff" + body + bytes([(~sum(body)) & 0xFF])


class _BusServo:
    def __init__(self, id, uart):
        self.id = id
        self._uart = uart

    def _ask(self, instr, params=b""):
        import time
        self._uart.write(_sts_packet(self.id, instr, params))
        time.sleep_ms(2)
        r = self._uart.read(64)
        if not r or len(r) < 6 or r[0] != 0xFF or r[1] != 0xFF or r[2] != self.id:
            raise OSError("no servo answered at ID %d" % self.id)
        return r

    def ping(self):
        try:
            self._ask(0x01)
            return True
        except OSError:
            return False

    def position(self):
        # READ 2 bytes from 56 (present position, 0-4095 for one turn)
        r = self._ask(0x02, bytes([56, 2]))
        return r[5] | (r[6] << 8)

    def degrees(self):
        return round(self.position() * 360 / 4096, 1)

    def move(self, pos, speed=0, acc=0):
        # WRITE from 41: acceleration, goal position, goal time (0), goal speed in steps/s (0 = full speed)
        if pos < 0 or pos > 4095:
            raise ValueError("a servo position is 0 to 4095")
        if speed < 0 or speed > 3400:
            raise ValueError("a servo speed is 0 to 3400 steps per second (0 is full speed)")
        self._ask(0x03, bytes([41, acc, pos & 0xFF, pos >> 8, 0, 0, speed & 0xFF, speed >> 8]))


def bus_servo(id, uart=None):
    # The Waveshare Bus Servo Adapter (A), jumper on A, talks at 1000000 baud on UART 0 unless told otherwise.
    from machine import UART
    return _BusServo(id, uart if uart is not None else UART(0, 1000000))


def nmea_position(line):
    # $GPGGA / $GPRMC: the text between $ and * XORed must equal the two hex digits after the *
    line = line.strip()
    if not line.startswith('$') or '*' not in line:
        return None
    body, _, check = line[1:].partition('*')
    x = 0
    for ch in body:
        x ^= ord(ch)
    if '%02X' % x != check.strip().upper():
        return None
    f = body.split(',')
    if f[0].endswith('GGA'):
        ok, at = len(f) > 6 and f[6] not in ('', '0'), 2
    elif f[0].endswith('RMC'):
        ok, at = len(f) > 2 and f[2] == 'A', 3
    else:
        return None
    if not ok or len(f) < at + 4 or not f[at] or not f[at + 2]:
        return None
    # latitude is ddmm.mmmm, longitude dddmm.mmmm; S and W are negative
    lat = int(f[at][:2]) + float(f[at][2:]) / 60
    lon = int(f[at + 2][:3]) + float(f[at + 2][3:]) / 60
    return (-lat if f[at + 1] == 'S' else lat, -lon if f[at + 3] == 'W' else lon)


class _Gps:
    # A NEO-6M: NMEA sentences, one line each, on its TxD at 9600 baud, once a second.
    def __init__(self):
        self._uart = None
        self._pending = b''

    def use(self, uart):
        self._uart = uart

    def _port(self):
        if self._uart is None:
            self._uart = UART(0, 9600)
        return self._uart

    def sentence(self, timeout_ms=2500):
        # the next complete line the module sent, as text; OSError when nothing arrives in time
        u = self._port()
        waited = 0
        while True:
            got = u.read()
            if got:
                self._pending += got
            i = self._pending.find(b'\n')
            if i >= 0:
                line = self._pending[:i].decode().strip()
                self._pending = self._pending[i + 1:]
                if line:
                    return line
                continue
            if waited >= timeout_ms:
                raise OSError('The GPS sent nothing. Check its TxD wire.')
            time.sleep_ms(50)
            waited += 50

    def position(self):
        # (latitude, longitude) in degrees from the first GGA or RMC sentence, or None when it says there is no fix
        for _ in range(6):
            line = self.sentence()
            if line[3:6] in ('GGA', 'RMC'):
                return nmea_position(line)
        return None


gps = _Gps()


class _Bluetooth:
    # An HC-05: 9600 baud in data mode; 38400 baud for AT commands while its EN pin is high.
    def __init__(self):
        self._uart = None
        self._pending = b""

    def use(self, uart):
        self._uart = uart

    def _data(self):
        if self._uart is None:
            from machine import UART
            self._uart = UART(0, 9600)
        return self._uart

    def send(self, text):
        self._data().write(text.encode() + b"\n")

    def lines(self):
        got = self._data().read()
        if got:
            self._pending += got
        out = []
        while True:
            i = self._pending.find(b"\n")
            if i < 0:
                break
            out.append(self._pending[:i].decode().rstrip("\r"))
            self._pending = self._pending[i + 1:]
        return out

    def at(self, cmd, uart=None):
        import time
        from machine import UART
        u = uart if uart is not None else UART(0, 38400)
        u.write(cmd.encode() + b"\r\n")
        time.sleep_ms(2)
        got = u.read()
        if not got:
            raise OSError("The HC-05 did not answer. Raise its EN pin to enter AT mode.")
        return [l for l in got.decode().replace("\r", "").split("\n") if l]


bluetooth = _Bluetooth()


def _num(x):
    return str(int(x)) if x == int(x) else str(x)


class _Camera:
    def capture(self, camera=0):
        # The scene the camera model describes; the object's size as src/sim/scene.ts's objectRadius has it.
        cams = _b.camera_list()
        if not cams:
            raise OSError("No camera is wired to this board.")
        f = _b.camera_frame(camera)
        cm = f["distanceCm"]
        r = min(0.45, max(0.02, 6.3 / max(1, 42 if cm is None else cm)))
        at = "" if cm is None else " at %s cm" % _num(cm)
        print("%d\u00d7%d frame %d: object %d px wide%s, light %s %%" % (
            f["width"], f["height"], f["counter"], round(2 * r * f["height"]), at, _num(f["light"])))


camera = _Camera()


def battery():
    # (volts, charge %) of the battery the board's power parts list: the one on
    # the board's own supply pins first
    batts = [r for r in _b.power_list() if r.get("charge") is not None]
    for r in batts:
        if r.get("board"):
            return (r["volts"], r["charge"])
    if batts:
        return (batts[0]["volts"], batts[0]["charge"])
    raise OSError("No battery is listed for this board.")


def rail(name=None):
    # the volts of a power part: by (part of) its name, else the board's own
    # supply (a rail marked `board` that is not a battery), else the first that is not a battery
    rails = _b.power_list()
    if name is None:
        for r in rails:
            if r.get("board") and r.get("charge") is None:
                return r["volts"]
    for r in rails:
        if name is None:
            if r.get("charge") is None:
                return r["volts"]
        elif name.lower() in str(r.get("name", "")).lower():
            return r["volts"]
    if name is None and rails:
        return rails[0]["volts"]
    raise OSError("No power part is listed for this board." if name is None else 'No power part named "%s" is listed for this board.' % name)
