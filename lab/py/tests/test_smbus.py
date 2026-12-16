import errno
import importlib

import pytest

from conftest import BridgeError

MODS = ["smbus2", "smbus"]


@pytest.fixture(params=MODS)
def SMBus(request, fake):
    return importlib.import_module(request.param).SMBus


def test_open_probes_the_bus(SMBus, fake):
    with SMBus(1) as b:
        assert b.bus == 1
    assert fake.requests == [{"op": "i2c.scan", "bus": 1}]


def test_open_by_path_and_late_open(SMBus, fake):
    b = SMBus()
    b.open("/dev/i2c-1")
    assert b.bus == 1
    b.close()
    with pytest.raises(ValueError, match="not open"):
        b.read_byte(0x3C)


def test_missing_bus_is_file_not_found(SMBus, fake):
    with pytest.raises(FileNotFoundError) as e:
        SMBus(5)
    assert e.value.errno == errno.ENOENT
    assert str(e.value) == "[Errno 2] No such file or directory: '/dev/i2c-5'"


def test_no_device_is_errno_121(SMBus, fake):
    b = SMBus(1)
    for call in (lambda: b.read_byte_data(0x10, 0), lambda: b.write_byte_data(0x10, 0, 1),
                 lambda: b.read_i2c_block_data(0x10, 0, 2)):
        with pytest.raises(OSError) as e:
            call()
        assert e.value.errno == 121
        assert str(e.value) == "[Errno 121] Remote I/O error"


def test_byte_calls(SMBus, fake):
    fake.i2c_mem[(0x68, 0x75)] = [0x68]
    fake.i2c_mem[(0x68, None)] = [0x42]
    b = SMBus(1)
    b.write_byte(0x68, 0x6B)
    b.write_byte_data(0x68, 0x6B, 0)
    assert b.read_byte_data(0x68, 0x75) == 0x68
    assert b.read_byte(0x68) == 0x42
    assert fake.requests[1:] == [
        {"op": "i2c.write", "bus": 1, "addr": 0x68, "bytes": [0x6B]},
        {"op": "i2c.write", "bus": 1, "addr": 0x68, "bytes": [0x6B, 0]},
        {"op": "i2c.read", "bus": 1, "addr": 0x68, "reg": 0x75, "n": 1},
        {"op": "i2c.read", "bus": 1, "addr": 0x68, "reg": None, "n": 1},
    ]


def test_words_are_little_endian(SMBus, fake):
    fake.i2c_mem[(0x68, 0x3B)] = [0x34, 0x12]
    b = SMBus(1)
    assert b.read_word_data(0x68, 0x3B) == 0x1234
    b.write_word_data(0x68, 0x10, 0xABCD)
    assert fake.of("i2c.write")[-1]["bytes"] == [0x10, 0xCD, 0xAB]
    assert fake.of("i2c.read")[-1]["n"] == 2


def test_blocks(SMBus, fake):
    fake.i2c_mem[(0x68, 0x3B)] = [1, 2, 3, 4, 5, 6]
    b = SMBus(1)
    assert b.read_i2c_block_data(0x68, 0x3B, 6) == [1, 2, 3, 4, 5, 6]
    b.write_i2c_block_data(0x3C, 0x40, [9, 8, 7])
    assert fake.of("i2c.write")[-1] == {"op": "i2c.write", "bus": 1, "addr": 0x3C, "bytes": [0x40, 9, 8, 7]}
    with pytest.raises(ValueError):
        b.read_i2c_block_data(0x68, 0, 33)
    with pytest.raises(ValueError):
        b.write_i2c_block_data(0x68, 0, [0] * 33)


def test_i2c_rdwr_writes_then_reads(SMBus, fake):
    from smbus2 import i2c_msg
    fake.i2c_mem[(0x68, None)] = [7, 8]
    b = SMBus(1)
    msg = i2c_msg.read(0x68, 2)
    b.i2c_rdwr(i2c_msg.write(0x68, [0x75]), msg)
    assert list(msg) == [7, 8] and bytes(msg) == b"\x07\x08"
    assert fake.of("i2c.write")[-1] == {"op": "i2c.write", "bus": 1, "addr": 0x68, "bytes": [0x75]}
    assert fake.of("i2c.read")[-1] == {"op": "i2c.read", "bus": 1, "addr": 0x68, "reg": None, "n": 2}


def test_i2c_rdwr_missing_device(SMBus, fake):
    from smbus2 import i2c_msg
    with pytest.raises(OSError) as e:
        SMBus(1).i2c_rdwr(i2c_msg.write(0x50, [1]))
    assert e.value.errno == 121
