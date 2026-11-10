# Vizio Lab: the companion (Node 22) and a Debian 12 system with Python for a
# lab session's shell. Build from the repository root:
#   docker build -f lab/Dockerfile -t vizio-lab .
# It is built for the host's platform (arm64 on an Apple-silicon Mac, so
# `uname -m` prints aarch64 as on a Pi); lab/publish.sh builds amd64 and arm64.

# The Python packages a session gets, at exact versions: gpiozero 2.0.1's
# latest release (.post3, packaging fixes only) and its colorzero, pyserial 3.5.
# Declared before the first stage so every stage can take it.
ARG PY_PACKAGES="gpiozero==2.0.1.post3 colorzero==2.0 pyserial==3.5 numpy==2.4.6 Pillow==13.0.0"

# ---- the companion bundle (lab/dist/companion.mjs)
FROM node:22-bookworm-slim AS bundle
WORKDIR /src
COPY package.json package-lock.json ./
# Scripts are skipped: the bundle leaves node-pty out, so its native build
# isn't needed here (the `native` stage builds it).
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY . .
RUN npm run lab:build

# ---- ws and node-pty for the runtime, node-pty compiled for this platform
FROM node:22-bookworm-slim AS native
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/vizio
# Exact versions, the same as package.json's devDependencies
# (lab/src/dockerfile.test.ts holds them to it).
RUN echo '{"name":"vizio-lab-companion","private":true,"type":"module"}' > package.json \
 && npm install --omit=dev --no-audit --no-fund node-pty@1.1.0 ws@8.22.2 \
 && node -e "require('node-pty'); require('ws')"

# ---- the system a session's shell sees
FROM debian:bookworm-slim AS base
COPY --from=native /usr/local/bin/node /usr/local/bin/node
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      python3 python3-pip python3-venv bash nano vim-tiny less procps ca-certificates \
 && rm -rf /var/lib/apt/lists/*
# The Raspberry Pi OS prompt, green user@host and blue path; the host is the
# session's (VIZIO_HOST), see lab/bin/hostname.
RUN printf '%s\n' '' '# Vizio Lab: the board' "PS1='\\[\\e[01;32m\\]\\u@\${VIZIO_HOST:-\\h}\\[\\e[00m\\]:\\[\\e[01;34m\\]\\w \\\$\\[\\e[00m\\] '" >> /etc/skel/.bashrc \
 && useradd --create-home --shell /bin/bash --groups dialout pi \
 && useradd --create-home --shell /bin/bash --groups dialout sunrise \
 && mkdir -p /run/vizio
COPY lab/bin/hostname /usr/local/bin/hostname
# The `vizio` command (help only on the Linux boards; the other families' images add their branches).
COPY lab/bin/vizio /usr/local/bin/vizio
# The camera and power tools (simulated), see lab/README.md.
COPY lab/bin/rpicam-hello lab/bin/rpicam-still lab/bin/rpicam-vid lab/bin/libcamera-hello \
     lab/bin/libcamera-still lab/bin/libcamera-vid lab/bin/v4l2-ctl lab/bin/vcgencmd \
     lab/bin/vizio-power /usr/local/bin/

# ---- the Python package's tests, against its fake bridge
FROM base AS pytest
ARG PY_PACKAGES
COPY lab/py /opt/vizio_lab
RUN pip install --break-system-packages --no-cache-dir pytest==9.2.0 $PY_PACKAGES /opt/vizio_lab \
 && cd /opt/vizio_lab && python3 -m pytest -q -p no:cacheprovider --ignore-glob="tests/test_mpy_*" \
 && touch /pytest-passed

# ---- the image
FROM base
ARG PY_PACKAGES
COPY lab/py /opt/vizio_lab
RUN pip install --break-system-packages --no-cache-dir $PY_PACKAGES /opt/vizio_lab \
 && command -v i2cdetect \
 && rm -rf /opt/vizio_lab/build
# The image is built only when the Python tests passed.
COPY --from=pytest /pytest-passed /opt/vizio/.pytest-passed
COPY --from=native /opt/vizio/node_modules /opt/vizio/node_modules
COPY --from=native /opt/vizio/package.json /opt/vizio/package.json
COPY --from=bundle /src/lab/dist/companion.mjs /opt/vizio/companion.mjs
COPY lab/bin/vizio-tty /opt/vizio/bin/vizio-tty
# Licence notices for everything the image bundles (lab/README.md, Licences).
COPY THIRD_PARTY_NOTICES.md LICENSE /usr/share/doc/vizio-lab/
ARG VIZIO_LAB_VERSION=dev
ENV VIZIO_LAB_VERSION=$VIZIO_LAB_VERSION \
    VIZIO_TTY_HELPER=/opt/vizio/bin/vizio-tty \
    VIZIO_RUN_DIR=/run/vizio
EXPOSE 7340
CMD ["node", "/opt/vizio/companion.mjs"]
