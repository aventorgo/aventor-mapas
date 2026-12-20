#!/usr/bin/env python3
"""AVENTOR – junta as quadrículas de pontos de todos os países numa só pasta para publicar.
Uso: pontos_juntar.py <pasta com pontos-<id>/ (quadrículas *.json + contornos *.poly)> <pasta de saída>
Saída: <saída>/index.json  {"v": data, "attr": ..., "t": [chaves], "cov": [[[lon,lat],...], ...]}
       <saída>/t/<tx>_<ty>.json.gz  (a mesma quadrícula vinda de dois países é juntada sem repetidos)
"cov" = contornos (e buracos, regra par/ímpar) dos países cobertos (Geofabrik .poly, simplificado): fora dele o app continua a perguntar ao Overpass."""
import glob, gzip, json, os, sys, datetime
from shapely.geometry import Polygon, MultiPolygon, mapping
from shapely.ops import unary_union

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(os.path.join(OUT, 't'), exist_ok=True)

def read_poly(path):
    rings, cur, out = [], None, []
    with open(path) as f: lines = [l.strip() for l in f][1:]
    for l in lines:
        if l == 'END':
            if cur is None: break
            out.append(cur); cur = None
        elif cur is None: cur = (l.startswith('!'), [])
        else:
            x, y = l.split()[:2]; cur[1].append((float(x), float(y)))
    polys = []
    for hole, pts in out:
        if len(pts) < 3: continue
        if hole and polys: polys[-1] = polys[-1].difference(Polygon(pts))
        else: polys.append(Polygon(pts).buffer(0))
    return unary_union(polys)

merged, paises = {}, []
for d in sorted(glob.glob(os.path.join(SRC, 'pontos-*'))):
    paises.append(os.path.basename(d)[7:])
    for f in glob.glob(os.path.join(d, '*.json')):
        k = os.path.basename(f)[:-5]
        with open(f) as fh: rows = json.load(fh)
        m = merged.setdefault(k, {})
        for r in rows: m[r[0] + str(r[1])] = r

polys = [read_poly(p) for p in glob.glob(os.path.join(SRC, 'pontos-*', '*.poly'))]
cov = unary_union(polys).simplify(0.005) if polys else None
rings = []
for g in (cov.geoms if isinstance(cov, MultiPolygon) else [cov] if cov else []):
    # contorno e buracos (país em falta no meio, ex.: Bélgica se a Geofabrik falhar): o app usa a regra par/ímpar
    for r in [g.exterior] + list(g.interiors): rings.append([[round(x, 3), round(y, 3)] for x, y in r.coords])

tot = 0
for k, m in merged.items():
    data = json.dumps(list(m.values()), ensure_ascii=False, separators=(',', ':')).encode()
    with gzip.open(os.path.join(OUT, 't', k + '.json.gz'), 'wb', compresslevel=9) as f: f.write(data)
    tot += os.path.getsize(os.path.join(OUT, 't', k + '.json.gz'))
idx = {'v': datetime.date.today().isoformat(), 'g': 4, 'paises': paises,
       'attr': '© colaboradores do OpenStreetMap (ODbL), via Geofabrik', 't': sorted(merged), 'cov': rings}
with open(os.path.join(OUT, 'index.json'), 'w') as f: json.dump(idx, f, separators=(',', ':'))
print('países', len(paises), 'quadrículas', len(merged), 'total comprimido %.1f MB' % (tot / 1e6))
