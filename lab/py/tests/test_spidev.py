import pytest

import spidev
from vizio_lab.spi import CHUNK

from conftest import BridgeError


def writes(fake):
    return [(r["op"], r.get("pin"), r.get("level"), len(r["bytes"]) if "bytes" in r else None)
            for r in fake.requests if r["op"] in ("gpio.write", "spi.transfer")]


@pytest.fixture
def spi(fake):
    fake.on("spi.transfer", lambda r: {"bytes": [(b + 1) & 0xFF for b in r["bytes"]]} if r.get("read") is not False else {})
    s = spidev.SpiDev()
    s.open(0, 0)
    return s


def test_open_and_close(fake):
    s = spidev.SpiDev(0, 1)
    s.close()
    with pytest.raises(OSError):
        s.writebytes([1])


def test_missing_nodes_are_file_not_found(fake):
    for bus, dev in ((1, 0), (0, 2), (2, 0)):
        with pytest.raises(FileNotFoundError) as e:
            spidev.SpiDev().open(bus, dev)
        assert str(e.value) == f"[Errno 2] No such file or directory: '/dev/spidev{bus}.{dev}'"


def test_rdk_boards_have_no_documented_bus(fake):
    fake.on("hello", lambda r: {"board": "rdk-x5"})
    with pytest.raises(FileNotFoundError):
        spidev.SpiDev().open(0, 0)


def test_write_holds_ce0_low_around_the_transfer(fake, spi):
    spi.writebytes2([1, 2, 3])
    assert writes(fake) == [("gpio.write", 8, 0, None), ("spi.transfer", None, None, 3), ("gpio.write", 8, 1, None)]
    t = fake.of("spi.transfer")[0]
    assert t == {"op": "spi.transfer", "sck": 11, "mosi": 10, "numbering": "bcm", "bytes": [1, 2, 3], "read": False}


def test_ce1(fake):
    s = spidev.SpiDev(0, 1)
    s.writebytes([9])
    assert [r["pin"] for r in fake.of("gpio.write")] == [7, 7]


def test_xfer_returns_what_the_device_clocked_back(fake, spi):
    assert spi.xfer([1, 2]) == [2, 3]
    assert spi.xfer2([255]) == [0]
    assert spi.xfer3(bytes([5])) == [6]
    assert spi.readbytes(2) == [1, 1]
    assert fake.of("spi.transfer")[0].get("read") is None


def test_long_write_is_cut_in_pieces_with_ce_held_low(fake, spi):
    spi.writebytes2(bytes(range(256)) * 80)  # 20480 bytes
    assert writes(fake) == [("gpio.write", 8, 0, None), ("spi.transfer", None, None, CHUNK),
                            ("spi.transfer", None, None, CHUNK), ("spi.transfer", None, None, 20480 - 2 * CHUNK),
                            ("gpio.write", 8, 1, None)]


def test_long_xfer_joins_the_replies(fake, spi):
    assert spi.xfer2([0] * 10000) == [1] * 10000


def test_no_cs_leaves_the_pin_alone(fake, spi):
    spi.no_cs = True
    spi.writebytes([1])
    assert fake.of("gpio.write") == []


def test_cshigh_swaps_the_levels(fake, spi):
    spi.cshigh = True
    spi.writebytes([1])
    assert [r["level"] for r in fake.of("gpio.write")] == [1, 0]


def test_ce_is_released_when_the_transfer_fails(fake, spi):
    def boom(r):
        raise BridgeError("ValueError", "SCK and MOSI are the same pin")
    fake.on("spi.transfer", boom)
    with pytest.raises(ValueError):
        spi.writebytes([1])
    assert [r["level"] for r in fake.of("gpio.write")] == [0, 1]


@pytest.mark.parametrize("attr,value", [("mode", 1), ("lsbfirst", True), ("bits_per_word", 16)])
def test_other_modes_reach_no_device(fake, spi, attr, value):
    setattr(spi, attr, value)
    assert spi.xfer([7, 8]) == [0, 0]
    assert fake.of("spi.transfer") == []
    assert [r["level"] for r in fake.of("gpio.write")] == [0, 1]  # CE still moves


def test_attributes(spi):
    spi.max_speed_hz = 4000000
    assert spi.max_speed_hz == 4000000
    assert (spi.mode, spi.bits_per_word, spi.lsbfirst, spi.no_cs, spi.cshigh) == (0, 8, False, False, False)
    with pytest.raises(TypeError):
        spi.mode = 4
    with pytest.raises(TypeError):
        spi.bits_per_word = 4


def test_context_manager(fake):
    with spidev.SpiDev(0, 0) as s:
        s.writebytes([1])
    assert s.fileno() == -1


def test_max_speed_hz_goes_to_the_bridge_as_hz(fake, spi):
    # a WS2812B strip on MOSI is read by timing, so the bridge needs the clock rate (the starter program sets 2400000)
    spi.writebytes([1])
    assert "hz" not in fake.of("spi.transfer")[0]
    spi.max_speed_hz = 2400000
    spi.xfer2([1, 2])
    spi.writebytes2([3])
    assert [r["hz"] for r in fake.of("spi.transfer")[1:]] == [2400000, 2400000]
    # a speed given to one call wins for that call
    spi.xfer2([4], 1000000)
    assert fake.of("spi.transfer")[-1]["hz"] == 1000000
