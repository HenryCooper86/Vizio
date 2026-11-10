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


def rails() -> list[Rail]:
    return [Rail(r.get("partId", ""), r.get("name", ""), float(r["volts"]), float(r.get("amps", 0)),
                 None if r.get("charge") is None else float(r["charge"]))
            for r in bridge.call("power.list").get("rails", [])]


def supply_rail(rs: list[Rail] | None = None) -> Rail | None:
    """The rail that feeds a 5 V board: the first one between 4.5 and 5.5 V."""
    for r in (rails() if rs is None else rs):
        if 4.5 <= r.volts <= 5.5:
            return r
    return None


def battery_rail(rs: list[Rail] | None = None) -> Rail | None:
    for r in (rails() if rs is None else rs):
        if r.charge is not None:
            return r
    return None
