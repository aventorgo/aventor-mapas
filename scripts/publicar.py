#!/usr/bin/env python3
"""Publica os ficheiros de <pasta> na release (variável RELEASE; sem ela, "mapas") e apaga partes antigas que já não existem (o número de partes pode mudar)."""
import json, os, re, subprocess, sys
d = sys.argv[1]; REL = os.environ.get('RELEASE') or 'mapas'
def gh(*a, **k): return subprocess.run(['gh', *a], check=True, text=True, capture_output=True, **k).stdout
try: gh('release', 'view', REL)
except subprocess.CalledProcessError:
    # --latest=false: a "última" release continua a ser a de sempre. Vários trabalhos ao mesmo tempo: só o primeiro cria
    try: gh('release', 'create', REL, '--latest=false', '--title', 'Mapas offline AVENTOR', '--notes', 'Dados © colaboradores do OpenStreetMap (ODbL). Gerado automaticamente.')
    except subprocess.CalledProcessError: gh('release', 'view', REL)
local = sorted(os.listdir(d))
remote = json.loads(gh('release', 'view', REL, '--json', 'assets'))['assets']
bases = {re.sub(r'\.part\d+$', '', f) for f in local}
for a in remote:
    n = a['name']
    if re.sub(r'\.part\d+$', '', n) in bases and n not in local:
        print('apagar antigo', n); gh('release', 'delete-asset', REL, n, '-y')
for f in local:
    print('publicar', f, flush=True)
    for t in range(3):
        try: gh('release', 'upload', REL, os.path.join(d, f), '--clobber'); break
        except subprocess.CalledProcessError as e:
            print(e.stderr)
            if t == 2: raise
