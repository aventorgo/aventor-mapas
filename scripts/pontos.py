#!/usr/bin/env python3
"""AVENTOR – pontos e regras de camião de UM país, em quadrículas de 0,25° (dados OpenStreetMap, ODbL).
Substitui o Overpass público no app (services.js poisAlong / poisNear / wayRules) quando há internet.
Uso: pontos.py <país.osm.pbf já filtrado> <pasta de saída>
Saída: <pasta>/<tx>_<ty>.json  (tx = floor(lon*4), ty = floor(lat*4)), cada um:
  [["n", id, lon, lat, {tags}], ["w", id, lon, lat, {tags}, [[lon,lat],...]], ...]
O que entra = o que o app pede ao Overpass (services.js POI_TYPES + wayRules):
  postos, parques de camiões, áreas de serviço, duches, lavagens, balanças, oficinas/lojas truck, radares, aduanas, ferries,
  polícia, SOS, passagens de nível, aeroportos, portos, portagens, inspeções, câmaras, correntes de neve,
  pontes/estradas com limite de peso, túneis ADR, vias proibidas a camiões / mercadorias perigosas / com horário,
  placas de altura, largura, comprimento, eixo e peso em qualquer estrada (rota segura),
  limites de velocidade para camiões (maxspeed:hgv, :conditional com peso) e proibições de ultrapassar (overtaking*)."""
import json, math, os, re, sys
import osmium

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
G = 4   # quadrículas por grau (0,25°)

YES = re.compile(r'yes|designated')
HW_NOHGV = re.compile(r'^(trunk|primary|secondary|tertiary|unclassified|residential)$')
SIGN_CHAINS = re.compile(r'FR:B26|ES:R-?412|IT:II ?83|PL:C-?18')
CCTV_ZONE = re.compile(r'parking|traffic|street|town|area')
AMEN = {'fuel', 'shower', 'weighbridge', 'ferry_terminal', 'police', 'customs', 'vehicle_inspection', 'emergency_phone', 'chain_change_area'}

# animais na pista (21/12): placa ou troço; valores da wiki OSM hazard=animal_crossing (+ os antigos) e códigos de placa
SIGN_ANIMAL = re.compile(r'FR:A15|DE:142|ES:P-?2[34]')
HAZ_ANIMAL = re.compile(r'^(animal_crossing|cattle|cow|deer|horses?|moose|reindeer|wild_animals?)$')

def poi_node_or_area(t, is_node):
    """mesmo critério que as perguntas Overpass do app (POI_TYPES[*].q)"""
    g = t.get
    a = g('amenity')
    if a in AMEN: return True
    if a in ('parking', 'car_wash') and YES.search(g('hgv', '')): return True
    if g('highway') in ('services', 'rest_area'): return True
    if g('barrier') == 'border_control': return True
    if g('aeroway') == 'aerodrome' and g('iata'): return True
    if g('industrial') == 'port' or g('landuse') == 'port' or (g('harbour') == 'yes' and 'container' in g('harbour:category', '')): return True
    s = g('shop'); truck = YES.search(g('hgv', '')) or g('service:vehicle:truck') == 'yes'
    if s in ('truck', 'truck_parts', 'truck_repair', 'car_repair') or g('craft') == 'truck_repair': return True
    if s in ('car_parts', 'tyres') and truck: return True
    if is_node:
        if g('highway') == 'speed_camera' or g('emergency') == 'phone' or g('railway') == 'level_crossing' or g('barrier') == 'toll_booth': return True
        if g('man_made') == 'surveillance' and CCTV_ZONE.search(g('surveillance:zone', '')): return True
        if HAZ_ANIMAL.match(g('hazard', '')) or SIGN_ANIMAL.search(g('traffic_sign', '')): return True
        if SIGN_CHAINS.search(g('traffic_sign', '')) or g('mountain_pass') == 'yes': return True
    return False

def line_way(t):
    """vias que o app mostra como linha/ponto na rota (pontes, túneis ADR, proibições, correntes) ou usa como regra"""
    g = t.get
    if not g('highway') and not (g('tunnel') and g('tunnel') != 'no'): return False
    if g('bridge') and g('bridge') != 'no' and (g('maxweight') or g('maxweight:hgv') or g('hgv') == 'no'): return True
    if g('highway') and (g('maxweightrating') or g('maxweightrating:hgv')): return True
    if g('tunnel') and g('tunnel') != 'no' and (g('hazmat:adr_tunnel_cat') or g('hazmat') == 'no'): return True
    if g('highway') and (g('hazmat') == 'no' or g('hazmat:water') == 'no' or re.search(r'\bno\b', g('hgv:conditional', ''))): return True
    if g('hgv') == 'no' and HW_NOHGV.match(g('highway', '')): return True
    if g('highway') and HAZ_ANIMAL.match(g('hazard', '')): return True
    if g('highway') and (g('snow_chains') or g('snow_chains:conditional')): return True
    # regras (wayRules): limite para camiões e ultrapassagem
    if g('highway') and (g('maxspeed:hgv') or 'weight' in g('maxspeed:conditional', '') or 'weight' in g('maxspeed:hgv:conditional', '')): return True
    if g('highway') and any(k.startswith('overtaking') for k in t): return True
    return False

# placas de medidas e peso em qualquer estrada (23/12, rota segura do app): altura, largura, comprimento, eixo e peso fora de ponte.
# Só limites que um camião pode ultrapassar (o de 60 t inclui os gigaliners); caminhos de peões, bicicletas e obras ficam fora.
LIMS = {'maxheight': 4.6, 'maxwidth': 3.0, 'maxlength': 25.5, 'maxaxleload': 13.0, 'maxweight': 60.0}
HW_ROAD = re.compile(r'^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|track|busway|road)(_link)?$')
KEEP_LIM = re.compile(r'^(highway|name|ref|oneway|bridge|tunnel|access|service|hgv|hazmat|max(height|width|length|axleload|weight))')

def valor(v):
    """'3.5' | '3,5 m' | '350 cm' | 12'6" | '7500 kg' | '7.5 t' -> metros ou toneladas; None se nao for numero (default, none...)"""
    v = v.strip().replace(',', '.')
    m = re.match(r"^(\d+)\s*'\s*(?:(\d+)\s*(?:\"|''))?$", v)
    if m: return (int(m[1]) * 12 + int(m[2] or 0)) * 0.0254
    m = re.match(r'^(\d+(?:\.\d+)?)\s*(m|cm|t|kg|st|lbs)?$', v)
    if not m: return None
    return float(m[1]) * {'cm': 0.01, 'kg': 0.001, 'st': 0.907, 'lbs': 0.000454}.get(m[2], 1)

def limit_way(t):
    if not HW_ROAD.match(t.get('highway', '')): return False
    for k, teto in LIMS.items():
        for s in ('', ':hgv', ':physical'):
            x = valor(t.get(k + s, ''))
            if x is not None and 0.5 < x < teto: return True
    return False

DROP = re.compile(r'^(name:|alt_name|old_name|official_name|loc_name|short_name:|source|wikidata|wikipedia|wikimedia|note|fixme|FIXME|description|image|mapillary|check_date|survey|created_by|is_in|tiger:|ref:|website|contact:|email|phone|fax|url|panoramax|osmc:|network:wikidata|brand:wikidata|brand:wikipedia|operator:wikidata|subject:|not:)')
def slim(t):
    return {k: v for k, v in t.items() if not DROP.match(k) and len(v) < 200}

tiles = {}
def put(key, row):
    tiles.setdefault(key, []).append(row)
def tkey(lon, lat): return '%d_%d' % (math.floor(lon * G), math.floor(lat * G))
R5 = lambda v: round(v, 5)

def simplify(pts, tol=0.00004):
    """Douglas-Peucker simples (~4 m): menos pontos, mesma forma"""
    if len(pts) < 3: return pts
    keep = [False] * len(pts); keep[0] = keep[-1] = True
    st = [(0, len(pts) - 1)]
    while st:
        a, b = st.pop()
        (x1, y1), (x2, y2) = pts[a], pts[b]
        dx, dy = x2 - x1, y2 - y1; L = dx * dx + dy * dy
        best, bi = 0, -1
        for i in range(a + 1, b):
            x, y = pts[i]
            if L == 0: d = math.hypot(x - x1, y - y1)
            else:
                u = max(0, min(1, ((x - x1) * dx + (y - y1) * dy) / L))
                d = math.hypot(x - (x1 + u * dx), y - (y1 + u * dy))
            if d > best: best, bi = d, i
        if best > tol: keep[bi] = True; st += [(a, bi), (bi, b)]
    return [p for p, k in zip(pts, keep) if k]

class H(osmium.SimpleHandler):
    def __init__(s): super().__init__(); s.n = s.w = s.l = 0
    def node(s, n):
        if not n.tags: return
        t = {x.k: x.v for x in n.tags}
        if not poi_node_or_area(t, True): return
        lon, lat = n.location.lon, n.location.lat
        put(tkey(lon, lat), ['n', n.id, R5(lon), R5(lat), slim(t)]); s.n += 1
    def way(s, w):
        if not w.tags: return
        t = {x.k: x.v for x in w.tags}
        area, line = poi_node_or_area(t, False), line_way(t)
        if not area and not line and limit_way(t):   # só a placa: guarda apenas as etiquetas que a rota segura lê (ficheiros pequenos)
            line = True; t = {k: v for k, v in t.items() if KEEP_LIM.match(k)}; s.l += 1
        if not area and not line: return
        try: pts = [(nd.lon, nd.lat) for nd in w.nodes if nd.location.valid()]
        except Exception: return
        if not pts: return
        cx = sum(p[0] for p in pts) / len(pts); cy = sum(p[1] for p in pts) / len(pts)
        if line:
            g = [[R5(x), R5(y)] for x, y in simplify(pts)]
            keys = {tkey(x, y) for x, y in g}
            # troço comprido sem vértice numa quadrícula que atravessa: junta também as quadrículas do meio
            for (x1, y1), (x2, y2) in zip(g, g[1:]):
                k = int(max(abs(x2 - x1), abs(y2 - y1)) * G * 2)
                for i in range(1, k + 1): keys.add(tkey(x1 + (x2 - x1) * i / (k + 1), y1 + (y2 - y1) * i / (k + 1)))
            row = ['w', w.id, R5(cx), R5(cy), slim(t), g]
            for k in keys: put(k, row)
        else:
            put(tkey(cx, cy), ['w', w.id, R5(cx), R5(cy), slim(t)])
        s.w += 1

h = H()
h.apply_file(SRC, locations=True, idx='flex_mem')
for k, rows in tiles.items():
    with open(os.path.join(OUT, k + '.json'), 'w') as f: json.dump(rows, f, ensure_ascii=False, separators=(',', ':'))
print('nós', h.n, 'vias', h.w, 'só placas de medidas/peso', h.l, 'quadrículas', len(tiles))
