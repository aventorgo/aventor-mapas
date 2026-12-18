#!/usr/bin/env python3
"""AVENTOR – info do pacote de um país: contorno simplificado (para o app saber em que país está cada ponto)
e passagens de fronteira por estrada principal (para o app juntar a rota de dois países sem internet).
Uso: fronteiras.py <estradas.osm.pbf> <pais.geojson> <vizinhos.geojson> <saida.json>"""
import json, math, sys
import osmium
from shapely.geometry import shape, Point, mapping
from shapely.prepared import prep

PBF, PAIS, VIZ, OUT = sys.argv[1:5]
g = shape(json.load(open(PAIS))['geometry'])
pg = prep(g)
viz = [(f['properties']['id'], prep(shape(f['geometry']))) for f in json.load(open(VIZ))['features']]
RANK = {'motorway': 3, 'trunk': 2, 'primary': 1}
found = []

class H(osmium.SimpleHandler):
    def way(self, w):
        hw = w.tags.get('highway')
        if hw not in RANK: return
        try: pts = [(n.lon, n.lat) for n in w.nodes]
        except osmium.InvalidLocationError: return
        ins = [pg.contains(Point(p)) for p in pts]
        for k in range(1, len(pts)):
            if ins[k] == ins[k - 1]: continue
            out = pts[k] if not ins[k] else pts[k - 1]
            to = next((c for c, pv in viz if pv.contains(Point(out))), None)
            if not to:   # ponto de fora pode estar no mar/entre contornos: procura o vizinho mais perto
                return
            x = ((pts[k][0] + pts[k - 1][0]) / 2, (pts[k][1] + pts[k - 1][1]) / 2)
            found.append((RANK[hw], round(x[0], 5), round(x[1], 5), to, w.tags.get('ref', '')))

H().apply_file(PBF, locations=True, idx='flex_mem')
# junta passagens a menos de 3 km (as duas faixas da autoestrada), fica a de estrada mais importante
found.sort(key=lambda f: -f[0])
keep = []
for f in found:
    if any(k[3] == f[3] and math.hypot((k[1] - f[1]) * math.cos(math.radians(f[2])), k[2] - f[2]) * 111 < 3 for k in keep): continue
    keep.append(f)
s = g.simplify(0.01, preserve_topology=True)
b = g.bounds
json.dump({'bbox': [round(v, 4) for v in b], 'area': json.loads(json.dumps(mapping(s), default=list)),
           'crossings': [[f[1], f[2], f[3], f[0], f[4]] for f in keep]}, open(OUT, 'w'), separators=(',', ':'))
print(len(keep), 'passagens de fronteira;', {c: sum(1 for k in keep if k[3] == c) for c in set(k[3] for k in keep)})
