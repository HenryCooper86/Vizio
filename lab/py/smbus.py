"""smbus (python3-smbus) on Vizio Lab's board: same calls as smbus2."""
from vizio_lab.i2c import SMBus  # noqa: F401

__all__ = ["SMBus"]
