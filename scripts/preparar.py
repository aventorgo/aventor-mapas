#!/usr/bin/env python3
"""AVENTOR – prepara os dados de cada país (um pacote por país, utilizador 18/12: "separe os mapas por países").
Uso: preparar.py <pacotes.json> <pasta fontes> <pasta saida> [id]   (com id: só esse país; os vizinhos só dão a faixa de 20 km)
     preparar.py --fontes <pacotes.json> <id>   escreve os extratos de que o país precisa (o dele + os dos vizinhos)
Para cada país grava <saida>/<id>/:
  mais.osm.pbf   o país + 20 km dos vizinhos (a rota de camião continua até lá dentro: é aí que o app junta duas rotas na fronteira)
  pais.geojson / pais.poly   contorno do país (Geofabrik) = o que o mapa e a busca mostram
  vizinhos.geojson           contornos dos vizinhos (para saber para que país vai cada passagem de fronteira)"""
import json, os, subprocess, sys, time
from pacotes import nome
from shapely.geometry import Polygon, MultiPolygon, mapping, box
from shapely.ops import unary_union

if sys.argv[1] == '--fontes':
    pk = {p['id']: p for p in json.load(open(sys.argv[2])) if p['id'] != 'base'}
    me = pk[sys.argv[3]]; seen = []
    for q in [me] + [pk[n] for n in me['nb'] if n in pk]:
        for s in q['src']:
            n = nome(s)
            if n not in seen: seen.append(n)
    print(' '.join(seen)); sys.exit(0)
PACKS, SRC, OUT = sys.argv[1:4]
ONLY = sys.argv[4] if len(sys.argv) > 4 else None
BUF = 0.2   # graus (~15–22 km)
GF = 'https://download.geofabrik.de/'

def run(*a): print('+', ' '.join(a), flush=True); subprocess.run(a, check=True)

def baixar(url, dest):
    # a Geofabrik recusa a ligação a alguns dos computadores do GitHub (26/12: 5 em 25). Aí não adianta insistir:
    # o trabalho falha depressa e corre-se de novo noutro computador, em vez de sair um pacote sem a faixa do vizinho
    for t in range(3):
        if subprocess.run(['curl', '-sI', '-o', '/dev/null', '--connect-timeout', '15', GF]).returncode == 0: break
        time.sleep(20)
    else: sys.exit('a Geofabrik não aceita ligações deste computador: correr de novo os trabalhos que falharam')
    run('curl', '-sSfL', '--retry', '12', '--retry-all-errors', '--retry-delay', '60', '-o', dest, url)

def read_poly(path):
    polys, holes, ring, name = [], [], None, None
    lines = [l.strip() for l in open(path) if l.strip()]
    for l in lines[1:]:
        if ring is None:
            if l == 'END': break
            name, ring = l, []
        elif l == 'END':
            (holes if name.startswith('!') else polys).append(ring); ring = None
        else:
            x, y = l.split()[:2]; ring.append((float(x), float(y)))
    g = unary_union([Polygon(r).buffer(0) for r in polys if len(r) > 2])
    if holes: g = g.difference(unary_union([Polygon(r).buffer(0) for r in holes if len(r) > 2]))
    return g

def write_poly(g, path, name):
    gs = list(g.geoms) if isinstance(g, MultiPolygon) else [g]
    with open(path, 'w') as f:
        f.write(name + '\n'); n = 1
        for p in gs:
            f.write('%d\n' % n); n += 1
            for x, y in p.exterior.coords: f.write('   %.6f   %.6f\n' % (x, y))
            f.write('END\n')
            for h in p.interiors:
                f.write('!%d\n' % n); n += 1
                for x, y in h.coords: f.write('   %.6f   %.6f\n' % (x, y))
                f.write('END\n')
        f.write('END\n')

packs = [p for p in json.load(open(PACKS)) if p['id'] != 'base']
byid = {p['id']: p for p in packs}
if ONLY:   # só este país + os vizinhos (estes só para a faixa de 20 km e os contornos)
    need = {ONLY} | set(n for n in byid[ONLY]['nb'] if n in byid)
    packs = [p for p in packs if p['id'] in need]
os.makedirs(SRC, exist_ok=True)
for p in packs:
    ok = []
    for k, s in enumerate(p['src']):
        n = nome(s)
        try:
            for ext, url in (('osm.pbf', GF + s + '-latest.osm.pbf'), ('poly', GF + s + '.poly')):
                if not os.path.exists(f'{SRC}/{n}.{ext}'): baixar(url, f'{SRC}/{n}.{ext}')
            ok.append(s)
        except subprocess.CalledProcessError:
            if k == 0 and (not ONLY or p['id'] == ONLY): raise   # o país principal tem de existir
            if k == 0: print('AVISO: vizinho', p['id'], 'sem extrato - fica sem faixa desse lado', flush=True)
            print('AVISO: sem extrato Geofabrik para', s, '- fica de fora', flush=True)   # ex.: microestados sem extrato próprio
            for x in (f'{SRC}/{n}.osm.pbf', f'{SRC}/{n}.poly'):
                if os.path.exists(x): os.remove(x)
    p['src'] = ok
packs = [p for p in packs if p['src']]
area = {p['id']: unary_union([read_poly(f"{SRC}/{nome(s)}.poly") for s in p['src']]) for p in packs}
byid = {p['id']: p for p in packs}
for p in packs:
    if ONLY and p['id'] != ONLY: continue
    i = p['id']; d = f'{OUT}/{i}'; os.makedirs(d, exist_ok=True)
    g = area[i]
    write_poly(g, f'{d}/pais.poly', i)
    json.dump({'type': 'Feature', 'properties': {}, 'geometry': mapping(g)}, open(f'{d}/pais.geojson', 'w'))
    json.dump({'type': 'FeatureCollection', 'features': [{'type': 'Feature', 'properties': {'id': n}, 'geometry': mapping(area[n])} for n in p['nb'] if n in area]}, open(f'{d}/vizinhos.geojson', 'w'))
    buf = g.buffer(BUF).intersection(box(-180, -90, 180, 90))   # Alasca/ilhas do Pacífico: osmium recusa longitudes >180
    json.dump({'type': 'Feature', 'properties': {}, 'geometry': mapping(buf)}, open(f'{d}/buf.geojson', 'w'))
    pieces = []
    for s in p['src']: pieces.append(f"{SRC}/{nome(s)}.osm.pbf")   # o país inteiro
    for n in p['nb']:
        if n not in byid: continue
        for s in byid[n]['src']:
            nm = nome(s); out = f'{d}/viz-{nm}.osm.pbf'
            run('osmium', 'extract', '-p', f'{d}/buf.geojson', f'{SRC}/{nm}.osm.pbf', '-o', out, '--overwrite')
            pieces.append(out)
    run('osmium', 'merge', *pieces, '-o', f'{d}/mm.osm.pbf', '--overwrite')
    # extratos vizinhos de datas diferentes trazem o mesmo objeto em versões diferentes → fica só a mais nova
    run('osmium', 'time-filter', f'{d}/mm.osm.pbf', '-o', f'{d}/mais.osm.pbf', '--overwrite'); os.remove(f'{d}/mm.osm.pbf')
    for x in pieces:
        if '/viz-' in x: os.remove(x)
    os.remove(f'{d}/buf.geojson')
    print(i, os.path.getsize(f'{d}/mais.osm.pbf') // 1000000, 'MB', flush=True)
