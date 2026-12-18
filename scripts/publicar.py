#!/usr/bin/env python3
"""Publica os ficheiros de <pasta> na release "mapas" e apaga partes antigas que já não existem (o número de partes pode mudar)."""
import json, os, re, subprocess, sys
d = sys.argv[1]
def gh(*a, **k): return subprocess.run(['gh', *a], check=True, text=True, capture_output=True, **k).stdout
try: gh('release', 'view', 'mapas')
except subprocess.CalledProcessError:
    gh('release', 'create', 'mapas', '--title', 'Mapas offline AVENTOR', '--notes', 'Dados © colaboradores do OpenStreetMap (ODbL). Gerado automaticamente.')
local = sorted(os.listdir(d))
remote = json.loads(gh('release', 'view', 'mapas', '--json', 'assets'))['assets']
bases = {re.sub(r'\.part\d+$', '', f) for f in local}
for a in remote:
    n = a['name']
    if re.sub(r'\.part\d+$', '', n) in bases and n not in local:
        print('apagar antigo', n); gh('release', 'delete-asset', 'mapas', n, '-y')
for f in local:
    print('publicar', f, flush=True)
    for t in range(3):
        try: gh('release', 'upload', 'mapas', os.path.join(d, f), '--clobber'); break
        except subprocess.CalledProcessError as e:
            print(e.stderr)
            if t == 2: raise
