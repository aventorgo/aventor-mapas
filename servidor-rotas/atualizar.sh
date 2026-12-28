#!/bin/bash
# AVENTOR – prepara os mapas de rota do servidor próprio (15 países da Europa numa rede só, sem fronteiras cortadas).
# Mesmas correções dos mapas offline do app (scripts/pesos_camiao.py: maxweightrating → maxweight, túneis ADR → hazmat=no).
# Constrói numa pasta nova; só no fim troca e reinicia (o servidor não pára durante a preparação).
# Disco: pico estimado ≈ 120 GB. Memória: 12 GB ou mais + 8 GB swap, 2 a 4 processos. O que gastou de verdade fica em medidas.txt.
set -euo pipefail
A=${AVENTOR_DIR:-/opt/aventor}; R=${AVENTOR_REPO:-$A/repo}; IMG=ghcr.io/valhalla/valhalla:3.9.3
exec 9>$A/.lock; flock -n 9 || { echo "já está a atualizar"; exit 0; }
# PAISES=mundo = o planeta inteiro (netcup VPS 8000: 16 vCPU, 64 GB, 1 TB). A escolha fica em $A/paises para o cron repetir a mesma.
[ -n "${PAISES:-}" ] && echo "$PAISES" > $A/paises
PAISES=${PAISES:-$(cat $A/paises 2>/dev/null || true)}; PAISES=${PAISES:-pt,es,fr,it,de,be,nl,lu,ch,at,gb,ie,dk,pl,cz}
# mundo pronto e ainda sem lista da cópia: prepara-a (copiar.sh), para o GitHub poder guardar as rotas; se falhar, segue na mesma
if [ "$PAISES" = mundo ] && [ -s $A/ativo/rota.tar ] && [ ! -s $A/copia/lista.json ]; then bash $R/servidor-rotas/copiar.sh || true; fi
# o mundo leva muitas horas: não se refaz se os mapas têm menos de 25 dias (FORCAR=1 refaz)
if [ "$PAISES" = mundo ] && [ -z "${FORCAR:-}" ] && [ -n "$(find -L $A/ativo/rota.tar -mtime -25 2>/dev/null)" ]; then echo "== $(date -u) mundo ainda recente"; exit 0; fi
# sem espaço não começa: o servidor continua com os mapas que tem (MINIMO_GB só conta com vários países)
LIVRE=$(df -BG --output=avail "$A" | tail -1 | tr -dc 0-9)
case "$PAISES" in mundo) MIN=${MINIMO_GB:-800} ;; *,*,*) MIN=${MINIMO_GB:-125} ;; *) MIN=${MINIMO_GB:-10} ;; esac
[ "$LIVRE" -ge "$MIN" ] || { echo "== $(date -u) sem espaço: $LIVRE GB livres, precisa de $MIN"; exit 0; }
P=$(( $(nproc) / 2 )); P=$(( P < 2 ? 2 : P > 4 ? 4 : P ))
# mundo: 12 processos (relatos do Valhalla: pico de 41 GB com 16); nunca mais do que 1 por cada 4 GB de memória
if [ "$PAISES" = mundo ]; then G=$(free -g | awk '/^Mem/{print int($2/4)}'); P=$(nproc); P=$(( P > 12 ? 12 : P )); P=$(( P > G ? G : P )); P=$(( P < 2 ? 2 : P )); fi
T0=$(date +%s)
# mede o pico de disco e de memória durante a preparação (é o que diz que computador próprio chega)
M=$A/.medir; echo "0 0 0" > $M
( while sleep 20; do read -r d m w < $M
    D=$(df -BM --output=used "$A" | tail -1 | tr -dc 0-9); U=$(free -m | awk '/^Mem/{print $3}'); W=$(free -m | awk '/^Swap/{print $3}')
    echo "$(( D > d ? D : d )) $(( U > m ? U : m )) $(( W > w ? W : w ))" > $M.n && mv $M.n $M
  done ) 9>&- & MEDE=$!
trap 'kill $MEDE 2>/dev/null || true' EXIT
N=$A/build-$(date -u +%Y%m%d%H%M); rm -rf "$N"; mkdir -p "$N/fontes"; cd "$N"
echo "== $(date -u) início $N"
docker pull -q $IMG
# 1. mundo: planeta oficial do OpenStreetMap (cópia pública na Amazon, com md5; MUNDO_URL troca o ficheiro nos testes)
if [ "$PAISES" = mundo ]; then
  AWS=https://osm-planet-eu-central-1.s3.amazonaws.com
  if [ -z "${MUNDO_URL:-}" ]; then
    K=$(curl -fsS --retry 5 "$AWS/?list-type=2&prefix=planet/pbf/$(date -u +%Y)/" | grep -oE 'planet/pbf/[0-9]+/planet-[0-9]+\.osm\.pbf<' | tr -d '<' | sort | tail -1 || true)
    # início de janeiro: a pasta do ano novo ainda está vazia
    [ -n "$K" ] || K=$(curl -fsS --retry 5 "$AWS/?list-type=2&prefix=planet/pbf/$(( $(date -u +%Y) - 1 ))/" | grep -oE 'planet/pbf/[0-9]+/planet-[0-9]+\.osm\.pbf<' | tr -d '<' | sort | tail -1)
    MUNDO_URL=$AWS/$K; echo "planeta: $K"
  fi
  # ~97 GB: se a ligação cair continua de onde parou
  for i in $(seq 20); do curl -fsSL --connect-timeout 30 --speed-limit 50000 --speed-time 60 -C - -o tudo.osm.pbf "$MUNDO_URL" && break; [ $i -lt 20 ] || exit 1; sleep 30; done
  case "$MUNDO_URL" in "$AWS"/*) echo "$(curl -fsS --retry 5 "$MUNDO_URL.md5" | cut -c1-32)  tudo.osm.pbf" | md5sum -c - ;; esac
else
# extratos Geofabrik dos países do pacotes.json
# PAISES=lu,pt (teste) = só esses pacotes. Lista fixa: o pacotes.json já tem mais de 120 (EUA, Brasil…) e todos juntos não cabem na máquina
for S in $(jq -r --arg p "$PAISES" '.[] | select(.id as $i | $p | split(",") | index($i)) | .src[]?' $R/pacotes.json); do
  f="fontes/$(echo $S | tr / _).osm.pbf"
  curl -fsSL --connect-timeout 30 --speed-limit 50000 --speed-time 60 --retry 5 --retry-delay 30 -o "$f" "https://download.geofabrik.de/$S-latest.osm.pbf"
done
ls -la fontes
# 2. tudo num ficheiro + correções de peso/ADR
osmium merge fontes/*.osm.pbf -o tudo.osm.pbf --overwrite
rm -rf fontes
fi
osmium tags-filter -R tudo.osm.pbf w/maxweightrating w/maxweightrating:hgv w/hazmat:adr_tunnel_cat -o sel.osm.pbf --overwrite
$A/venv/bin/python $R/scripts/pesos_camiao.py sel.osm.pbf peso.osc
osmium apply-changes tudo.osm.pbf peso.osc -o rota.osm.pbf --overwrite
rm -f sel.osm.pbf peso.osc tudo.osm.pbf
# 3. Valhalla: países (regras de camião por país + aviso de fronteira), fusos, rede de estradas
docker run --rm -e P=$P -v "$N:/data" $IMG bash -c '
  set -e; cd /data
  valhalla_build_config --mjolnir-tile-dir /data/tiles --mjolnir-tile-extract /data/rota.tar --mjolnir-admin /data/admin.sqlite \
    --mjolnir-timezone /data/tz.sqlite --mjolnir-concurrency $P > base.json
  valhalla_build_admins -c base.json rota.osm.pbf
  valhalla_build_timezones > tz.sqlite || true
  valhalla_build_tiles -c base.json rota.osm.pbf
  rm -f rota.osm.pbf
  valhalla_build_extract -c base.json -v --overwrite'
rm -rf "$N/tiles" "$N/rota.osm.pbf"
# 4. limites do serviço: 50 pontos por rota (o público aceita 10), 2 alternativas, formas longas (limites/faixas ao longo da rota)
#    cache 1,5 GB por processo: rotas mais rápidas (e a máquina não fica "parada" aos olhos da Oracle, que recolhe máquinas com <20 % de memória)
jq '.mjolnir.max_cache_size = 1500000000
  | .service_limits.truck.max_locations = 50 | .service_limits.auto.max_locations = 50
  | .service_limits.max_alternates = 2
  | .service_limits.trace.max_shape = 16000 | .service_limits.trace.max_distance = 1000000
  | .service_limits.max_exclude_locations = 100' base.json > valhalla.json
test -s rota.tar
# 5. troca e reinicia
OLD=$(readlink -e $A/ativo 2>/dev/null || true)   # -e: vazio se ainda não há mapas
ln -sfn "$N" $A/ativo
AVENTOR_DIR=$A bash $R/servidor-rotas/arrancar.sh
sleep 20
curl -fsS http://127.0.0.1:8002/status | head -c 300; echo
case "$OLD" in "$A"/build-*) [ "$OLD" != "$N" ] && rm -rf "$OLD" ;; esac
read -r D U W < $M
mkdir -p $A/publico
{ echo "mapas de $(date -u +%F) paises $PAISES"
  echo "preparacao_min $(( ($(date +%s) - T0) / 60 ))"; echo "pico_disco_gb $(( D / 1024 ))"; echo "pico_memoria_mb $U"; echo "pico_swap_mb $W"
  echo "rotas_gb $(du -BG -s "$N" | tr -dc '0-9\t' | cut -f1)"; echo "processos $P"; echo "maquina_cpus $(nproc) memoria_mb $(free -m | awk '/^Mem/{print $2}')"; } > $A/publico/medidas.txt
cat $A/publico/medidas.txt
echo "== $(date -u) pronto $N ($(du -sh $N | cut -f1))"
