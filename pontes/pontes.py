# AVENTOR - pontes com nome sobre agua (OpenStreetMap, ODbL). Uso: pontes.py <filtrado.osm.pbf> <saida.json>
# Fica: ponte de via motorway..secondary, com nome, que passa por cima de rio/canal (ou tem 800 m ou mais). Viaduto fica de fora.
import sys, json, re, math, collections, osmium
VIA = re.compile(r'^(motorway|trunk|primary|secondary)(_link)?$')
PONTE = re.compile(r'(\bponte\b|\bpuente\b|\bpont\b|\bpontão\b|bridge|br[uü]cke|\bbrug\b|brug$|bruggen?$|\bbro$|bron$|broen$|bru$|brua$|\bmost\b|\bpod\b|\bpodul\b|h[ií]d$|h[ií]dja|silta|sild$|\btilts\b|\btiltas\b|tiltas|\bура\b|\bura\b|мост|γέφυρα|k[öo]pr[üu]|zubia|\bpontas\b|\bpónt)', re.I)
FORA = re.compile(r'viad|wiadukt|wiadukt|t[aá]lbr[uü]cke|overpass|flyover|passagem|paso (superior|elevado)|échangeur|passerelle|pasarela|talbr|^(avenida|rua|calle|rue|avenue|via|carrer|estrada|carretera|route|circular|ronda)\b|^r[ií]o\b|tunnel|t[uú]nel', re.I)
lin, areas, rel, partes = [], [], [], {}
class H(osmium.SimpleHandler):
    def way(self, w):
        t = w.tags
        try: g = [(n.lon, n.lat) for n in w.nodes]
        except osmium.InvalidLocationError: return
        if len(g) < 2: return
        if w.id in PRECISA: partes[w.id] = g
        if t.get('waterway') in ('river', 'canal', 'tidal_channel', 'fairway'): agua(g)
        if t.get('man_made') == 'bridge' and t.get('name'): areas.append((t['name'], [g]))
        if t.get('bridge') and t.get('bridge') != 'no' and VIA.match(t.get('highway', '')) and t.get('construction') is None:
            nm = t.get('bridge:name') or ''; n = t.get('name', '')
            if not nm and PONTE.search(n): nm = n
            lin.append((nm, g, t.get('bridge') == 'viaduct'))
PRECISA = set()
class R(osmium.SimpleHandler):
    def relation(self, r):
        if r.tags.get('man_made') == 'bridge' and r.tags.get('name') or (r.tags.get('type') == 'bridge' and r.tags.get('name')):
            ids = [m.ref for m in r.members if m.type == 'w' and m.role in ('outer', 'outline', '')]
            rel.append((r.tags['name'], ids)); PRECISA.update(ids)
C = .01; grade = collections.defaultdict(list)
def cel(a, b):
    for x in range(int(math.floor(min(a[0], b[0]) / C)), int(math.floor(max(a[0], b[0]) / C)) + 1):
        for y in range(int(math.floor(min(a[1], b[1]) / C)), int(math.floor(max(a[1], b[1]) / C)) + 1): yield x, y
def agua(g):
    for a, b in zip(g, g[1:]):
        for c in cel(a, b): grade[c].append((a, b))
def cr(o, a, b): return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
def cruza(g):
    for a, b in zip(g, g[1:]):
        for c in cel(a, b):
            for p, q in grade.get(c, ()):
                if cr(a, b, p) * cr(a, b, q) <= 0 and cr(p, q, a) * cr(p, q, b) <= 0: return True
    return False
def d(a, b): return math.hypot((a[0] - b[0]) * math.cos(math.radians((a[1] + b[1]) / 2)), a[1] - b[1]) * 111195
def comp(g): return sum(d(a, b) for a, b in zip(g, g[1:]))
def dentro(p, r):
    c = False; j = len(r) - 1
    for i in range(len(r)):
        if (r[i][1] > p[1]) != (r[j][1] > p[1]) and p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]: c = not c
        j = i
    return c
f, sai = sys.argv[1:3]
R().apply_file(f); H().apply_file(f, locations=True, idx='flex_mem')
for n, ids in rel:
    g = [partes[i] for i in ids if i in partes]
    if g: areas.append((n, g))
ag = collections.defaultdict(list)
for n, gs in areas:
    for r in gs:
        if r[0] != r[-1] or len(r) < 4: continue
        xs = [p[0] for p in r]; ys = [p[1] for p in r]
        for c in cel((min(xs), min(ys)), (max(xs), max(ys))): ag[c].append((n, r))
def nomeia(nm, g):
    if nm: return nm
    m = g[len(g) // 2]; a = g[(len(g) - 1) // 2]; m = ((m[0] + a[0]) / 2, (m[1] + a[1]) / 2)
    for n, r in ag.get((int(math.floor(m[0] / C)), int(math.floor(m[1] / C))), ()):
        if dentro(m, r): return n
    return ''
grupos = collections.defaultdict(list); est = collections.Counter()
for nm, g, viad in lin:
    est['pontes'] += 1; n = re.sub(r'\s+', ' ', nomeia(nm, g)).strip()
    if not n: continue
    est['com nome'] += 1
    if viad and not PONTE.search(n) or FORA.search(n) or not re.search(r'[^\W\d]{3}', n) or len(n) > 70: est['viaduto ou nome fora'] += 1; continue
    grupos[n].append(g)
out = []
for n, gs in grupos.items():
    while gs:   # troços da mesma ponte (pistas, pedaços) = um so
        p = [gs.pop()]; i = 0
        while i < len(gs):
            if any(d(a, b) < 300 for q in p for a in (q[0], q[-1]) for b in (gs[i][0], gs[i][-1])): p.append(gs.pop(i)); i = 0
            else: i += 1
        e = [x for q in p for x in (q[0], q[-1])]; a, b = max(((u, v) for u in e for v in e), key=lambda t: d(*t)); L = d(a, b)
        if L < 80: est['curta'] += 1; continue
        if L < 800 and not any(cruza(q) for q in p): est['sem agua'] += 1; continue
        out.append([n, round(a[0], 5), round(a[1], 5), round(b[0], 5), round(b[1], 5)])
out.sort(key=lambda x: (x[1], x[2])); est['ficam'] = len(out)
json.dump(out, open(sai, 'w'), ensure_ascii=False, separators=(',', ':')); print(dict(est)); print('\n'.join(map(str, out[::max(1, len(out) // 15)])))
