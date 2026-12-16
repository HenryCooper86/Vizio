#!/usr/bin/env bash
# Host test of Vizio Lab's native ESP32 core (lab/esp32, the arduino-cli
# platform vizio:esp32). No Docker needed; runs on Linux (gcc) and macOS (clang).
#
#  1. Uses arduino-cli from PATH, or downloads arduino-cli 1.5.1 (pinned SHA-256).
#  2. Installs the platform by symlink at <directories.user>/hardware/vizio/esp32
#     in a temp directory (or uses ARDUINO_DIRECTORIES_USER when it is set and
#     already holds the platform, as in the lab image), and the pinned Adafruit
#     libraries with `arduino-cli lib install`.
#  3. Compiles blink, sonar_oled, wifi and api for vizio:esp32:devkitc,
#     vizio:esp32:s3devkitc1 and vizio:esp32:c3devkitm1, and checks that a not-emulated header
#     (driver/rmt.h) fails the build with its reason.
#  4. Runs each program against a fake board bridge (fake_bridge.py) and checks
#     what it did: the LED toggling at 1 Hz, the sonar distance and the OLED's
#     I2C traffic, WiFi reporting no shield, and (api) interrupts, LEDC, the
#     ADC, FreeRTOS, Preferences, Serial2 and an input-only pin's error.
#
# Environment: VIZIO_KEEP=1 keeps the temp directory; ARDUINO_DIRECTORIES_DATA
# reuses an arduino-cli data directory (the downloads it needs: ctags and the
# library index).
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PLATFORM="$(cd "$HERE/.." && pwd)"
CLI_VERSION=1.5.1
LIBS=("Adafruit BusIO@1.17.4" "Adafruit GFX Library@1.13.0" "Adafruit SSD1306@2.5.17")
FQBNS=(vizio:esp32:devkitc vizio:esp32:s3devkitc1 vizio:esp32:c3devkitm1)
SKETCHES=(blink sonar_oled wifi api spi spi_quiet spi_yield spi_spin)

WORK="$(mktemp -d "${TMPDIR:-/tmp}/vizio-esp32-test.XXXXXX")"
if [ "${VIZIO_KEEP:-}" = 1 ]; then
  echo "work directory: $WORK"
else
  trap 'rm -rf "$WORK"' EXIT
fi

step() { printf '\n== %s\n' "$*"; }

sha256() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1
  else shasum -a 256 "$1" | cut -d' ' -f1; fi
}

# ---- 1. arduino-cli
step "arduino-cli"
if command -v arduino-cli >/dev/null 2>&1; then
  CLI="$(command -v arduino-cli)"
else
  case "$(uname -s)-$(uname -m)" in
    Linux-x86_64) asset=Linux_64bit; sum=28a8e119c498a25607821c36cb2dc49e8463941b261a0d99091baa7bc692dd2b ;;
    Linux-aarch64 | Linux-arm64) asset=Linux_ARM64; sum=1e69e077479f300614d4551334e0a33f08ee40b04315d83b8e7e0e94f0d0ee62 ;;
    Darwin-arm64) asset=macOS_ARM64; sum=cb952e8c1621c95ef5f1d17831c945e3d0ec5973f89c557a7ec8feb9c4f7d4c9 ;;
    Darwin-x86_64) asset=macOS_64bit; sum=c982e940027996bea9901050e95fae99c59c1dcfee54beedecaf28141e7bf2e7 ;;
    *) echo "no arduino-cli $CLI_VERSION build for $(uname -sm)" >&2; exit 1 ;;
  esac
  url="https://github.com/arduino/arduino-cli/releases/download/v$CLI_VERSION/arduino-cli_${CLI_VERSION}_${asset}.tar.gz"
  curl -fsSL -o "$WORK/arduino-cli.tar.gz" "$url"
  got="$(sha256 "$WORK/arduino-cli.tar.gz")"
  if [ "$got" != "$sum" ]; then
    echo "arduino-cli download: SHA-256 $got, expected $sum" >&2
    exit 1
  fi
  mkdir -p "$WORK/bin"
  tar -xzf "$WORK/arduino-cli.tar.gz" -C "$WORK/bin" arduino-cli
  CLI="$WORK/bin/arduino-cli"
fi
"$CLI" version

# ---- 2. the platform and the libraries
step "platform and libraries"
if [ -n "${ARDUINO_DIRECTORIES_USER:-}" ] && [ -f "$ARDUINO_DIRECTORIES_USER/hardware/vizio/esp32/platform.txt" ]; then
  echo "using the platform in $ARDUINO_DIRECTORIES_USER"
else
  export ARDUINO_DIRECTORIES_USER="$WORK/user"
  mkdir -p "$ARDUINO_DIRECTORIES_USER/hardware/vizio"
  ln -s "$PLATFORM" "$ARDUINO_DIRECTORIES_USER/hardware/vizio/esp32"
fi
export ARDUINO_DIRECTORIES_DATA="${ARDUINO_DIRECTORIES_DATA:-$WORK/data}"
export ARDUINO_BUILD_CACHE_PATH="$WORK/cache"
export ARDUINO_UPDATER_ENABLE_NOTIFICATION=false
"$CLI" board listall vizio
# Install only what is missing (the lab image bakes them in and has no network).
MISSING=()
for lib in "${LIBS[@]}"; do
  "$CLI" lib list "${lib%@*}" 2>/dev/null | grep -q "${lib#*@}" || MISSING+=("$lib")
done
# --no-deps, as the lab images install them: each library is pinned here, and
# without it Adafruit SSD1306 brings the newest Adafruit GFX Library, which
# replaces the pinned one.
if [ ${#MISSING[@]} -gt 0 ]; then
  "$CLI" lib install --no-deps "${MISSING[@]}" 2>&1 | grep -v '%' || true
fi
for lib in "${LIBS[@]}"; do
  name="${lib%@*}"
  "$CLI" lib list "$name" | grep -q "${lib#*@}" || { echo "library $lib is not installed" >&2; exit 1; }
done

# arduino-cli's prototype generator is a ctags build for x86_64 on macOS. On an
# Apple Silicon Mac without Rosetta it can't run: skip it (the test sketches
# declare what they use before using it). Linux has native ctags builds.
EXTRA=()
if [ "$(uname -s)" = Darwin ] && ! arch -x86_64 /usr/bin/true >/dev/null 2>&1; then
  echo "note: no Rosetta, so sketches are built without ctags prototypes"
  EXTRA=(--build-property "tools.ctags.pattern=/usr/bin/true")
fi

# ---- 3. compile
step "compile"
for fqbn in "${FQBNS[@]}"; do
  board="${fqbn##*:}"
  for sketch in "${SKETCHES[@]}"; do
    log="$WORK/compile-$board-$sketch.log"
    if ! "$CLI" compile --fqbn "$fqbn" --build-path "$WORK/build/$board/$sketch" \
      --output-dir "$WORK/out/$board/$sketch" ${EXTRA[@]+"${EXTRA[@]}"} "$HERE/sketches/$sketch" >"$log" 2>&1; then
      cat "$log"
      echo "FAIL: $sketch did not compile for $fqbn" >&2
      exit 1
    fi
    [ -x "$WORK/out/$board/$sketch/$sketch.ino.elf" ] || { echo "FAIL: no $sketch.ino.elf for $fqbn" >&2; exit 1; }
    echo "ok  compiled $sketch for $fqbn"
  done
  log="$WORK/compile-$board-not_emulated.log"
  if "$CLI" compile --fqbn "$fqbn" --build-path "$WORK/build/$board/not_emulated" ${EXTRA[@]+"${EXTRA[@]}"} \
    "$HERE/sketches/not_emulated" >"$log" 2>&1; then
    echo "FAIL: a sketch including driver/rmt.h compiled for $fqbn" >&2
    exit 1
  fi
  grep -q "not emulated by Vizio Lab: the RMT peripheral" "$log" || {
    cat "$log"
    echo "FAIL: driver/rmt.h failed without its reason" >&2
    exit 1
  }
  echo "ok  driver/rmt.h stops the build for $fqbn: not emulated by Vizio Lab"
done

# ---- 4. run against the fake bridge
step "run"
out="$WORK/out"
python3 "$HERE/fake_bridge.py" blink "$out/devkitc/blink/blink.ino.elf" --board esp32-devkitc --led 2
python3 "$HERE/fake_bridge.py" blink "$out/s3devkitc1/blink/blink.ino.elf" --board esp32-s3-devkitc-1 --led 48
python3 "$HERE/fake_bridge.py" sonar "$out/devkitc/sonar_oled/sonar_oled.ino.elf" --board esp32-devkitc
python3 "$HERE/fake_bridge.py" sonar-pulse "$out/devkitc/sonar_oled/sonar_oled.ino.elf" --board esp32-devkitc
python3 "$HERE/fake_bridge.py" sonar "$out/s3devkitc1/sonar_oled/sonar_oled.ino.elf" --board esp32-s3-devkitc-1
python3 "$HERE/fake_bridge.py" sonar-pulse "$out/s3devkitc1/sonar_oled/sonar_oled.ino.elf" --board esp32-s3-devkitc-1
python3 "$HERE/fake_bridge.py" wifi "$out/devkitc/wifi/wifi.ino.elf" --board esp32-devkitc
python3 "$HERE/fake_bridge.py" wifi "$out/s3devkitc1/wifi/wifi.ino.elf" --board esp32-s3-devkitc-1
python3 "$HERE/fake_bridge.py" api "$out/devkitc/api/api.ino.elf" --board esp32-devkitc
python3 "$HERE/fake_bridge.py" api "$out/s3devkitc1/api/api.ino.elf" --board esp32-s3-devkitc-1
python3 "$HERE/fake_bridge.py" blink "$out/c3devkitm1/blink/blink.ino.elf" --board esp32-c3-devkitm-1 --led 8
python3 "$HERE/fake_bridge.py" sonar "$out/c3devkitm1/sonar_oled/sonar_oled.ino.elf" --board esp32-c3-devkitm-1
python3 "$HERE/fake_bridge.py" wifi "$out/c3devkitm1/wifi/wifi.ino.elf" --board esp32-c3-devkitm-1
python3 "$HERE/fake_bridge.py" api "$out/c3devkitm1/api/api.ino.elf" --board esp32-c3-devkitm-1
python3 "$HERE/fake_bridge.py" spi "$out/devkitc/spi/spi.ino.elf" --board esp32-devkitc
python3 "$HERE/fake_bridge.py" spi "$out/s3devkitc1/spi/spi.ino.elf" --board esp32-s3-devkitc-1
python3 "$HERE/fake_bridge.py" spi "$out/c3devkitm1/spi/spi.ino.elf" --board esp32-c3-devkitm-1
# SPI.transfer() byte by byte while no device answers: one request, then one write (R210).
python3 "$HERE/fake_bridge.py" spi-quiet "$out/devkitc/spi_quiet/spi_quiet.ino.elf" --board esp32-devkitc
python3 "$HERE/fake_bridge.py" spi-quiet "$out/s3devkitc1/spi_quiet/spi_quiet.ino.elf" --board esp32-s3-devkitc-1
python3 "$HERE/fake_bridge.py" spi-quiet "$out/c3devkitm1/spi_quiet/spi_quiet.ino.elf" --board esp32-c3-devkitm-1
# Bytes written to SPI and then only yield() or a bare spin: still delivered.
for sk in spi_yield spi_spin; do
  python3 "$HERE/fake_bridge.py" "${sk//_/-}" "$out/devkitc/$sk/$sk.ino.elf" --board esp32-devkitc
  python3 "$HERE/fake_bridge.py" "${sk//_/-}" "$out/s3devkitc1/$sk/$sk.ino.elf" --board esp32-s3-devkitc-1
  python3 "$HERE/fake_bridge.py" "${sk//_/-}" "$out/c3devkitm1/$sk/$sk.ino.elf" --board esp32-c3-devkitm-1
done

step "all passed"
