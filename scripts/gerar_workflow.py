#!/usr/bin/env python3
"""Gera .github/workflows/mapas.yml a partir de pacotes.json (um passo de upload por país: o GitHub não deixa repetir passos em ciclo)."""
import json
ids = [p['id'] for p in json.load(open('pacotes.json')) if p['id'] != 'base']
up = ''.join(f'''      - uses: actions/upload-artifact@v4
        with: {{ name: dados-{i}, path: /mnt/saida/{i}, compression-level: 0, retention-days: 3 }}
''' for i in ids)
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
y = f'''# AVENTOR – prepara os mapas offline grátis (OpenStreetMap via Geofabrik), UM PACOTE POR PAÍS, e publica-os na release "mapas".
# Gerado por scripts/gerar_workflow.py a partir de pacotes.json (não editar à mão).
# Correr: Actions → Mapas offline → Run workflow. Também corre sozinho no dia 1 de cada mês (dados novos).
name: Mapas offline
on:
  workflow_dispatch:
    inputs:
      paises:
        description: 'Países a refazer (ex.: pt,es). Vazio = todos. lista = só a lista do app'
        required: false
        default: ''
  schedule:
    - cron: '0 2 1 * *'
permissions:
  contents: write
jobs:
  dados:
    if: ${{{{ github.event.inputs.paises != 'lista' }}}}   # paises=lista: só refaz a lista do app (rápido)
    runs-on: ubuntu-latest
    timeout-minutes: 300
    steps:
      - uses: actions/checkout@v4
{FREE}      - name: Ferramentas
        run: sudo apt-get update -qq && sudo apt-get install -y -qq osmium-tool && pip install --quiet shapely
      - name: Baixar países e cortar 20 km dos vizinhos
        run: python3 scripts/preparar.py pacotes.json /mnt/fontes /mnt/saida && rm -rf /mnt/fontes && du -sh /mnt/saida/*
{up}
  pais:
    needs: dados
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
{FREE.replace("      - name: Libertar", "      - if: steps.q.outputs.sim\n        name: Libertar")}      - uses: actions/download-artifact@v4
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
          docker run --rm -v "$PWD/dados:/data" ghcr.io/valhalla/valhalla:3.6.3 bash -c '
            set -e; cd /data
            valhalla_build_config --mjolnir-tile-dir /data/rota --mjolnir-tile-extract /data/rota.tar --mjolnir-admin /data/admin.sqlite --mjolnir-timezone /data/tz.sqlite --mjolnir-concurrency 4 > valhalla.json
            valhalla_build_admins -c valhalla.json mais.osm.pbf
            valhalla_build_timezones > tz.sqlite || true
            valhalla_build_tiles -c valhalla.json mais.osm.pbf
            valhalla_build_extract -c valhalla.json -v --overwrite
            rm -rf /data/rota'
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
      - name: Estilos e letras (base.zip) + lista para o app (manifest.json)
        env:
          GH_TOKEN: ${{{{ github.token }}}}
        run: |
          mkdir -p saida info
          python3 scripts/base.py saida/base.zip
          gh release upload mapas saida/base.zip --clobber
          gh release download mapas -p '*-info.json' -D info --clobber || true
          gh api repos/${{{{ github.repository }}}}/releases/tags/mapas > assets.json
          python3 scripts/manifest.py pacotes.json assets.json info saida/manifest.json
          gh release upload mapas saida/manifest.json --clobber
'''
open('.github/workflows/mapas.yml', 'w').write(y)
print('ok', len(ids), 'países')
