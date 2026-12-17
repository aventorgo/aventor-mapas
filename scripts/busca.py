#!/usr/bin/env python3
"""AVENTOR – busca.sqlite de um pacote de mapas offline (dados OpenStreetMap, ODbL).
Uso: busca.py <entrada.osm.pbf> <saida.sqlite> <cc,cc,...>
Tabelas (lidas pelo app em OfflineMaps.java):
  places(id, name, sub, kind, lon, lat, cc, country, rank) + busca_fts(txt) com rowid = places.id
  pois(oid, gx, gy, lon, lat, tags)  gx = floor(lon*50), gy = floor(lat*50) (células ~2 km)
Os pontos seguem as mesmas regras do Overpass do app (services.js POI_TYPES / classify)."""
import json, math, re, sqlite3, sys, unicodedata
import osmium

SRC, OUT, CCS = sys.argv[1], sys.argv[2], sys.argv[3].split(',')
COUNTRY = {'pt': 'Portugal', 'es': 'Espanha', 'fr': 'França', 'de': 'Alemanha', 'it': 'Itália', 'be': 'Bélgica', 'nl': 'Países Baixos',
           'lu': 'Luxemburgo', 'ch': 'Suíça', 'at': 'Áustria', 'gb': 'Reino Unido', 'ie': 'Irlanda', 'dk': 'Dinamarca', 'pl': 'Polónia',
           'cz': 'Chéquia', 'ad': 'Andorra', 'gi': 'Gibraltar'}

def fold(t):
    t = unicodedata.normalize('NFD', t or '')
    t = ''.join(c for c in t if unicodedata.category(c) != 'Mn').lower().replace('ß', 'ss')
    return re.sub(r'\s+', ' ', re.sub(r"[\u2010-\u2015\-_.,;:/'’\"()]+", ' ', t)).strip()

# ---------- pontos para a rota (iguais às consultas Overpass do app) ----------
HW_NOHGV = re.compile(r'^(trunk|primary|secondary|tertiary|unclassified|residential)$')
YES = re.compile(r'yes|designated')
def poi_kind(t, is_node, is_way):
    g = t.get
    a = g('amenity')
    if a in ('fuel', 'shower', 'weighbridge', 'ferry_terminal', 'police', 'customs', 'vehicle_inspection'): return a
    if a == 'parking' and YES.search(g('hgv', '')): return a
    if a == 'car_wash' and YES.search(g('hgv', '')): return a
    if g('highway') in ('services', 'rest_area'): return 'rest'
    if g('barrier') == 'border_control': return 'customs'
    if is_node and g('highway') == 'speed_camera': return 'camera'
    if is_node and (g('emergency') == 'phone' or a == 'emergency_phone'): return 'sos'
    if is_node and g('railway') == 'level_crossing': return 'levelx'
    if is_node and g('barrier') == 'toll_booth': return 'toll'
    if is_node and g('man_made') == 'surveillance' and re.search(r'parking|traffic|street|town|area', g('surveillance:zone', '')): return 'cctv'
    if g('aeroway') == 'aerodrome' and g('iata'): return 'airport'
    if g('industrial') == 'port' or g('landuse') == 'port' or (g('harbour') == 'yes' and 'container' in g('harbour:category', '')): return 'port'
    s = g('shop'); truck = YES.search(g('hgv', '')) or g('service:vehicle:truck') == 'yes'
    if s in ('truck', 'truck_parts', 'truck_repair') or g('craft') == 'truck_repair' or (s in ('car_parts', 'car_repair', 'tyres') and truck): return 'truck'
    if s == 'car_repair': return 'repair'
    if is_way:
        if g('bridge') and g('bridge') != 'no' and (g('maxweight') or g('maxweight:hgv') or g('hgv') == 'no'): return 'line'
        if g('tunnel') and g('tunnel') != 'no' and (g('hazmat:adr_tunnel_cat') or g('hazmat') == 'no'): return 'line'
        if g('highway') and (g('hazmat') == 'no' or re.search(r'\bno\b', g('hgv:conditional', ''))): return 'line'
        if g('hgv') == 'no' and HW_NOHGV.match(g('highway', '')): return 'line'
    return None

DROP = re.compile(r'^(name:|alt_name|old_name|official_name:|source|wikidata|wikipedia|wikimedia|note|fixme|description|image|mapillary|check_date|survey|created_by|is_in|tiger:|addr:interpolation|ref:)')
def slim(t):
    return {k: v for k, v in t.items() if not DROP.match(k) and len(v) < 200}

# ---------- busca ----------
PLACE_KIND = {'city': 'city', 'town': 'town', 'village': 'village', 'hamlet': 'hamlet', 'suburb': 'suburb', 'quarter': 'suburb', 'neighbourhood': 'suburb', 'locality': 'hamlet'}
RANK = {'city': 9, 'town': 7, 'village': 5, 'suburb': 4, 'hamlet': 3, 'company': 4, 'street': 2, 'address': 1, 'postcode': 6}
COMPANY = ('shop', 'office', 'amenity', 'industrial', 'craft', 'tourism', 'man_made', 'leisure', 'healthcare', 'aeroway')

db = sqlite3.connect(OUT)
db.executescript('''
PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF;
DROP TABLE IF EXISTS places; DROP TABLE IF EXISTS pois; DROP TABLE IF EXISTS busca_fts;
CREATE TABLE places(id INTEGER PRIMARY KEY, name TEXT, sub TEXT, kind TEXT, lon REAL, lat REAL, cc TEXT, country TEXT, rank INTEGER);
CREATE TABLE pois(oid TEXT, gx INTEGER, gy INTEGER, lon REAL, lat REAL, tags TEXT);
''')
places, pois = [], []
streets = {}      # (fold nome, célula 0.05°) -> (nome, lon, lat)
postcodes = {}    # (cp, cidade) -> [soma lon, soma lat, n]

def add_poi(oid, lon, lat, t):
    pois.append((oid, math.floor(lon * 50), math.floor(lat * 50), round(lon, 6), round(lat, 6), json.dumps(slim(t), ensure_ascii=False, separators=(',', ':'))))

def add_place(name, sub, kind, lon, lat):
    places.append([name, sub, kind, round(lon, 6), round(lat, 6)])

def addr_sub(t):
    st = ' '.join(x for x in (t.get('addr:street') or t.get('addr:place'), t.get('addr:housenumber')) if x)
    return ', '.join(x for x in (st, t.get('addr:postcode'), t.get('addr:city')) if x)

def handle(oid, t, lon, lat, is_node, is_way, linepts=None):
    k = poi_kind(t, is_node, is_way)
    if k == 'line' and linepts:   # vias/pontes/túneis: um ponto a cada ~200 m para apanhar a rota
        last = None
        for (x, y) in linepts:
            if last is None or abs(x - last[0]) + abs(y - last[1]) > 0.002: add_poi(oid, x, y, t); last = (x, y)
        add_poi(oid, linepts[-1][0], linepts[-1][1], t)
    elif k: add_poi(oid, lon, lat, t)
    name = t.get('name')
    pc = t.get('addr:postcode')
    if pc:
        key = (pc.strip(), t.get('addr:city', '').strip())
        a = postcodes.setdefault(key, [0, 0, 0]); a[0] += lon; a[1] += lat; a[2] += 1
    if t.get('place') in PLACE_KIND and name:
        add_place(name, '', PLACE_KIND[t['place']], lon, lat); return
    if name and is_way and t.get('highway') and not t.get('area'):
        key = (fold(name), round(lon / 0.05), round(lat / 0.05))
        if key not in streets: streets[key] = (name, lon, lat)
        return
    if name and any(t.get(x) for x in COMPANY) or (name and t.get('landuse') in ('industrial', 'commercial', 'retail')):
        add_place(name, addr_sub(t), 'company', lon, lat); return
    if t.get('addr:housenumber') and (t.get('addr:street') or t.get('addr:place')):
        add_place(addr_sub(t).split(',')[0], ', '.join(x for x in (t.get('addr:postcode'), t.get('addr:city')) if x), 'address', lon, lat)

class H(osmium.SimpleHandler):
    def node(self, n):
        if not n.tags: return
        t = {x.k: x.v for x in n.tags}
        handle('n%d' % n.id, t, n.location.lon, n.location.lat, True, False)
    def way(self, w):
        if not w.tags: return
        t = {x.k: x.v for x in w.tags}
        try: pts = [(nd.lon, nd.lat) for nd in w.nodes if nd.location.valid()]
        except Exception: return
        if not pts: return
        lon = sum(p[0] for p in pts) / len(pts); lat = sum(p[1] for p in pts) / len(pts)
        handle('w%d' % w.id, t, lon, lat, False, True, pts)

H().apply_file(SRC, locations=True, idx='sparse_file_array,/tmp/aventor-nodes.cache')

for (name, lon, lat) in streets.values(): add_place(name, '', 'street', lon, lat)
for (pc, city), (sx, sy, n) in postcodes.items():
    if n >= 2 or city: add_place((pc + ' ' + city).strip(), 'Código postal', 'postcode', sx / n, sy / n)

# localidade mais perto para "sub" de ruas e para o país (grelha de 0,2°)
grid = {}
for p in places:
    if p[2] in ('city', 'town', 'village'): grid.setdefault((math.floor(p[3] / .2), math.floor(p[4] / .2)), []).append(p)
def near_town(lon, lat):
    best, bd = None, 9
    gx, gy = math.floor(lon / .2), math.floor(lat / .2)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for p in grid.get((gx + dx, gy + dy), []):
                d = math.hypot((p[3] - lon) * math.cos(math.radians(lat)), p[4] - lat) * (.6 if p[2] == 'city' else .8 if p[2] == 'town' else 1)
                if d < bd: bd, best = d, p
    return best

# país de cada ponto: pela caixa de cada país do pacote (aproximação; fronteiras exatas viriam do admin do Valhalla)
BOX = {'pt': (-31.5, 29.8, -6.18, 42.2), 'es': (-18.4, 27.4, 4.4, 43.9), 'ad': (1.40, 42.42, 1.79, 42.66), 'gi': (-5.37, 36.10, -5.33, 36.16)}
def cc_of(lon, lat):
    if 'pt' in CCS and lon < -6.18 and lat > 36.9 and not (lat < 41.9 and lon > -7.6 and lat > 38.2 and lon > -6.9): return 'pt'
    for c in CCS:
        b = BOX.get(c)
        if b and b[0] <= lon <= b[2] and b[1] <= lat <= b[3]: return c
    return CCS[0]

rows = []
for i, p in enumerate(places, 1):
    name, sub, kind, lon, lat = p
    if kind in ('street', 'address', 'suburb', 'hamlet') or (kind == 'company' and not sub):
        t = near_town(lon, lat)
        if t and t[0] != name and t[0] not in sub: sub = (sub + ', ' if sub else '') + t[0]
    cc = cc_of(lon, lat)
    rows.append((i, name, sub, kind, lon, lat, cc, COUNTRY.get(cc, cc.upper()), RANK.get(kind, 1)))
db.executemany('INSERT INTO places VALUES (?,?,?,?,?,?,?,?,?)', rows)
db.execute('CREATE VIRTUAL TABLE busca_fts USING fts4(txt, tokenize=simple)')
db.executemany('INSERT INTO busca_fts(rowid, txt) VALUES (?,?)', ((r[0], fold(r[1] + ' ' + r[2])) for r in rows))
db.executemany('INSERT INTO pois VALUES (?,?,?,?,?,?)', pois)
db.executescript('''
CREATE INDEX pois_g ON pois(gx, gy);
CREATE INDEX places_ll ON places(kind, lat, lon);
INSERT INTO busca_fts(busca_fts) VALUES('optimize');
VACUUM;
''')
db.close()
print('lugares', len(rows), 'pontos', len(pois))
