"""py-spidev's SpiDev over the board bridge's `spi.transfer` (R209; spidev.py re-exports it).

`/dev/spidev<bus>.<device>` is the board's hardware SPI port with a chip enable:
on the Raspberry Pi 5 and Pi 4, SPI0 (bus 0), its SCLK on BCM 11 and MOSI on
BCM 10, CE0 on BCM 8 and CE1 on BCM 7. The pins are the board defs' (`spi-sck`
and `spi-mosi` on header pins 23 and 19, GPIO11 and GPIO10) and the Raspberry Pi
SPI page's SPI0 table, https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/computers/raspberry-pi/spi-bus-on-raspberry-pi.adoc
("CE0 | 24 | GPIO08 | SPI0_CE0_N", "CE1 | 26 | GPIO07 | SPI0_CE1_N"; the same page
shows `/dev/spidev0.0` for SPI0). The RDK boards' documents name the SPI pins but
give no bus number for them (their SPI page's `/dev/spidev0.0 /dev/spidev0.1` is
an example listing, the same on the X3 with one chip select as on the S100 with
two), so there `open()` raises the FileNotFoundError a missing node gives.

Like the real driver, the chip enable goes low (high with `cshigh`) around each
transfer, held across the 8192-byte pieces the bridge takes, and is left alone
with `no_cs`. The bridge's port is mode 0, 8 bits, MSB first: in another mode
the chip enable still moves but the bytes reach no device and what comes back is
zeros, as the browser's own shim does.
"""

from __future__ import annotations

import errno as _errno

from . import bridge

# Bytes the bridge takes in one spi.transfer (lab/src/bridge.ts SPI_CHUNK).
CHUNK = 8192

# board type -> bus -> (SCLK, MOSI, (CE0, CE1)) in BCM numbers.
PORTS = {
    "raspberry-pi-5": {0: (11, 10, (8, 7))},
    "raspberry-pi-4": {0: (11, 10, (8, 7))},
}

_MODE_BITS = 0x03  # CPHA | CPOL


def _not_found(bus, device) -> FileNotFoundError:
    return FileNotFoundError(_errno.ENOENT, "No such file or directory", f"/dev/spidev{bus}.{device}")


def _ints(data) -> list[int]:
    try:
        return [int(b) & 0xFF for b in data]
    except TypeError:
        raise TypeError("Argument must be a list of integers") from None


class SpiDev:
    def __init__(self, bus=None, device=None):
        self._bus = None
        self._device = None
        self._port = None
        self._cpol_cpha = 0
        self._cshigh = False
        self._no_cs = False
        self._lsbfirst = False
        self._loop = False
        self._threewire = False
        self._bits = 8
        self.max_speed_hz = 0
        if bus is not None or device is not None:
            self.open(bus, device)

    # -- opening
    def open(self, bus, device) -> None:
        bus, device = int(bus), int(device)
        board = bridge.call("hello").get("board")
        port = PORTS.get(board, {}).get(bus)
        if port is None or device not in (0, 1):
            raise _not_found(bus, device)
        self._bus, self._device, self._port = bus, device, port

    def close(self) -> None:
        self._bus = self._device = self._port = None

    def fileno(self) -> int:
        return 3 if self._port else -1

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()
        return False

    # -- attributes
    @property
    def mode(self) -> int:
        return self._cpol_cpha

    @mode.setter
    def mode(self, value) -> None:
        value = int(value)
        if value & ~_MODE_BITS:
            raise TypeError("The mode attribute must be an integer in the range 0..3")
        self._cpol_cpha = value

    @property
    def bits_per_word(self) -> int:
        return self._bits

    @bits_per_word.setter
    def bits_per_word(self, value) -> None:
        value = int(value)
        if value < 8 or value > 16:
            raise TypeError("invalid bits_per_word (8 to 16)")
        self._bits = value

    @property
    def lsbfirst(self) -> bool:
        return self._lsbfirst

    @lsbfirst.setter
    def lsbfirst(self, value) -> None:
        self._lsbfirst = bool(value)

    @property
    def cshigh(self) -> bool:
        return self._cshigh

    @cshigh.setter
    def cshigh(self, value) -> None:
        self._cshigh = bool(value)

    @property
    def no_cs(self) -> bool:
        return self._no_cs

    @no_cs.setter
    def no_cs(self, value) -> None:
        self._no_cs = bool(value)

    @property
    def loop(self) -> bool:
        return self._loop

    @loop.setter
    def loop(self, value) -> None:
        self._loop = bool(value)

    @property
    def threewire(self) -> bool:
        return self._threewire

    @threewire.setter
    def threewire(self, value) -> None:
        self._threewire = bool(value)

    # -- transfers
    def _need_open(self):
        if self._port is None:
            raise OSError(_errno.EBADF, "Bad file descriptor")
        return self._port

    def _sends_bytes(self) -> bool:
        # what the bridge's port can do: mode 0, MSB first, 8-bit words
        return (self._cpol_cpha == 0 and not self._lsbfirst and self._bits == 8
                and not self._loop and not self._threewire)

    def _ce(self, level: int) -> None:
        if self._no_cs:
            return
        ces = self._need_open()[2]
        bridge.call("gpio.write", pin=ces[self._device], numbering="bcm", level=level)

    def _send(self, data: list[int], read: bool, speed_hz: int = 0) -> list[int]:
        sck, mosi, _ = self._need_open()
        hz = int(speed_hz) if speed_hz else int(self.max_speed_hz or 0)
        if not data:
            return []
        out: list[int] = []
        # Chip enable low (high with cshigh) from before the first piece to after the last.
        self._ce(1 if self._cshigh else 0)
        try:
            for i in range(0, len(data), CHUNK):
                piece = data[i:i + CHUNK]
                if not self._sends_bytes():
                    out.extend([0] * len(piece))
                    continue
                fields = {"sck": sck, "mosi": mosi, "numbering": "bcm", "bytes": piece}
                if hz > 0:
                    # the port's clock rate: a WS2812B strip on MOSI is read by timing (lab/src/ws2812Spi.ts)
                    fields["hz"] = hz
                if read:
                    out.extend(int(b) & 0xFF for b in bridge.call("spi.transfer", **fields)["bytes"])
                else:
                    bridge.call("spi.transfer", read=False, **fields)
        finally:
            self._ce(0 if self._cshigh else 1)
        return out

    def xfer(self, values, speed_hz=0, delay_usecs=0, bits_per_word=0) -> list[int]:
        return self._send(_ints(values), True, speed_hz)

    xfer2 = xfer
    xfer3 = xfer

    def writebytes(self, values) -> None:
        self._send(_ints(values), False)

    writebytes2 = writebytes

    def readbytes(self, length) -> list[int]:
        length = int(length)
        if length < 0:
            raise ValueError("Length must be positive")
        return self._send([0] * length, True)
