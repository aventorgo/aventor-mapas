#!/usr/bin/env python3
"""manifest.json que o app lê (config.js MAPS_URL). Uso: manifest.py <repo dono/nome> <tag> <pasta com os ficheiros> <pacotes.json>"""
import json, os, sys, datetime
repo, tag, d, packs = sys.argv[1:5]
base = 'https://github.com/%s/releases/download/%s/' % (repo, tag)
out = {'version': 1, 'date': datetime.date.today().isoformat(), 'packs': []}
for p in json.load(open(packs)):
    files = []
    for f in p['files']:
        fn = f['asset']; path = os.path.join(d, fn)
        if os.path.exists(path): files.append({'name': f['name'], 'url': base + fn, 'size': os.path.getsize(path)}); continue
        parts = sorted(x for x in os.listdir(d) if x.startswith(fn + '.part'))
        for i, x in enumerate(parts): files.append({'name': f['name'] + '.part' + str(i), 'url': base + x, 'size': os.path.getsize(os.path.join(d, x))})
    if len(set(x['name'].split('.part')[0] for x in files)) == len(p['files']):
        q = {k: v for k, v in p.items() if k != 'files'}; q['files'] = files; q['date'] = out['date']; out['packs'].append(q)
json.dump(out, open(os.path.join(d, 'manifest.json'), 'w'), ensure_ascii=False, indent=1)
print(json.dumps(out, ensure_ascii=False, indent=1))
