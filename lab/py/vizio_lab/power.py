"""The board's power rails over the bridge (power.list).

Volts come from the catalog's figure for the part (a battery's from a made-up
discharge curve against its charge knob); amps are the power budget's typical
load. Simulated, never measured.
"""

from __future__ import annotations

from dataclasses import dataclass

from . import bridge


@dataclass(frozen=True)
class Rail:
    part_id: str
    name: str
    volts: float
    amps: float
    charge: float | None  # percent, batteries only
    board: bool = False  # on one of the board's own supply pins (VIN, 5V)


def rails() -> list[Rail]:
    return [Rail(r.get("partId", ""), r.get("name", ""), float(r["volts"]), float(r.get("amps", 0)),
                 None if r.get("charge") is None else float(r["charge"]), bool(r.get("board", False)))
            for r in bridge.call("power.list").get("rails", [])]


def supply_rail(rs: list[Rail] | None = None) -> Rail | None:
    """The rail that feeds the board: the first one marked `board` that is not a
    battery. When no rail carries the flag (or only batteries do), the first
    non-battery one between 4.5 and 5.5 V."""
    rs = rails() if rs is None else rs
    flagged = next((r for r in rs if r.board and r.charge is None), None)
    if flagged is not None:
        return flagged
    for r in rs:
        if 4.5 <= r.volts <= 5.5:
            return r
    return None


def battery_rail(rs: list[Rail] | None = None) -> Rail | None:
    """The battery on the board's supply pins if there is one, else the first battery."""
    rs = rails() if rs is None else rs
    batts = [r for r in rs if r.charge is not None]
    return next((r for r in batts if r.board), batts[0] if batts else None)
