#!/usr/bin/env python3
"""manifest.json que o app lê (config.js MAPS_URL): um pacote por país.
Uso: manifest.py <pacotes.json> <assets.json[,assets2.json] (gh api …/releases/tags/<release>)> <pasta com <id>-info.json> <saida.json>
Ficheiros de um pacote: <id>-rota.tar, <id>-mapa.pmtiles, <id>-busca.sqlite (ou partes .part0, .part1…)."""
import json, os, re, sys, datetime
packs, assets, infos, out = sys.argv[1:5]
A = {a['name']: a for f in assets.split(',') for a in json.load(open(f))['assets']}
res = {'version': 2, 'date': datetime.date.today().isoformat(), 'packs': []}
def rnd(o):
    if isinstance(o, float): return round(o, 4)
    if isinstance(o, (list, tuple)): return [rnd(x) for x in o]
    if isinstance(o, dict): return {k: rnd(v) for k, v in o.items()}
    return o
for p in json.load(open(packs)):
    if p['id'] == 'base':
        a = A.get('base.zip')
        if a: res['packs'].append({'id': 'base', 'name': p['name'], 'date': a['updated_at'][:10], 'files': [{'name': 'base.zip', 'url': a['browser_download_url'], 'size': a['size']}]})
        continue
    i = p['id']; files = []; ok = True
    for nm in ('rota.tar', 'mapa.pmtiles', 'busca.sqlite'):
        an = i + '-' + nm
        if an in A: files.append({'name': nm, 'url': A[an]['browser_download_url'], 'size': A[an]['size']}); continue
        parts = sorted((x for x in A if re.match(re.escape(an) + r'\.part\d+$', x)), key=lambda x: int(x.rsplit('part', 1)[1]))
        if not parts: ok = False; break
        for k, x in enumerate(parts): files.append({'name': nm + '.part' + str(k), 'url': A[x]['browser_download_url'], 'size': A[x]['size']})
    fi = os.path.join(infos, i + '-info.json')
    if not ok or not os.path.exists(fi): print('sem pacote completo:', i); continue
    info = json.load(open(fi))
    date = max(A[f['url'].rsplit('/', 1)[1]]['updated_at'][:10] for f in files)
    q = {'id': i, 'name': p['name'], 'countries': p['countries'], 'nb': p['nb'], 'date': date, 'bbox': info['bbox'], 'area': rnd(info['area']), 'crossings': info['crossings'], 'files': files}
    res['packs'].append(q)
# pacote antigo Portugal + Espanha: fica na lista até os pacotes 'pt' e 'es' existirem (quem já o tem continua a usá-lo)
ids = {p['id'] for p in res['packs']}
if not {'pt', 'es'} <= ids and 'iberia-mapa.pmtiles' in A:
    fl = []
    for nm in ('rota.tar', 'mapa.pmtiles', 'busca.sqlite'):
        an = 'iberia-' + nm
        if an in A: fl.append({'name': nm, 'url': A[an]['browser_download_url'], 'size': A[an]['size']}); continue
        parts = sorted((x for x in A if re.match(re.escape(an) + r'\.part\d+$', x)), key=lambda x: int(x.rsplit('part', 1)[1]))
        for k, x in enumerate(parts): fl.append({'name': nm + '.part' + str(k), 'url': A[x]['browser_download_url'], 'size': A[x]['size']})
    if len({f['name'].split('.part')[0] for f in fl}) == 3:
        res['packs'].append({'id': 'iberia', 'name': 'Portugal e Espanha', 'countries': ['pt', 'es'], 'bbox': [-31.5, 27.4, 4.6, 44.2],
                             'date': max(A[f['url'].rsplit('/', 1)[1]]['updated_at'][:10] for f in fl), 'files': fl})
if os.path.exists('app.json'): res['app'] = json.load(open('app.json'))   # aviso de nova versão do app (offline.js)
json.dump(res, open(out, 'w'), ensure_ascii=False, separators=(',', ':'))
print('pacotes:', [p['id'] for p in res['packs']])
