"""An smbus2-style SMBus over the board bridge (smbus2.py and smbus.py re-export it).

Errors come from the bridge, as the real kernel would give them: a missing bus
is FileNotFoundError, a missing device is OSError [Errno 121].
"""

from __future__ import annotations

from . import bridge


class i2c_msg:  # noqa: N801 (smbus2's name)
    """Placeholder so `from smbus2 import i2c_msg` works; i2c_rdwr is not modelled."""

    @staticmethod
    def read(address, length):
        return ("read", address, length)

    @staticmethod
    def write(address, buf):
        return ("write", address, list(buf))


class SMBus:
    def __init__(self, bus=None, force=False):
        self.bus: int | None = None
        self.fd = None
        self.funcs = 0
        self.address = None
        self.force = force
        if bus is not None:
            self.open(bus)

    # -- opening
    def open(self, bus) -> None:
        if isinstance(bus, str):  # smbus2 accepts "/dev/i2c-1"
            bus = int(bus.rsplit("-", 1)[-1])
        bus = int(bus)
        # Probe with a scan: the bridge raises FileNotFoundError for a bus the
        # board lacks, which is what open("/dev/i2c-N") would do.
        bridge.call("i2c.scan", bus=bus)
        self.bus = bus
        self.fd = bus  # truthy-enough marker for code that checks it

    def close(self) -> None:
        self.bus = None
        self.fd = None

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()
        return False

    def _bus(self) -> int:
        if self.bus is None:
            raise ValueError("I2C bus is not open")
        return self.bus

    def _write(self, addr, data) -> None:
        bridge.call("i2c.write", bus=self._bus(), addr=int(addr),
                    bytes=[int(b) & 0xFF for b in data])

    def _read(self, addr, reg, n) -> list[int]:
        reply = bridge.call("i2c.read", bus=self._bus(), addr=int(addr), reg=reg, n=n)
        return [int(b) & 0xFF for b in reply["bytes"]]

    # -- byte
    def write_byte(self, i2c_addr, value, force=None) -> None:
        self._write(i2c_addr, [value])

    def read_byte(self, i2c_addr, force=None) -> int:
        return self._read(i2c_addr, None, 1)[0]

    def write_byte_data(self, i2c_addr, register, value, force=None) -> None:
        self._write(i2c_addr, [register, value])

    def read_byte_data(self, i2c_addr, register, force=None) -> int:
        return self._read(i2c_addr, int(register) & 0xFF, 1)[0]

    # -- word: SMBus words are little-endian (low byte first)
    def write_word_data(self, i2c_addr, register, value, force=None) -> None:
        self._write(i2c_addr, [register, value & 0xFF, (value >> 8) & 0xFF])

    def read_word_data(self, i2c_addr, register, force=None) -> int:
        lo, hi = self._read(i2c_addr, int(register) & 0xFF, 2)
        return lo | (hi << 8)

    # -- block
    def write_i2c_block_data(self, i2c_addr, register, data, force=None) -> None:
        data = list(data)
        if len(data) > 32:
            raise ValueError("Data length cannot exceed 32 bytes")
        self._write(i2c_addr, [register, *data])

    def read_i2c_block_data(self, i2c_addr, register, length, force=None) -> list[int]:
        if length > 32:
            raise ValueError("Desired block length over 32 bytes")
        return self._read(i2c_addr, int(register) & 0xFF, length)

    def i2c_rdwr(self, *i2c_msgs):
        raise NotImplementedError("i2c_rdwr is not available in Vizio Lab; use the byte, word and block calls")
