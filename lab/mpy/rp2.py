# rp2 for Vizio Lab's Pico 2: the unix port has no PIO, so the names exist
# (imports and isinstance checks work) and anything that would use PIO says so.
_MSG = "PIO is not emulated by Vizio Lab"


class PIOASMEmit:
    def __init__(self, *args, **kwargs):
        raise NotImplementedError(_MSG)


def asm_pio(*args, **kwargs):
    def deco(f):
        raise NotImplementedError(_MSG)
    return deco


class PIO:
    IN_LOW = 0
    IN_HIGH = 1
    OUT_LOW = 2
    OUT_HIGH = 3
    SHIFT_LEFT = 0
    SHIFT_RIGHT = 1
    IRQ_SM0 = 256
    IRQ_SM1 = 512
    IRQ_SM2 = 1024
    IRQ_SM3 = 2048

    def __init__(self, *args, **kwargs):
        raise NotImplementedError(_MSG)


class StateMachine:
    def __init__(self, *args, **kwargs):
        raise NotImplementedError(_MSG)


class DMA:
    def __init__(self, *args, **kwargs):
        raise NotImplementedError("DMA is not emulated by Vizio Lab")


def bootsel_button():
    return 0
