# vizio-lab (Python side)

What a maker's Python sees inside the Vizio Lab container. Everything talks to
the companion's board over one Unix socket.

- `vizio_lab/bridge.py`: the socket client (newline-delimited JSON, one shared
  thread-safe connection, errors raised as `OSError`, `FileNotFoundError`,
  `ValueError`, `RuntimeError`).
- `vizio_lab/gpio.py`: the RPi.GPIO API; `RPi/GPIO.py` and `Hobot/GPIO.py` re-export it.
- `vizio_lab/i2c.py`: `SMBus`; `smbus2.py` and `smbus.py` re-export it.
- `vizio_lab/gpiozero_factory.py`: gpiozero pin factory `vizio` (select it with
  `GPIOZERO_PIN_FACTORY=vizio`); imports gpiozero only when gpiozero asks for it.
- `bin/i2cdetect`: `i2cdetect -y <bus>` and `-l`; the Dockerfile copies it to `/usr/local/bin/`.

Environment: `VIZIO_BOARD_SOCK` is the socket path (default `/run/vizio/board.sock`).

## Tests

pytest against a fake bridge server (`tests/conftest.py`); no companion needed.

```
cd lab/py
python3 -m venv .venv
.venv/bin/pip install -e . gpiozero pytest
.venv/bin/pytest
```
