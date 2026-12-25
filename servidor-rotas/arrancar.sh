#!/bin/bash
# (re)arranca o Valhalla com os mapas em /opt/aventor/ativo (só em 127.0.0.1; o Caddy dá o HTTPS)
set -eu
A=${AVENTOR_DIR:-/opt/aventor}
IMG=ghcr.io/valhalla/valhalla:3.9.3
P=$(( $(nproc) / 2 )); P=$(( P < 2 ? 2 : P > 4 ? 4 : P ))
docker rm -f valhalla >/dev/null 2>&1 || true
docker run -d --name valhalla --restart unless-stopped -p 127.0.0.1:8002:8002 \
  -v "$(readlink -f $A/ativo)":/data:ro $IMG valhalla_service /data/valhalla.json $P
