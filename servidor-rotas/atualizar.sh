#!/bin/bash
# AVENTOR – prepara os mapas de rota do servidor próprio (os 15 países do pacotes.json numa rede só, sem fronteiras cortadas).
# Mesmas correções dos mapas offline do app (scripts/pesos_camiao.py: maxweightrating → maxweight, túneis ADR → hazmat=no).
# Constrói numa pasta nova; só no fim troca e reinicia (o servidor não pára durante a preparação).
# Disco (máquina de 200 GB): pico ≈ 120 GB. Memória: 12 GB + 8 GB swap, 2 processos.
set -euo pipefail
A=${AVENTOR_DIR:-/opt/aventor}; R=${AVENTOR_REPO:-$A/repo}; IMG=ghcr.io/valhalla/valhalla:3.9.3
exec 9>$A/.lock; flock -n 9 || { echo "já está a atualizar"; exit 0; }
N=$A/build-$(date -u +%Y%m%d%H%M); rm -rf "$N"; mkdir -p "$N/fontes"; cd "$N"
echo "== $(date -u) início $N"
docker pull -q $IMG
# 1. extratos Geofabrik dos países do pacotes.json
# PAISES=lu,pt (teste) = só esses pacotes; vazio = todos
for S in $(jq -r --arg p "${PAISES:-}" '.[] | select($p == "" or (.id as $i | $p | split(",") | index($i))) | .src[]?' $R/pacotes.json); do
  f="fontes/$(echo $S | tr / _).osm.pbf"
  curl -fsSL --retry 5 --retry-delay 30 -o "$f" "https://download.geofabrik.de/$S-latest.osm.pbf"
done
ls -la fontes
# 2. tudo num ficheiro + correções de peso/ADR
osmium merge fontes/*.osm.pbf -o tudo.osm.pbf --overwrite
rm -rf fontes
osmium tags-filter -R tudo.osm.pbf w/maxweightrating w/maxweightrating:hgv w/hazmat:adr_tunnel_cat -o sel.osm.pbf --overwrite
$A/venv/bin/python $R/scripts/pesos_camiao.py sel.osm.pbf peso.osc
osmium apply-changes tudo.osm.pbf peso.osc -o rota.osm.pbf --overwrite
rm -f sel.osm.pbf peso.osc tudo.osm.pbf
# 3. Valhalla: países (regras de camião por país + aviso de fronteira), fusos, rede de estradas
docker run --rm -v "$N:/data" $IMG bash -c '
  set -e; cd /data
  valhalla_build_config --mjolnir-tile-dir /data/tiles --mjolnir-tile-extract /data/rota.tar --mjolnir-admin /data/admin.sqlite \
    --mjolnir-timezone /data/tz.sqlite --mjolnir-concurrency 2 > base.json
  valhalla_build_admins -c base.json rota.osm.pbf
  valhalla_build_timezones > tz.sqlite || true
  valhalla_build_tiles -c base.json rota.osm.pbf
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
echo "== $(date -u) pronto $N ($(du -sh $N | cut -f1))"
