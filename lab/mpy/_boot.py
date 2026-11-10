# What a Pico does at power-up, for Vizio Lab: float the pins an earlier run
# left driven, then run boot.py and main.py from the current directory (if
# they exist), then leave the REPL to the interpreter (micropython -i).
# Output of an error is MicroPython's own traceback, and the REPL follows.
import sys
import os


def run(g, autorun=None):
    import machine
    machine._release_all()
    if autorun is None:
        autorun = os.getenv("VIZIO_PICO_AUTORUN") != "0"
    if not autorun:
        return
    main = os.getenv("VIZIO_PICO_MAIN") or "main.py"
    for name in ("boot.py", main):
        try:
            f = open(name)
        except OSError:
            continue
        try:
            src = f.read()
        finally:
            f.close()
        try:
            exec(compile(src, name, "exec"), g)
        except (Exception, KeyboardInterrupt) as e:
            sys.print_exception(e)
            return  # a failed boot.py stops the chain, as on the Pico


if __name__ == "__main__":
    run(globals())
