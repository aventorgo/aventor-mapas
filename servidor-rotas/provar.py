#!/usr/bin/env python3
"""Prova um servidor de rotas já no ar: rotas de caminhão em todos os continentes, comparadas com o servidor público, e quantas aguenta ao mesmo tempo.
Uso: SERVIDOR=https://… python3 provar.py   (não escreve o endereço no registo)"""
import json, os, time, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor
S = os.environ['SERVIDOR'].rstrip('/'); PUB = 'https://valhalla1.openstreetmap.de'
CAM = {'height': 4.0, 'width': 2.55, 'length': 16.5, 'weight': 40, 'axle_load': 11.5, 'axle_count': 5}
R = [('Lisboa-Varsóvia', 38.7223, -9.1393, 52.2297, 21.0122), ('Paris-Calais', 48.8566, 2.3522, 50.9513, 1.8587),
     ('Folkestone-Londres', 51.0950, 1.1200, 51.5074, -0.1278), ('Oslo-Atenas', 59.9139, 10.7522, 37.9838, 23.7275),
     ('Istambul-Teerã', 41.0082, 28.9784, 35.6892, 51.3890), ('São Paulo-Fortaleza', -23.5505, -46.6333, -3.7319, -38.5267),
     ('Buenos Aires-Santiago', -34.6037, -58.3816, -33.4489, -70.6693), ('Los Angeles-Chicago', 34.0522, -118.2437, 41.8781, -87.6298),
     ('Toronto-Cid. do México', 43.6532, -79.3832, 19.4326, -99.1332), ('Joanesburgo-Harare', -26.2041, 28.0473, -17.8252, 31.0335),
     ('Casablanca-Dacar', 33.5731, -7.5898, 14.7167, -17.4677), ('Lagos-Nairóbi', 6.5244, 3.3792, -1.2921, 36.8219),
     ('Nova Délhi-Mumbai', 28.6139, 77.2090, 19.0760, 72.8777), ('Pequim-Xangai', 39.9042, 116.4074, 31.2304, 121.4737),
     ('Moscou-Novosibirsk', 55.7558, 37.6173, 55.0084, 82.9357), ('Tóquio-Osaka', 35.6762, 139.6503, 34.6937, 135.5023),
     ('Bangcoc-Singapura', 13.7563, 100.5018, 1.3521, 103.8198), ('Sydney-Perth', -33.8688, 151.2093, -31.9505, 115.8605)]
def pedir(base, a, extra=None, cam='truck', t=90):
    j = {'locations': [{'lat': a[1], 'lon': a[2]}, {'lat': a[3], 'lon': a[4]}], 'costing': 'truck', 'costing_options': {'truck': CAM}, 'units': 'kilometers', 'language': 'pt-BR', **(extra or {})}
    q = urllib.request.Request(base + '/route', json.dumps(j).encode(), {'Content-Type': 'application/json', 'User-Agent': 'aventor-teste'})
    t0 = time.time()
    try:
        d = json.load(urllib.request.urlopen(q, timeout=t)); s = d['trip']['summary']
        return s['length'], s['time'] / 3600, time.time() - t0, len(d.get('alternates', []))
    except urllib.error.HTTPError as e: return ('HTTP %d %s' % (e.code, e.read()[:150].decode('utf8', 'replace')), 0, time.time() - t0, 0)
    except Exception as e: return (type(e).__name__, 0, time.time() - t0, 0)
def km(x): return '%.0f km' % x if isinstance(x, float) or isinstance(x, int) else x
mau = 0
for a in R:
    n = pedir(S, a, {'alternates': 2}); p = pedir(PUB, a); time.sleep(1)
    if isinstance(n[0], str): mau += 1
    print('%-24s nosso %s %.1f h em %.1f s, %d alternativas | público %s %.1f h em %.1f s' % (a[0], km(n[0]), n[1], n[2], n[3], km(p[0]), p[1], p[2]), flush=True)
print('--- quantas ao mesmo tempo (Paris-Calais, só no nosso)')
for n in (1, 4, 16, 32):
    t0 = time.time()
    with ThreadPoolExecutor(n) as ex: r = list(ex.map(lambda _: pedir(S, R[1]), range(n * 5)))
    ts = sorted(x[2] for x in r); print('%d ao mesmo tempo: %.1f rotas/s, metade em %.2f s, pior %.2f s, %d falhas' % (n, len(r) / (time.time() - t0), ts[len(ts) // 2], ts[-1], sum(isinstance(x[0], str) for x in r)), flush=True)
raise SystemExit(1 if mau else 0)
