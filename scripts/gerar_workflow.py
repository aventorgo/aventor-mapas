#!/usr/bin/env python3
"""Gera os workflows dos mapas offline (não editar os .yml à mão):
  .github/workflows/mapas.yml        pacotes.json        release "mapas"        dia 1 de cada mês
  .github/workflows/mapas-mundo.yml  pacotes-mundo.json  release "mapas-mundo"  dia 3 de cada mês
São dois porque o GitHub aceita no máximo 256 combinações (país x parte) por trabalho e 1000 ficheiros por release.
A lista do app (manifest.json) é uma só, na release "mapas", e junta os pacotes das duas."""
import json, sys
sys.path.insert(0, 'scripts')
from pacotes import nome, todos
TODOS = {p['id']: p for p in todos() if p['id'] != 'base'}
JUNTAR = "      - name: Lista de todos os pacotes\n        run: python3 scripts/pacotes.py\n"
JUNTARQ = JUNTAR.replace("        run:", "        if: steps.q.outputs.sim\n        run:")
FREE = '''      - name: Libertar espaço no disco
        run: |
          sudo rm -rf /usr/share/dotnet /usr/local/lib/android /opt/ghc /opt/hostedtoolcache/CodeQL /usr/local/share/boost
          docker image prune -af || true
          sudo mkdir -p /mnt/saida /mnt/fontes && sudo chown -R $USER /mnt/saida /mnt/fontes
          df -h / /mnt
'''
SPLIT = '''      - name: Partir ficheiros maiores que 1,9 GB e publicar
        env:
          GH_TOKEN: ${{ github.token }}
        run: |
          cd saida
          for f in *; do s=$(stat -c %s "$f"); if [ "$s" -gt 1900000000 ]; then split -b 1900000000 -d -a 1 "$f" "$f.part"; rm "$f"; fi; done
          ls -la
          cd .. && python3 scripts/publicar.py saida
'''
FREEQ = FREE.replace('      - name: Libertar espaço no disco\n', '      - name: Libertar espaço no disco\n        if: steps.q.outputs.sim\n')
def gera(ficheiro, saida, titulo, rel, dia, base):
    ids = [p['id'] for p in json.load(open(ficheiro)) if p['id'] != 'base']
    assert len(ids) <= 128, 'o GitHub aceita no máximo 256 combinações (país x parte): criar outro grupo'
    # cada extrato Geofabrik é baixado num trabalho próprio, todos ao mesmo tempo (18/12: num só trabalho, um a seguir ao outro,
    # a Geofabrik dava ~1 MB/s e 15 países passavam das 5 h do limite; a França sozinha levou 95 min). Os dos vizinhos também
    srcs = list(dict.fromkeys(s for i in ids for j in [i] + TODOS[i]['nb'] for s in TODOS[j]['src']))
    assert len(srcs) <= 256, 'extratos a mais para um trabalho'
    fonte = [{'n': nome(s), 's': s} for s in srcs]
    def trabalho_fonte(jid, precisa, vivo, ja): return f'''  {jid}:
{precisa}    if: ${{{{ {vivo}github.event.inputs.paises != 'lista' }}}}   # paises=lista: só refaz a lista do app (rápido)
    runs-on: ubuntu-latest
    timeout-minutes: 300
    continue-on-error: true   # microestado sem extrato próprio: o país fica sem ele (preparar.py avisa)
    strategy:
      fail-fast: false
      max-parallel: 8
      matrix:
        f: {json.dumps(fonte)}
    steps:
      - uses: actions/checkout@v4
{JUNTAR}      - name: Preciso deste extrato?   # só alguns países: baixa só os deles e os dos vizinhos
        id: q
        env: {{ GH_TOKEN: '${{{{ github.token }}}}' }}
        run: |
{ja}          P="${{{{ github.event.inputs.paises }}}}"
          python3 - "$P" "${{{{ matrix.f.s }}}}" >> $GITHUB_OUTPUT <<'PY'
          import json, sys
          pk = {{p['id']: p for p in json.load(open('pacotes.json')) if p['id'] != 'base'}}
          q = [x for x in sys.argv[1].split(',') if x in pk]
          s = {{x for i in q for j in [i] + pk[i]['nb'] for x in pk[j]['src']}}
          print('sim=1' if not q or sys.argv[2] in s else 'sim=')
          PY
      - name: Baixar ${{{{ matrix.f.s }}}} (Geofabrik)
        if: steps.q.outputs.sim
        run: |
          sudo mkdir -p /mnt/fontes && sudo chown -R $USER /mnt/fontes
          sudo apt-get update -qq && sudo apt-get install -y -qq aria2 || true
          U=https://download.geofabrik.de/${{{{ matrix.f.s }}}}
          N=${{{{ matrix.f.n }}}}
          # a Geofabrik recusa a ligação a alguns computadores do GitHub: desistir já, o fonte2 tenta noutro
          for t in 1 2 3; do curl -sI -o /dev/null --connect-timeout 15 https://download.geofabrik.de/ && break; [ $t = 3 ] && {{ echo "::warning::sem ligação à Geofabrik neste computador"; exit 1; }}; sleep 20; done
          # 4 ligações (aria2c); se a Geofabrik recusar, uma só (curl)
          aria2c --console-log-level=warn --summary-interval=120 -x 2 -s 2 -k 50M --max-tries=10 --retry-wait=60 -d /mnt/fontes -o $N.osm.pbf $U-latest.osm.pbf || {{ rm -f /mnt/fontes/$N.osm.pbf*; curl -sSfL --retry 12 --retry-all-errors --retry-delay 60 -o /mnt/fontes/$N.osm.pbf $U-latest.osm.pbf; }}
          curl -sSfL --retry 12 --retry-all-errors --retry-delay 60 -o /mnt/fontes/$N.poly $U.poly
          ls -la /mnt/fontes
      - uses: actions/upload-artifact@v4
        if: steps.q.outputs.sim
        with: {{ name: 'fonte-${{{{ matrix.f.n }}}}', path: /mnt/fontes, compression-level: 0, retention-days: 2, overwrite: true }}

'''
    f1 = trabalho_fonte('fonte', '', '', '')
    # segunda tentativa, noutro computador, só do que falhou na primeira
    f2 = trabalho_fonte('fonte2', '    needs: fonte\n', '!cancelled() && ', '''          N=$(gh api "repos/${{ github.repository }}/actions/runs/${{ github.run_id }}/artifacts?name=fonte-${{ matrix.f.n }}" --jq .total_count)
          if [ "$N" -gt 0 ]; then echo "sim=" >> $GITHUB_OUTPUT; exit 0; fi
''')
    y = f'''# AVENTOR – prepara os mapas offline grátis (OpenStreetMap via Geofabrik), UM PACOTE POR PAÍS, e publica-os na release "{rel}".
# Gerado por scripts/gerar_workflow.py a partir de {ficheiro} (não editar à mão).
# Correr: Actions → {titulo} → Run workflow. Também corre sozinho no dia {dia} de cada mês (dados novos).
name: {titulo}
on:
  workflow_dispatch:
    inputs:
      paises:
        description: 'Países a refazer (ex.: pt,es). Vazio = todos. lista = só a lista do app'
        required: false
        default: ''
  schedule:
    - cron: '0 2 {dia} * *'
permissions:
  contents: write
  actions: read
env:
  RELEASE: {rel}
concurrency: {{ group: mapas-offline, cancel-in-progress: false }}   # os dois grupos nunca ao mesmo tempo (um ficheiro a ser trocado sairia da lista do app)
jobs:
{f1}{f2}  dados:
    needs: [fonte, fonte2]
    if: ${{{{ !cancelled() && github.event.inputs.paises != 'lista' }}}}
    runs-on: ubuntu-latest
    timeout-minutes: 120
    strategy:
      fail-fast: false
      max-parallel: 20
      matrix:
        id: {json.dumps(ids)}
    steps:
      - name: Este país?
        id: q
        run: |
          P="${{{{ github.event.inputs.paises }}}}"
          if [ -z "$P" ] || echo ",$P," | grep -q ",${{{{ matrix.id }}}},"; then echo "sim=1" >> $GITHUB_OUTPUT; fi
      - uses: actions/checkout@v4
        if: steps.q.outputs.sim
{JUNTARQ}{FREEQ}      - name: Ferramentas
        if: steps.q.outputs.sim
        run: sudo apt-get update -qq && sudo apt-get install -y -qq osmium-tool && pip install --quiet shapely
      - name: Que extratos (o do país e os dos vizinhos)
        if: steps.q.outputs.sim
        id: f
        run: |
          L=$(python3 scripts/preparar.py --fontes pacotes.json ${{{{ matrix.id }}}} | tr ' ' ',')
          case "$L" in *,*) ;; *) L="$L,$L";; esac   # chaves com um só nome não se expandem
          echo "lista=$L" >> $GITHUB_OUTPUT; echo "$L"
      - uses: actions/download-artifact@v4   # do trabalho "fonte" desta mesma execução (rápido, dentro do GitHub)
        if: steps.q.outputs.sim
        with: {{ pattern: 'fonte-{{${{{{ steps.f.outputs.lista }}}}}}', path: /mnt/fontes, merge-multiple: true }}
      - name: Cortar 20 km dos vizinhos
        if: steps.q.outputs.sim
        run: python3 scripts/preparar.py pacotes.json /mnt/fontes /mnt/saida ${{{{ matrix.id }}}} && (sudo rm -rf /mnt/fontes || true) && du -sh /mnt/saida/*
      - uses: actions/upload-artifact@v4
        if: steps.q.outputs.sim
        with: {{ name: 'dados-${{{{ matrix.id }}}}', path: '/mnt/saida/${{{{ matrix.id }}}}', compression-level: 0, retention-days: 3 }}

  pais:
    needs: dados
    if: ${{{{ !cancelled() && github.event.inputs.paises != 'lista' }}}}
    runs-on: ubuntu-latest
    timeout-minutes: 350
    strategy:
      fail-fast: false
      max-parallel: 20
      matrix:
        id: {json.dumps(ids)}
        parte: [rota, mapa]
    steps:
      - name: Este país?
        id: q
        run: |
          P="${{{{ github.event.inputs.paises }}}}"
          if [ -z "$P" ] || echo ",$P," | grep -q ",${{{{ matrix.id }}}},"; then echo "sim=1" >> $GITHUB_OUTPUT; fi
      - uses: actions/checkout@v4
        if: steps.q.outputs.sim
{JUNTARQ}{FREE.replace("      - name: Libertar", "      - if: steps.q.outputs.sim\n        name: Libertar")}      - uses: actions/download-artifact@v4
        if: steps.q.outputs.sim
        with: {{ name: 'dados-${{{{ matrix.id }}}}', path: dados }}
      - name: Ferramentas
        if: steps.q.outputs.sim
        run: |
          sudo apt-get update -qq && sudo apt-get install -y -qq osmium-tool
          pip install --quiet osmium shapely
          mkdir -p saida
      - name: Rota de camião (Valhalla 3.6.3, igual ao motor do app) + passagens de fronteira
        if: steps.q.outputs.sim && matrix.parte == 'rota'
        run: |
          I=${{{{ matrix.id }}}}
          osmium tags-filter dados/mais.osm.pbf w/highway=motorway,trunk,primary -o dados/estradas.osm.pbf --overwrite
          python3 scripts/fronteiras.py dados/estradas.osm.pbf dados/pais.geojson dados/vizinhos.geojson saida/$I-info.json
          rm dados/estradas.osm.pbf
          # limites de peso franceses (maxweightrating) e túneis ADR (hazmat:adr_tunnel_cat) que o Valhalla não lê → maxweight / hgv=destination / hazmat=no (scripts/pesos_camiao.py)
          osmium tags-filter -R dados/mais.osm.pbf w/maxweightrating w/maxweightrating:hgv w/hazmat:adr_tunnel_cat -o dados/peso-sel.osm.pbf --overwrite
          python3 scripts/pesos_camiao.py dados/peso-sel.osm.pbf dados/peso.osc
          osmium apply-changes dados/mais.osm.pbf dados/peso.osc -o dados/rota.osm.pbf --overwrite
          rm -f dados/peso-sel.osm.pbf dados/peso.osc
          docker run --rm -v "$PWD/dados:/data" ghcr.io/valhalla/valhalla:3.6.3 bash -c '
            set -e; cd /data
            valhalla_build_config --mjolnir-tile-dir /data/rota --mjolnir-tile-extract /data/rota.tar --mjolnir-admin /data/admin.sqlite --mjolnir-timezone /data/tz.sqlite --mjolnir-concurrency 4 > valhalla.json
            valhalla_build_admins -c valhalla.json mais.osm.pbf
            valhalla_build_timezones > tz.sqlite || true
            valhalla_build_tiles -c valhalla.json rota.osm.pbf
            valhalla_build_extract -c valhalla.json -v --overwrite
            rm -rf /data/rota /data/rota.osm.pbf'
          sudo mv dados/rota.tar saida/$I-rota.tar
      - name: Mapa (PMTiles, só o país + 20 km) e busca (só o país)
        if: steps.q.outputs.sim && matrix.parte == 'mapa'
        run: |
          I=${{{{ matrix.id }}}}
          CC=$(python3 -c "import json;print(','.join(next(p['countries'] for p in json.load(open('pacotes.json')) if p['id']=='$I')))")
          osmium extract -p dados/pais.geojson dados/mais.osm.pbf -o dados/pais.osm.pbf --overwrite
          python3 scripts/busca.py dados/pais.osm.pbf saida/$I-busca.sqlite $CC
          rm dados/pais.osm.pbf
          curl -sSfL -o planetiler.jar https://github.com/onthegomap/planetiler/releases/latest/download/planetiler.jar
          java -Xmx10g -jar planetiler.jar --osm-path=dados/mais.osm.pbf --polygon=dados/pais.poly --download --output=saida/$I-mapa.pmtiles --maxzoom=14 --nodemap-type=sparsearray --storage=mmap --force
          rm -rf data/sources data/tmp
{SPLIT.replace("      - name: Partir", "      - if: steps.q.outputs.sim\n        name: Partir")}
  lista:
    needs: pais
    if: always()
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
{JUNTAR}      - name: Estilos e letras (base.zip) + lista para o app (manifest.json)
        env:
          GH_TOKEN: ${{{{ github.token }}}}
        run: |
          mkdir -p saida info
{base}          gh release download mapas -p '*-info.json' -D info --clobber || true
          gh release download mapas-mundo -p '*-info.json' -D info --clobber || true
          gh api repos/${{{{ github.repository }}}}/releases/tags/mapas > assets.json
          gh api repos/${{{{ github.repository }}}}/releases/tags/mapas-mundo > assets-mundo.json   # se falhar, para aqui: sem ela o app perdia esses países da lista
          python3 scripts/manifest.py pacotes.json assets.json,assets-mundo.json info saida/manifest.json
          gh release upload mapas saida/manifest.json --clobber
'''
    open('.github/workflows/' + saida, 'w').write(y)
    print(saida, len(ids), 'pacotes', len(srcs), 'extratos')

BASE = "          python3 scripts/base.py saida/base.zip\n          gh release upload mapas saida/base.zip --clobber\n"
gera('pacotes.json', 'mapas.yml', 'Mapas offline', 'mapas', 1, BASE)
gera('pacotes-mundo.json', 'mapas-mundo.yml', 'Mapas offline mundo', 'mapas-mundo', 3, '')
