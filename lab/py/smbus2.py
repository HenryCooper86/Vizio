"""smbus2 on Vizio Lab's board (see vizio_lab.i2c)."""
from vizio_lab.i2c import SMBus, i2c_msg  # noqa: F401

__all__ = ["SMBus", "i2c_msg"]
