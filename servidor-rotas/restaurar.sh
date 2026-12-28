#!/bin/bash
# AVENTOR – põe as rotas guardadas no GitHub (release rotas-mundo) numa máquina, sem voltar a montar o mundo.
# Numa máquina nova: 1) instalar.sh com PAISES=lu (docker, Caddy e uma rede pequena), 2) este. Precisa de ~110 GB livres.
#   curl -fsSL https://raw.githubusercontent.com/aventorgo/aventor-mapas/main/servidor-rotas/restaurar.sh | bash
# Se a ligação cair, correr outra vez: continua onde ficou.
set -euo pipefail
A=${AVENTOR_DIR:-/opt/aventor}; URL=${COPIA_URL:-https://github.com/aventorgo/aventor-mapas/releases/download/rotas-mundo}
N=$A/build-copia; mkdir -p $N; cd $N
[ -s lista.json ] || { curl -fsSL --retry 5 -o lista.tmp $URL/lista.json; mv lista.tmp lista.json; }
jq -r '.ficheiros[] | .nome as $f | .partes[] | [$f, .nome, .inicio, .bytes, .sha256] | @tsv' lista.json | while read -r F P I T S; do
  L=$(stat -c %s $F 2>/dev/null || echo 0)
  [ "$L" -lt $(( I + T )) ] || continue
  truncate -s $I $F
  for i in 1 2 3 4 5; do
    curl -fsSL --retry 5 -o parte $URL/$P </dev/null && echo "$S  parte" | sha256sum -c --quiet - && break
    [ $i -lt 5 ] || { echo "PAROU: a parte $P não chegou inteira"; exit 1; }; sleep 10
  done
  cat parte >> $F; echo "$P ok"
done
jq -r '.ficheiros[] | "\(.sha256)  \(.nome)"' lista.json | sha256sum -c -
[ -n "${SO_BAIXAR:-}" ] || { echo mundo > $A/paises; ln -sfn $N $A/ativo; bash $A/repo/servidor-rotas/arrancar.sh; }
echo "PRONTO: rotas de $(jq -r .mapas_de lista.json) no lugar"
