# neopixel for Vizio Lab's Pico 2: the strip keeps its pixels in a buffer, as
# the real module does, but drives nothing: the lab has no WS2812 timing
# (it would need PIO or bit-banging at 800 kHz). write() says so once.
_said = False


class NeoPixel:
    ORDER = (1, 0, 2, 3)

    def __init__(self, pin, n, bpp=3, timing=1):
        self.pin = pin
        self.n = n
        self.bpp = bpp
        self._px = [(0,) * bpp for _ in range(n)]

    def __len__(self):
        return self.n

    def __setitem__(self, i, v):
        if len(v) != self.bpp:
            raise ValueError("wrong number of components")
        self._px[i] = tuple(int(c) & 0xFF for c in v)

    def __getitem__(self, i):
        return self._px[i]

    def fill(self, v):
        for i in range(self.n):
            self[i] = v

    def write(self):
        global _said
        if not _said:
            _said = True
            print("neopixel: Vizio Lab does not drive WS2812 LEDs (write() keeps the colours and does nothing else)")
